from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Boolean
from app.core.database import Base


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    folder_path = Column(String, unique=True, index=True, nullable=False)
    workspace_id = Column(String, unique=True, index=True, nullable=False)
    file_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    last_opened_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ProjectChatLog(Base):
    __tablename__ = "project_chat_logs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False)
    role = Column(String, nullable=False)  # 'user' | 'assistant' | 'system'
    event_type = Column(String, default="chat")  # 'chat' | 'scan' | 'folder_open' | 'remediation'
    title = Column(String, nullable=True)
    content = Column(Text, nullable=False)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ProjectScript(Base):
    __tablename__ = "project_scripts"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False)
    name = Column(String, nullable=False)
    category = Column(String, default="Custom")
    severity = Column(String, default="HIGH")
    cwe_id = Column(String, default="CWE-20")
    pattern_regex = Column(Text, nullable=False)
    description = Column(Text, nullable=False)
    script_code = Column(Text, nullable=False)
    is_prebuilt = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
