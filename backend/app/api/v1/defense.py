from typing import Optional
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.vulnerability import UnifiedFinding
import re

router = APIRouter()

# Simple YARA-like regex malware signatures
THREAT_SIGNATURES = [
    {
        "name": "EICAR Test Virus Standard Signature",
        "pattern": r"X5O!P%@AP\[4\\PZX54\(P\^\)7CC\)7\}\$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!\$H\+H\*",
        "severity": "CRITICAL",
        "cwe_id": "CWE-506", # Embedded Malicious Code
        "description": "Standard anti-virus test file signature (EICAR) detected. Used for verifying anti-malware pipeline operational integrity."
    },
    {
        "name": "Reverse Shell Shellcode / Syntax",
        "pattern": r"(nc\s+-[e|c]\s+/(bin/)?(sh|bash|zsh))|(bash\s+-i\s*>&?\s*/dev/tcp/)|(fsockopen\(.*,\s*.*(4444|1337|9001|8080|8888))",
        "severity": "CRITICAL",
        "cwe_id": "CWE-78", # OS Command Injection / Remote Execution
        "description": "Active reverse shell socket connections or command execution syntax detected (e.g. Netcat connector, socket bind, or TCP stream pipe)."
    },
    {
        "name": "Dynamic Code Evaluation Payload (Web Shell)",
        "pattern": r"(eval\s*\(\s*base64_decode)|(eval\s*\(\s*\$_POST)|(system\s*\(\s*\$_(GET|POST|REQUEST))|(shell_exec\s*\(\s*\$_(GET|POST|REQUEST))|(exec\s*\(base64\.b64decode)|(eval\s*\(compile\()",
        "severity": "HIGH",
        "cwe_id": "CWE-94", # Code Injection
        "description": "Suspicious use of dynamic compilation/evaluation (eval/exec) coupled with external input parameters or base64 decoding. Highly indicative of webshell injection."
    },
    {
        "name": "Destructive CLI Execution Flag",
        "pattern": r"rm\s+-rf\s+/(?!$)",
        "severity": "HIGH",
        "cwe_id": "CWE-250", # Execution with Unnecessary Privileges
        "description": "A force delete command targeted at the root directory level was detected in script syntax."
    },
]

@router.post("/scan")
async def scan_file(file: UploadFile = File(...), db: Session = Depends(get_db), x_tenant_id: Optional[str] = Header(None)):
    tenant = x_tenant_id or "default-tenant"
    try:
        content_bytes = await file.read()
        # Decode as text (ignoring bad bytes for binary analysis)
        content_text = content_bytes.decode("utf-8", errors="ignore")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")

    findings_logged = []
    
    # Run signature scanner
    for sig in THREAT_SIGNATURES:
        match = re.search(sig["pattern"], content_text, re.IGNORECASE)
        if match:
            # Create standard Unified Finding
            finding = UnifiedFinding(
                scan_id="file-defense-scan",
                tenant_id=tenant,
                pillar="File & Data Defense",
                tool_used="Malware Scanner",
                vulnerability_title=sig["name"],
                severity=sig["severity"],
                cwe_id=sig["cwe_id"],
                location=file.filename,
                description=sig["description"]
            )
            db.add(finding)
            findings_logged.append({
                "title": sig["name"],
                "severity": sig["severity"],
                "cwe": sig["cwe_id"],
                "description": sig["description"]
            })

    db.commit()

    if not findings_logged:
        return {
            "filename": file.filename,
            "status": "clean",
            "findings_count": 0,
            "findings": []
        }
    
    return {
        "filename": file.filename,
        "status": "malicious",
        "findings_count": len(findings_logged),
        "findings": findings_logged
    }


# =============================================================================
# SENTRONIX V3: PHISHING & MALICIOUS URL INSPECTION ENGINE
# =============================================================================

KNOWN_BRANDS = [
    "paypal", "google", "microsoft", "apple", "amazon", "netflix", "facebook",
    "instagram", "chase", "bankofamerica", "wellsfargo", "binance", "coinbase",
    "dropbox", "github", "linkedin", "twitter", "whatsapp", "telegram"
]

SUSPICIOUS_TLDS = [
    ".xyz", ".top", ".tk", ".ml", ".ga", ".cf", ".gq", ".zip", ".mov",
    ".buzz", ".icu", ".work", ".click", ".link", ".cc", ".su", ".fit"
]

PHISHING_KEYWORDS = [
    "login", "verify", "secure", "account", "update", "banking", "signin",
    "password", "auth", "confirm", "wallet", "suspended", "security-alert",
    "billing", "invoice", "payment", "re-activate", "unlock"
]

