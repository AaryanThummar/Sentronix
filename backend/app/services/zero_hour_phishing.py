import ipaddress
import json
import math
import re
import socket
import time
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse, urlunparse

import requests
from sqlalchemy.orm import Session

from app.models.domain_footprint import DomainFootprint, UrlLexicalScore

TRUSTED_OFFICIAL_DOMAINS = (
    "localhost", "127.0.0.1", "github.com", "githubusercontent.com", "github.io",
    "microsoft.com", "visualstudio.com", "aka.ms", "google.com", "googleapis.com",
    "gstatic.com", "youtube.com", "youtu.be", "apple.com", "icloud.com",
    "amazon.com", "aws.amazon.com", "python.org", "pypi.org", "nodejs.org",
    "npmjs.com", "nmap.org", "wireshark.org", "mozilla.org", "ubuntu.com",
    "debian.org", "docker.com", "cloudflare.com", "paypal.com", "netflix.com",
    "linkedin.com", "facebook.com", "instagram.com", "whatsapp.com", "wa.me",
    "binance.com", "coinbase.com", "wikipedia.org", "sourceforge.net",
)

SUSPICIOUS_TLDS = (
    ".xyz", ".top", ".tk", ".ml", ".ga", ".cf", ".gq", ".zip", ".mov",
    ".buzz", ".icu", ".work", ".click", ".link", ".cc", ".su", ".fit",
)

SENSITIVE_KEYWORDS = (
    "login", "verify", "secure", "account", "update", "banking", "signin",
    "password", "auth", "confirm", "wallet", "suspended", "billing", "payment",
    "paypal", "apple", "microsoft", "google", "ebay",
)


def normalize_url(url: str) -> str:
    """Normalize URL: lowercase scheme/host, strip userinfo, IDNA-encode host, drop fragments."""
    raw = (url or "").strip()
    if not raw.startswith(("http://", "https://")):
        raw = f"https://{raw}"
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "https").lower()
    host = (parsed.hostname or "").lower()
    if host:
        try:
            host = host.encode("idna").decode("ascii")
        except Exception:
            pass
    netloc = host + (f":{parsed.port}" if parsed.port else "")
    return urlunparse((scheme, netloc, parsed.path or "/", "", parsed.query or "", ""))


def extract_root_domain(hostname: str) -> str:
    host = (hostname or "").lower().strip(".")
    if not host or host.replace(".", "").isdigit():
        return host
    parts = host.split(".")
    if len(parts) >= 3 and parts[-2] in {"ac", "co", "gov", "edu", "org", "net"} and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return host


def is_trusted_domain(hostname: str) -> bool:
    h = (hostname or "").lower()
    return any(h == d or h.endswith("." + d) for d in TRUSTED_OFFICIAL_DOMAINS)


def is_public_routable_host(hostname: str) -> bool:
    """SSRF guard: block RFC1918 private, loopback, and link-local IPs before external requests."""
    if not hostname:
        return False
    try:
        ip_str = socket.gethostbyname(hostname)
        ip_obj = ipaddress.ip_address(ip_str)
        return not (ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved or ip_obj.is_multicast)
    except Exception:
        return True


def extract_lexical_features(url: str) -> Dict[str, Any]:
    """Extract fast algorithmic lexical & Shannon entropy features from a URL."""
    parsed = urlparse(url if url.startswith(("http://", "https://")) else f"https://{url}")
    hostname = (parsed.hostname or "").lower()
    path_q = f"{parsed.path or ''}?{parsed.query or ''}".lower()

    cnt = Counter(hostname)
    entropy = 0.0
    if hostname:
        n = len(hostname)
        for c in cnt.values():
            p = c / n
            if p > 0:
                entropy -= p * math.log2(p)

    return {
        "depth": max(0, hostname.count(".") - 1) if hostname else 0,
        "hostname_length": len(hostname),
        "path_length": len(parsed.path or ""),
        "hostname_hyphens": hostname.count("-"),
        "path_digits": sum(ch.isdigit() for ch in (parsed.path or "")),
        "has_keyword": int(any(kw in path_q for kw in SENSITIVE_KEYWORDS)),
        "hostname_entropy": round(entropy, 3),
        "is_ip_literal": int(bool(re.match(r"^(\d{1,3}\.){3}\d{1,3}$", hostname))),
        "is_punycode": int("xn--" in hostname),
        "has_suspicious_tld": int(any(hostname.endswith(tld) for tld in SUSPICIOUS_TLDS)),
        "has_at_symbol": int("@" in (parsed.netloc or "")),
    }


