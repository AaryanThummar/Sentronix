from app.workers.celery_app import celery_app
from app.core.database import SessionLocal
from app.services.zero_hour_phishing import get_or_enrich_domain_footprint, extract_root_domain


@celery_app.task(name="enrich_domain_footprint_task")
def enrich_domain_footprint_task(domain: str, tenant_id: str = "default-tenant", force_refresh: bool = False):
    """Background Celery task to enrich RDAP age, CT cert timestamp, Passive DNS, and URLhaus reputation."""
    db = SessionLocal()
    try:
        root = extract_root_domain(domain)
        fp = get_or_enrich_domain_footprint(root, tenant_id, db, force_refresh=force_refresh)
        return {
            "domain": fp.domain_name,
            "registered_on": fp.registered_on,
            "domain_age_hours": fp.domain_age_hours,
            "first_cert_on": fp.first_cert_on,
            "last_passive_dns_on": fp.last_passive_dns_on,
            "in_urlhaus": fp.in_urlhaus,
        }
    finally:
        db.close()
