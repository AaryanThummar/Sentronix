from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, Boolean, Text, DateTime
from app.core.database import Base


class DomainFootprint(Base):
    __tablename__ = "domain_footprints"

    id = Column(Integer, primary_key=True, index=True)
    domain_name = Column(String, index=True, nullable=False)
    tenant_id = Column(String, index=True, default="default-tenant")
    registered_on = Column(String, nullable=True)
    registry_expiry = Column(String, nullable=True)
    domain_age_hours = Column(Float, nullable=True)
    first_cert_on = Column(String, nullable=True)
    last_passive_dns_on = Column(String, nullable=True)
    asn = Column(String, nullable=True)
    isp = Column(String, nullable=True)
    in_urlhaus = Column(Boolean, default=False)
    in_phishtank = Column(Boolean, default=False)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class UrlLexicalScore(Base):
    __tablename__ = "url_lexical_scores"

    id = Column(Integer, primary_key=True, index=True)
    url = Column(Text, nullable=False)
    domain_name = Column(String, index=True, nullable=False)
    tenant_id = Column(String, index=True, default="default-tenant")
    lexical_score = Column(Float, default=0.0)
    final_risk_score = Column(Integer, default=0)
    category = Column(String, default="clean")
    features_json = Column(Text, nullable=True)
    reasons_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