@router.post("/check-url")
async def check_url(payload: dict, db: Session = Depends(get_db), x_tenant_id: Optional[str] = Header(None)):
    """
    Analyzes a URL for phishing, typosquatting, deceptive brand spoofing,
    and malware distribution vectors.
    """
    tenant = x_tenant_id or "default-tenant"
    url = payload.get("url", "").strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    risk_score = 0
    threat_reasons = []
    category = "clean"
    is_phishing = False

    from urllib.parse import urlparse
    url_lower = url.lower()
    parsed = urlparse(url_lower if url_lower.startswith(("http://", "https://")) else f"https://{url_lower}")
    hostname = (parsed.hostname or "").lower()

    TRUSTED_OFFICIAL_DOMAINS = (
        "localhost", "127.0.0.1", "github.com", "githubusercontent.com", "microsoft.com",
        "visualstudio.com", "aka.ms", "google.com", "googleapis.com", "gstatic.com",
        "youtube.com", "youtu.be", "apple.com", "icloud.com", "amazon.com", "aws.amazon.com",
        "python.org", "pypi.org", "nodejs.org", "npmjs.com", "nmap.org", "wireshark.org",
        "mozilla.org", "ubuntu.com", "debian.org", "docker.com", "cloudflare.com",
        "paypal.com", "netflix.com", "linkedin.com", "facebook.com", "instagram.com",
        "whatsapp.com", "wa.me", "binance.com", "coinbase.com", "wikipedia.org", "sourceforge.net",
    )
    is_trusted_domain = any(hostname == d or hostname.endswith("." + d) for d in TRUSTED_OFFICIAL_DOMAINS)

    if not is_trusted_domain:
        # 1. Check IP-based Hostname (e.g., http://192.168.1.1/login or http://45.33.32.156)
        ip_pattern = r"^(\d{1,3}\.){3}\d{1,3}$"
        if re.match(ip_pattern, hostname):
            risk_score += 45
            threat_reasons.append("URL uses raw numerical IP address instead of domain hostname (high phishing risk).")

        # 2. Check Punycode / IDN Homograph Attacks (e.g. xn-- in hostname)
        if "xn--" in hostname:
            risk_score += 40
            threat_reasons.append("Internationalized Domain Name (Punycode xn--) detected; potential homograph spoofing.")

        # 3. Check Suspicious TLDs ONLY on hostname (never match .zip downloads or /work paths)
        for tld in SUSPICIOUS_TLDS:
            if hostname.endswith(tld):
                risk_score += 25
                threat_reasons.append(f"Suspicious or high-abuse Top-Level Domain ({tld}) detected.")
                break

        # 4. Check Brand Impersonation ONLY in hostname/subdomain (never match blog/walkthrough paths)
        for brand in KNOWN_BRANDS:
            if brand in hostname:
                if not (hostname == f"{brand}.com" or hostname.endswith(f".{brand}.com") or hostname.endswith(f".{brand}.org") or hostname.endswith(f".{brand}.net")):
                    risk_score += 50
                    threat_reasons.append(f"Deceptive Brand Spoofing: Brand '{brand}' found in non-official domain '{hostname}'.")
                    break

        # 5. Typosquatting permutations ONLY on hostname
        typo_patterns = [
            (r"paypa[l1i]", "paypal"),
            (r"g[0o]{2}gle", "google"),
            (r"arnazon", "amazon"),
            (r"rnicrosoft|micros0ft", "microsoft"),
            (r"netf[l1i]x", "netflix"),
            (r"app[l1i]e", "apple"),
        ]
        for pattern, legit in typo_patterns:
            if re.search(pattern, hostname) and legit not in hostname:
                risk_score += 55
                threat_reasons.append(f"Typosquatting Detected: Domain '{hostname}' deliberately mimics '{legit}'.")

        # 6. Check Phishing Urgency Keywords combined with suspicious host signals
        keyword_matches = [kw for kw in PHISHING_KEYWORDS if kw in (parsed.path + "?" + parsed.query)]
        if len(keyword_matches) >= 3 and risk_score >= 20:
            risk_score += 25
            threat_reasons.append(f"Multiple credential/banking keywords on unverified host: {', '.join(keyword_matches[:3])}")

        # 7. Check Excessive Subdomains
        subdomain_count = hostname.count(".")
        if subdomain_count >= 4:
            risk_score += 25
            threat_reasons.append(f"Excessive subdomain nesting ({subdomain_count} levels); common in phishing camouflage.")

    # 8. Check @ Symbol credential confusion in authority/netloc
    if "@" in (parsed.netloc or ""):
        risk_score += 60
        threat_reasons.append("URL contains '@' credential confusion delimiter routing to secondary host.")

    # Fuse with Zero-Hour Lexical & First-Seen Domain Footprint (RDAP age, CT cert, Passive DNS, URLhaus)
    from app.services.zero_hour_phishing import evaluate_zero_hour_url
    enrich_flag = bool(payload.get("enrich", True))
    zh = evaluate_zero_hour_url(url, tenant_id=tenant, db=db, enrich=enrich_flag)
    for rsn in zh["reasons"]:
        if rsn not in threat_reasons:
            threat_reasons.append(rsn)
    risk_score = max(risk_score, zh["risk_score"])

    # Determine Severity
    if risk_score >= 50:
        is_phishing = True
        category = "phishing"
    elif risk_score >= 25:
        category = "suspicious"
    else:
        category = "clean"

    # Log to Unified Findings if malicious
    if is_phishing:
        try:
            age_note = (
                f" [NEW DOMAIN: {zh['footprint']['domain_age_hours']:.1f}h old]"
                if zh["footprint"].get("domain_age_hours") is not None and zh["footprint"]["domain_age_hours"] < 24
                else ""
            )
            finding = UnifiedFinding(
                scan_id="v3-phishing-url-scan",
                tenant_id=tenant,
                pillar="File & Data Defense",
                tool_used="Phishing Intelligence Engine",
                vulnerability_title=f"Phishing Link Intercepted{age_note}: {url[:80]}",
                severity="HIGH" if risk_score < 75 else "CRITICAL",
                cwe_id="CWE-1021", # Improper Restriction of Rendered UI / Deceptive Links
                location=url[:255],
                description=f"Automated defense intercepted a deceptive/zero-hour phishing URL. Risk Score: {min(risk_score, 100)}/100 (Lexical: {zh['lexical_score']}). Reasons: {'; '.join(threat_reasons)}"
            )
            db.add(finding)
            db.commit()
        except Exception:
            db.rollback()

    return {
        "url": url,
        "is_phishing": is_phishing,
        "risk_score": min(risk_score, 100),
        "category": category,
        "reasons": threat_reasons if threat_reasons else ["No known malicious patterns identified."],
        "lexical_score": zh["lexical_score"],
        "lexical_latency_ms": zh["lexical_latency_ms"],
        "lexical_features": zh["lexical_features"],
        "domain": zh["domain"],
        "domain_age_hours": zh["footprint"].get("domain_age_hours"),
        "registered_on": zh["footprint"].get("registered_on"),
        "first_cert_on": zh["footprint"].get("first_cert_on"),
        "last_passive_dns_on": zh["footprint"].get("last_passive_dns_on"),
        "in_urlhaus": zh["footprint"].get("in_urlhaus", False),
        "footprint": zh["footprint"],
    }