def compute_lexical_score(url: str, feats: Dict[str, Any]) -> Tuple[float, List[str]]:
    """Fast Stage-2 lexical risk score (0.0 - 1.0) and explainable reasons."""
    parsed = urlparse(url if url.startswith(("http://", "https://")) else f"https://{url}")
    hostname = (parsed.hostname or "").lower()
    reasons: List[str] = []

    if feats["has_at_symbol"]:
        reasons.append("URL contains '@' credential confusion delimiter routing to secondary host.")
    if is_trusted_domain(hostname) and not feats["has_at_symbol"]:
        return 0.02, reasons

    score = 0.0
    if feats["is_ip_literal"]:
        score += 0.45
        reasons.append("URL uses raw numerical IP address instead of domain hostname.")
    if feats["is_punycode"]:
        score += 0.40
        reasons.append("Internationalized Domain Name (Punycode xn--) detected; potential homograph spoofing.")
    if feats["has_suspicious_tld"]:
        score += 0.25
        reasons.append("High-abuse Top-Level Domain detected.")
    if feats["depth"] >= 3:
        score += 0.20
        reasons.append(f"Excessive subdomain nesting ({feats['depth']} extra levels).")
    if feats["hostname_hyphens"] >= 2:
        score += 0.15
        reasons.append(f"Multiple hyphens in hostname ({feats['hostname_hyphens']}).")
    if feats["hostname_entropy"] >= 3.6 and feats["hostname_length"] >= 14:
        score += 0.18
        reasons.append(f"High hostname Shannon entropy ({feats['hostname_entropy']}).")
    if feats["has_keyword"] and (score >= 0.15 or feats["hostname_hyphens"] >= 1):
        score += 0.22
        reasons.append("Sensitive credential/account keyword paired with suspicious hostname structure.")
    if feats["has_at_symbol"]:
        score += 0.60

    return round(min(1.0, score), 3), reasons