@router.get("/domain-info")
def get_domain_info(
    domain: str,
    refresh: bool = False,
    db: Session = Depends(get_db),
    x_tenant_id: Optional[str] = Header(None),
):
    """Return cached or freshly enriched RDAP age, earliest CT cert, Passive DNS first-seen, and URLhaus status."""
    from app.services.zero_hour_phishing import extract_root_domain, get_or_enrich_domain_footprint
    tenant = x_tenant_id or "default-tenant"
    root = extract_root_domain(domain)
    if not root:
        raise HTTPException(status_code=400, detail="Valid domain is required")
    fp = get_or_enrich_domain_footprint(root, tenant, db, force_refresh=refresh)
    return {
        "domain": fp.domain_name,
        "tenant_id": fp.tenant_id,
        "registered_on": fp.registered_on,
        "registry_expiry": fp.registry_expiry,
        "domain_age_hours": fp.domain_age_hours,
        "first_cert_on": fp.first_cert_on,
        "last_passive_dns_on": fp.last_passive_dns_on,
        "in_urlhaus": fp.in_urlhaus,
        "updated_at": fp.updated_at.isoformat() if fp.updated_at else None,
    }


@router.post("/check-email")
async def check_email(payload: dict, db: Session = Depends(get_db)):
    """
    Scans email body text and sender metadata for phishing urgency cues,
    spoofed domains, and deceptive links.
    """
    subject = payload.get("subject", "")
    sender = payload.get("sender", "")
    body = payload.get("body", "")
    links = payload.get("links", [])

    risk_score = 0
    threat_reasons = []

    text_to_scan = f"{subject} {body}".lower()

    # Urgency cues
    urgency_phrases = [
        "account suspended", "immediate action required", "verify your identity within 24 hours",
        "unauthorized transaction detected", "reset your password immediately", "failure to respond will result in closure",
        "wire transfer pending", "tax refund pending", "confirm your credit card details"
    ]
    matched_phrases = [p for p in urgency_phrases if p in text_to_scan]
    if matched_phrases:
        risk_score += 35
        threat_reasons.append(f"High-urgency social engineering cues detected: '{matched_phrases[0]}'")

    # Sender vs Brand mismatch
    for brand in KNOWN_BRANDS:
        if brand in subject.lower() or brand in body.lower():
            if sender and not sender.lower().endswith(f"@{brand}.com"):
                risk_score += 45
                threat_reasons.append(f"Sender domain mismatch: Email claims to represent '{brand}' but originates from '{sender}'.")
                break

    # Check embedded links
    for link in links:
        link_lower = link.lower()
        if any(tld in link_lower for tld in SUSPICIOUS_TLDS):
            risk_score += 30
            threat_reasons.append("Email contains links pointing to high-risk / untrusted Top-Level Domains.")
            break

    is_phishing = risk_score >= 40
    return {
        "is_phishing": is_phishing,
        "risk_score": min(risk_score, 100),
        "category": "phishing" if is_phishing else ("suspicious" if risk_score >= 20 else "clean"),
        "reasons": threat_reasons if threat_reasons else ["Email body appears benign."]
    }


# =============================================================================
# BLUE TEAM: LOG & IOC THREAT HUNTER + HARDENING CONFIG GENERATOR
# =============================================================================

LOG_IOC_RULES = [
    ("SQL Injection Probe", re.compile(r"(?i)(union\s+select|or\s+1=1|information_schema|sleep\(\d+\))"), "CRITICAL", "Block source IP at WAF and verify parameterized queries."),
    ("Path Traversal Attempt", re.compile(r"(\.\./\.\./|/etc/passwd|/etc/shadow|win\.ini)"), "HIGH", "Enforce canonical path jail and strip '..' segments."),
    ("XSS / Script Injection Probe", re.compile(r"(?i)(<script|onerror\s*=|onload\s*=|javascript:)"), "HIGH", "Enable strict Content-Security-Policy and HTML output encoding."),
    ("Brute-Force / Auth Failure Spike", re.compile(r"(?i)(401|403|failed\s+password|invalid\s+credentials|unauthorized)"), "MEDIUM", "Enable rate limiting / fail2ban lockout after 5 failed attempts."),
    ("Automated Scanner User-Agent", re.compile(r"(?i)(sqlmap|nikto|nmap|dirbuster|gobuster|nuclei|masscan)"), "MEDIUM", "Drop known offensive scanner signatures at reverse proxy."),
]


@router.post("/analyze-logs")
async def analyze_logs_for_iocs(payload: dict, db: Session = Depends(get_db), x_tenant_id: Optional[str] = Header(None)):
    tenant = x_tenant_id or "default-tenant"
    log_text = (payload.get("logs") or "").strip()
    if not log_text:
        raise HTTPException(status_code=400, detail="Log text is required")

    lines = log_text.splitlines()
    detections = []
    ip_hits = {}
    ip_re = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")

    for idx, line in enumerate(lines[:500], start=1):
        for ip in ip_re.findall(line):
            ip_hits[ip] = ip_hits.get(ip, 0) + 1
        for rule_name, pattern, sev, action in LOG_IOC_RULES:
            if pattern.search(line):
                detections.append({
                    "line": idx,
                    "rule": rule_name,
                    "severity": sev,
                    "excerpt": line[:180],
                    "recommended_action": action,
                })

    suspicious_ips = sorted(
        [{"ip": ip, "events": count} for ip, count in ip_hits.items()],
        key=lambda x: x["events"],
        reverse=True,
    )[:10]

    for det in detections[:10]:
        db.add(UnifiedFinding(
            scan_id="blue-team-log-hunt",
            tenant_id=tenant,
            pillar="Blue Team SOC & Log Defense",
            tool_used="SentroniX Log Hunter",
            vulnerability_title=det["rule"],
            severity=det["severity"],
            cwe_id="CWE-778",
            location=f"Log Line {det['line']}",
            description=det["recommended_action"],
            raw_payload=det["excerpt"],
        ))
    if detections:
        db.commit()

    return {
        "lines_analyzed": len(lines[:500]),
        "detections_count": len(detections),
        "detections": detections[:50],
        "top_source_ips": suspicious_ips,
    }


@router.post("/hardening-config")
async def generate_hardening_config(payload: dict):
    stack = (payload.get("stack") or "fastapi").lower()
    if stack == "nginx":
        snippet = """# Nginx Blue Team Security Hardening Headers
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none';" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
server_tokens off;"""
    elif stack == "express":
        snippet = """// Express.js Blue Team Security Middleware
import helmet from "helmet";
import rateLimit from "express-rate-limit";

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], frameAncestors: ["'none'"] } },
  hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
}));
app.use("/api/", rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));"""
    else:
        snippet = """# FastAPI Blue Team Security Headers Middleware
from starlette.middleware.base import BaseHTTPMiddleware

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none';"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response"""

    return {"stack": stack, "config": snippet}