def _parse_iso_age_hours(ts_str: Optional[str]) -> Optional[float]:
    if not ts_str:
        return None
    try:
        clean = ts_str.strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        delta = (datetime.now(timezone.utc) - dt).total_seconds() / 3600.0
        return round(max(0.0, delta), 2)
    except Exception:
        try:
            dt = datetime.strptime(ts_str[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            delta = (datetime.now(timezone.utc) - dt).total_seconds() / 3600.0
            return round(max(0.0, delta), 2)
        except Exception:
            return None


def get_rdap_registration(domain: str) -> Dict[str, Optional[str]]:
    """Query RDAP for creation & expiration dates with safe timeout."""
    if not domain or domain in {"localhost", "127.0.0.1"} or domain.replace(".", "").isdigit():
        return {"created": None, "expires": None}
    try:
        r = requests.get(f"https://rdap.org/domain/{domain}", timeout=4, allow_redirects=False)
        if r.ok:
            data = r.json()
            events = {ev.get("eventAction", "").lower(): ev.get("eventDate") for ev in data.get("events", [])}
            return {
                "created": events.get("registration"),
                "expires": events.get("expiration"),
            }
    except Exception:
        pass
    return {"created": None, "expires": None}


def get_earliest_cert_time(domain: str) -> Optional[str]:
    """Query crt.sh Certificate Transparency logs for earliest logged_at / not_before timestamp."""
    if not domain or domain in {"localhost", "127.0.0.1"} or domain.replace(".", "").isdigit():
        return None
    try:
        r = requests.get(
            f"https://crt.sh/?q=%25.{domain}&output=json",
            timeout=4,
            headers={"Accept": "application/json"},
            allow_redirects=False,
        )
        if r.ok:
            entries = r.json()
            times = [e.get("entry_timestamp") or e.get("not_before") for e in entries if e.get("entry_timestamp") or e.get("not_before")]
            return min(times) if times else None
    except Exception:
        pass
    return None


def get_passive_dns_first_seen(domain: str) -> Optional[str]:
    """Query CIRCL Passive DNS API for earliest seen A record timestamp."""
    if not domain or domain in {"localhost", "127.0.0.1"} or domain.replace(".", "").isdigit():
        return None
    try:
        r = requests.get(f"https://dns.circl.lu/dns/passive/?domain={domain}", timeout=4, allow_redirects=False)
        if r.ok:
            data = r.json().get("data", [])
            a_times = [rec.get("time_first") or rec.get("timestamp") for rec in data if rec.get("rrtype") == "A" and (rec.get("time_first") or rec.get("timestamp"))]
            if a_times:
                val = min(a_times)
                if isinstance(val, (int, float)):
                    return datetime.fromtimestamp(val, tz=timezone.utc).isoformat()
                return str(val)
    except Exception:
        pass
    return None


def check_urlhaus_host(domain: str) -> bool:
    """Check abuse.ch URLhaus host reputation (safe timeout, non-blocking)."""
    if not domain or domain in {"localhost", "127.0.0.1"}:
        return False
    try:
        r = requests.post("https://urlhaus-api.abuse.ch/v1/host/", data={"host": domain}, timeout=3)
        if r.ok:
            data = r.json()
            return data.get("query_status") == "ok" and int(data.get("url_count", 0)) > 0
    except Exception:
        pass
    return False


def get_or_enrich_domain_footprint(
    domain: str,
    tenant_id: str,
    db: Session,
    force_refresh: bool = False,
) -> DomainFootprint:
    """Return cached DomainFootprint (1h TTL) or enrich from RDAP, CT logs, Passive DNS, and URLhaus."""
    existing = (
        db.query(DomainFootprint)
        .filter(DomainFootprint.domain_name == domain, DomainFootprint.tenant_id == tenant_id)
        .first()
    )
    if existing and not force_refresh and existing.updated_at:
        updated = existing.updated_at if existing.updated_at.tzinfo else existing.updated_at.replace(tzinfo=timezone.utc)
        if (datetime.now(timezone.utc) - updated).total_seconds() < 3600:
            return existing

    rdap = get_rdap_registration(domain)
    created = rdap.get("created")
    age_hours = _parse_iso_age_hours(created)
    first_cert = get_earliest_cert_time(domain)
    passive_dns = get_passive_dns_first_seen(domain)
    in_uh = check_urlhaus_host(domain)

    if not existing:
        existing = DomainFootprint(domain_name=domain, tenant_id=tenant_id)
        db.add(existing)

    existing.registered_on = created
    existing.registry_expiry = rdap.get("expires")
    existing.domain_age_hours = age_hours
    existing.first_cert_on = first_cert
    existing.last_passive_dns_on = passive_dns
    existing.in_urlhaus = in_uh
    existing.updated_at = datetime.now(timezone.utc)
    try:
        db.commit()
        db.refresh(existing)
    except Exception:
        db.rollback()
    return existing


def evaluate_zero_hour_url(
    url: str,
    tenant_id: str,
    db: Session,
    enrich: bool = True,
) -> Dict[str, Any]:
    """Layered Zero-Hour Phishing evaluation combining lexical heuristics + first-seen footprint."""
    t0 = time.perf_counter()
    norm_url = normalize_url(url)
    parsed = urlparse(norm_url)
    hostname = (parsed.hostname or "").lower()
    root_domain = extract_root_domain(hostname)

    feats = extract_lexical_features(norm_url)
    lex_score, reasons = compute_lexical_score(norm_url, feats)
    lex_latency_ms = round((time.perf_counter() - t0) * 1000, 3)

    fp = None
    if enrich and root_domain and not is_trusted_domain(hostname) and is_public_routable_host(hostname):
        fp = get_or_enrich_domain_footprint(root_domain, tenant_id, db)

    # Stage 4: Signal Fusion
    fused_score = lex_score
    domain_age_hours = fp.domain_age_hours if fp else None
    if domain_age_hours is not None and not is_trusted_domain(hostname):
        if domain_age_hours < 6:
            fused_score = min(1.0, fused_score + 0.35)
            reasons.append(f"Zero-Hour Alert: Domain registered {domain_age_hours:.1f}h ago (<6h).")
        elif domain_age_hours < 24:
            fused_score = min(1.0, fused_score + 0.25)
            reasons.append(f"New Domain: Registered {domain_age_hours:.1f}h ago (<24h).")
        elif domain_age_hours < 168:
            fused_score = min(1.0, fused_score + 0.10)
            reasons.append(f"Recently registered domain ({round(domain_age_hours / 24, 1)} days old).")

    if fp and fp.in_urlhaus:
        fused_score = min(1.0, fused_score + 0.50)
        reasons.append("Domain flagged in abuse.ch URLhaus threat feed.")

    risk_score_100 = int(round(fused_score * 100))
    if risk_score_100 >= 50:
        category = "phishing"
        is_phishing = True
    elif risk_score_100 >= 25:
        category = "suspicious"
        is_phishing = False
    else:
        category = "clean"
        is_phishing = False

    # Log UrlLexicalScore
    try:
        db.add(UrlLexicalScore(
            url=norm_url,
            domain_name=root_domain,
            tenant_id=tenant_id,
            lexical_score=lex_score,
            final_risk_score=risk_score_100,
            category=category,
            features_json=json.dumps(feats),
            reasons_json=json.dumps(reasons),
        ))
        db.commit()
    except Exception:
        db.rollback()

    return {
        "normalized_url": norm_url,
        "domain": root_domain,
        "lexical_score": lex_score,
        "lexical_latency_ms": lex_latency_ms,
        "lexical_features": feats,
        "risk_score": risk_score_100,
        "category": category,
        "is_phishing": is_phishing,
        "reasons": reasons,
        "footprint": {
            "registered_on": fp.registered_on if fp else None,
            "registry_expiry": fp.registry_expiry if fp else None,
            "domain_age_hours": domain_age_hours,
            "first_cert_on": fp.first_cert_on if fp else None,
            "last_passive_dns_on": fp.last_passive_dns_on if fp else None,
            "in_urlhaus": fp.in_urlhaus if fp else False,
        },
    }
