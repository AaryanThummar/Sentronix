import os
import re
import ssl
import json
import socket
import hashlib
import subprocess
from urllib.parse import urlparse
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
import requests
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.config import settings
from app.models.project import Project, ProjectChatLog, ProjectScript
from app.models.vulnerability import UnifiedFinding
from app.services.ai_engine import ai_engine

router = APIRouter()

SCAN_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".env", ".json",
    ".yml", ".yaml", ".sql", ".sh", ".bat", ".html", ".php", ".go", ".java"
}
IGNORE_DIRS = {"node_modules", ".git", "venv", ".venv", "__pycache__", "dist", "build", ".next"}

SECURITY_PATTERNS = [
    (
        re.compile(r"(?i)(api_key|secret_key|password|token)\s*=\s*['\"][^'\"]{8,}['\"]"),
        "Hardcoded Secret or Credential Detected",
        "HIGH",
        "CWE-798",
        "Avoid hardcoding credentials in source files; load secrets from environment variables."
    ),
    (
        re.compile(r"\beval\s*\("),
        "Unsafe Dynamic Code Execution (eval)",
        "HIGH",
        "CWE-95",
        "Replace eval() with safe parsing or explicit dispatch logic."
    ),
    (
        re.compile(r"dangerouslySetInnerHTML|\.innerHTML\s*="),
        "Potential DOM Cross-Site Scripting (XSS)",
        "MEDIUM",
        "CWE-79",
        "Sanitize HTML content with DOMPurify or use safe React JSX rendering."
    ),
    (
        re.compile(r"subprocess\.\w+\([^)]*shell\s*=\s*True"),
        "OS Command Injection Risk (shell=True)",
        "CRITICAL",
        "CWE-78",
        "Pass command arguments as a list with shell=False."
    ),
    (
        re.compile(r"f['\"]SELECT\s+.*\{.*\}|f['\"]INSERT\s+.*\{.*\}"),
        "Potential SQL Injection via String Interpolation",
        "CRITICAL",
        "CWE-89",
        "Use parameterized SQLAlchemy queries or bind parameters instead of f-strings."
    ),
]

PREBUILT_SCRIPTS = [
    {
        "name": "SQL Injection String Interpolation Audit",
        "category": "Injection Guard",
        "severity": "CRITICAL",
        "cwe_id": "CWE-89",
        "pattern_regex": r"(f['\"]SELECT\s+.*\{.*\}|execute\s*\(\s*f['\"]|\.format\s*\(.*SELECT)",
        "description": "Detects unparameterized SQL queries built with f-strings or .format() that allow SQL injection.",
        "script_code": "# SentroniX Pre-Built Validation Rule: SQLi Guard\nimport re\nPATTERN = r\"(f['\\\"]SELECT\\s+.*\\{.*\\}|execute\\s*\\(\\s*f['\\\"])\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Command Execution Shell Injection Check",
        "category": "RCE Defense",
        "severity": "CRITICAL",
        "cwe_id": "CWE-78",
        "pattern_regex": r"(subprocess\.\w+\([^)]*shell\s*=\s*True|os\.system\s*\()",
        "description": "Flags dangerous shell=True or os.system() calls that can lead to OS command injection.",
        "script_code": "# SentroniX Pre-Built Validation Rule: Command Injection\nimport re\nPATTERN = r\"(subprocess\\.\\w+\\([^)]*shell\\s*=\\s*True|os\\.system\\s*\\()\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Hardcoded Secrets & API Key Scanner",
        "category": "Secrets",
        "severity": "HIGH",
        "cwe_id": "CWE-798",
        "pattern_regex": r"(?i)(api_key|secret_key|jwt_secret|password|private_key)\s*[:=]\s*['\"][A-Za-z0-9_\-]{10,}['\"]",
        "description": "Scans source and config files for hardcoded secrets, tokens, or passwords.",
        "script_code": "# SentroniX Pre-Built Validation Rule: Secret Leak Check\nimport re\nPATTERN = r\"(?i)(api_key|secret_key|password)\\s*[:=]\\s*['\\\"][^'\\\"]{10,}['\\\"]\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "XSS & Unsafe HTML Sink Verification",
        "category": "XSS Defense",
        "severity": "HIGH",
        "cwe_id": "CWE-79",
        "pattern_regex": r"(dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\()",
        "description": "Checks frontend components for unsanitized DOM injection sinks.",
        "script_code": "# SentroniX Pre-Built Validation Rule: DOM XSS Check\nimport re\nPATTERN = r\"(dangerouslySetInnerHTML|\\.innerHTML\\s*=|document\\.write\\s*\\()\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Permissive CORS Wildcard Policy Check",
        "category": "Access Control",
        "severity": "MEDIUM",
        "cwe_id": "CWE-942",
        "pattern_regex": r"allow_origins\s*=\s*\[\s*['\"]\*['\"]\s*\]",
        "description": "Verifies whether backend APIs allow wildcard '*' CORS origins with credentials.",
        "script_code": "# SentroniX Pre-Built Validation Rule: CORS Policy\nimport re\nPATTERN = r\"allow_origins\\s*=\\s*\\[\\s*['\\\"]\\*['\\\"]\\s*\\]\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Missing Security Headers & Clickjacking Audit",
        "category": "Network & Headers",
        "severity": "MEDIUM",
        "cwe_id": "CWE-1021",
        "pattern_regex": r"(X-Frame-Options|Content-Security-Policy|Strict-Transport-Security)",
        "description": "Audits web middleware/config for missing HSTS, CSP, or X-Frame-Options headers.",
        "script_code": "# SentroniX Network Validation Rule: Security Headers\nimport re\nPATTERN = r\"(X-Frame-Options|Content-Security-Policy|Strict-Transport-Security)\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Insecure HTTP / Unencrypted Transport Check",
        "category": "Network & TLS",
        "severity": "HIGH",
        "cwe_id": "CWE-319",
        "pattern_regex": r"http://(?!localhost|127\.0\.0\.1)[a-zA-Z0-9\.-]+",
        "description": "Detects plaintext http:// external endpoints where encrypted https:// TLS should be enforced.",
        "script_code": "# SentroniX Network Validation Rule: Cleartext HTTP\nimport re\nPATTERN = r\"http://(?!localhost|127\\.0\\.0\\.1)[a-zA-Z0-9\\.-]+\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
    {
        "name": "Cookie Security Flags Audit (HttpOnly / Secure)",
        "category": "Session & Network",
        "severity": "MEDIUM",
        "cwe_id": "CWE-614",
        "pattern_regex": r"set_cookie\s*\([^)]*\)",
        "description": "Inspects cookie-setting calls to ensure Secure, HttpOnly, and SameSite flags are configured.",
        "script_code": "# SentroniX Network Validation Rule: Cookie Flags\nimport re\nPATTERN = r\"set_cookie\\s*\\([^)]*\\)\"\ndef validate(file_text):\n    return re.findall(PATTERN, file_text)",
    },
]


def _make_workspace_id(folder_path: str, name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", name.lower()).strip("-")[:20] or "proj"
    digest = hashlib.sha1(folder_path.encode("utf-8")).hexdigest()[:8]
    return f"proj-{slug}-{digest}"


def _ensure_prebuilt_scripts(project_id: int, db: Session):
    existing_names = {
        s.name for s in db.query(ProjectScript.name).filter(ProjectScript.project_id == project_id).all()
    }
    added = False
    for item in PREBUILT_SCRIPTS:
        if item["name"] not in existing_names:
            db.add(ProjectScript(
                project_id=project_id,
                name=item["name"],
                category=item["category"],
                severity=item["severity"],
                cwe_id=item["cwe_id"],
                pattern_regex=item["pattern_regex"],
                description=item["description"],
                script_code=item["script_code"],
                is_prebuilt=True,
            ))
            added = True
    if added:
        db.commit()


def _serialize_project(p: Project, db: Session) -> Dict[str, Any]:
    findings_count = db.query(UnifiedFinding).filter(UnifiedFinding.tenant_id == p.workspace_id).count()
    logs_count = db.query(ProjectChatLog).filter(ProjectChatLog.project_id == p.id).count()
    return {
        "id": p.id,
        "name": p.name,
        "folder_path": p.folder_path,
        "workspace_id": p.workspace_id,
        "file_count": p.file_count,
        "findings_count": findings_count,
        "logs_count": logs_count,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "last_opened_at": p.last_opened_at.isoformat() if p.last_opened_at else None,
    }


def _serialize_log(log: ProjectChatLog) -> Dict[str, Any]:
    meta = None
    if log.metadata_json:
        try:
            meta = json.loads(log.metadata_json)
        except Exception:
            meta = None
    return {
        "id": log.id,
        "project_id": log.project_id,
        "role": log.role,
        "event_type": log.event_type,
        "title": log.title,
        "content": log.content,
        "metadata": meta,
        "created_at": log.created_at.isoformat() if log.created_at else None,
    }


def _serialize_script(s: ProjectScript) -> Dict[str, Any]:
    return {
        "id": s.id,
        "project_id": s.project_id,
        "name": s.name,
        "category": s.category,
        "severity": s.severity,
        "cwe_id": s.cwe_id,
        "pattern_regex": s.pattern_regex,
        "description": s.description,
        "script_code": s.script_code,
        "is_prebuilt": s.is_prebuilt,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


class ProjectOpenRequest(BaseModel):
    name: str
    folder_path: str
    file_count: Optional[int] = 0
    sample_files: Optional[List[str]] = None


class FolderFileInput(BaseModel):
    path: str
    content: Optional[str] = None


class ProjectScanRequest(BaseModel):
    files: Optional[List[FolderFileInput]] = None


class ProjectChatRequest(BaseModel):
    message: str
    api_key: Optional[str] = None


class CreateScriptRequest(BaseModel):
    name: str
    category: Optional[str] = "Custom"
    severity: Optional[str] = "HIGH"
    cwe_id: Optional[str] = "CWE-20"
    pattern_regex: Optional[str] = ""
    description: Optional[str] = "Custom security validation rule"
    script_code: Optional[str] = None


class RunScriptRequest(BaseModel):
    api_key: Optional[str] = None


class NetworkAuditRequest(BaseModel):
    url: str
    api_key: Optional[str] = None
    mode: Optional[str] = "all"


class GitCloneRequest(BaseModel):
    repo_url: str
    name: Optional[str] = None


class LiveLinkRequest(BaseModel):
    url: str
    name: Optional[str] = None
    api_key: Optional[str] = None


class ApplyDirectPatchRequest(BaseModel):
    file_path: str
    new_content: Optional[str] = None
    vulnerable_snippet: Optional[str] = None
    remediated_snippet: Optional[str] = None


@router.get("")
def list_projects(db: Session = Depends(get_db)):
    projects = db.query(Project).order_by(Project.last_opened_at.desc()).all()
    return [_serialize_project(p, db) for p in projects]


@router.post("")
def open_or_create_project(payload: ProjectOpenRequest, db: Session = Depends(get_db)):
    clean_path = payload.folder_path.strip()
    clean_name = payload.name.strip() or os.path.basename(clean_path.rstrip("\\/")) or "Untitled Project"
    if not clean_path:
        raise HTTPException(status_code=400, detail="folder_path is required")

    now = datetime.now(timezone.utc)
    existing = db.query(Project).filter(Project.folder_path == clean_path).first()
    if existing:
        existing.last_opened_at = now
        if payload.file_count:
            existing.file_count = payload.file_count
        _ensure_prebuilt_scripts(existing.id, db)
        db.add(ProjectChatLog(
            project_id=existing.id,
            role="system",
            event_type="folder_open",
            title="Project Folder Reopened",
            content=f"Opened project workspace `{existing.name}` ({existing.folder_path}). Restored isolated findings and history.",
        ))
        db.commit()
        db.refresh(existing)
        return _serialize_project(existing, db)

    detected_count = payload.file_count or 0
    if detected_count == 0 and os.path.isdir(clean_path):
        for root, dirs, files in os.walk(clean_path):
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
            detected_count += len(files)

    ws_id = _make_workspace_id(clean_path, clean_name)
    project = Project(
        name=clean_name,
        folder_path=clean_path,
        workspace_id=ws_id,
        file_count=detected_count,
        created_at=now,
        last_opened_at=now,
    )
    db.add(project)
    db.commit()
    db.refresh(project)

    _ensure_prebuilt_scripts(project.id, db)

    sample_meta = json.dumps({"sample_files": payload.sample_files[:25]}) if payload.sample_files else None
    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="folder_open",
        title="Project Workspace Initialized",
        content=f"Created isolated workspace for `{project.name}` at `{project.folder_path}` ({detected_count} files indexed). All scans, findings, and AI chat logs are scoped to this folder.",
        metadata_json=sample_meta,
    ))
    db.commit()
    return _serialize_project(project, db)


@router.post("/clone-git")
def clone_git_project(payload: GitCloneRequest, db: Session = Depends(get_db)):
    repo_url = payload.repo_url.strip()
    if not repo_url.startswith(("https://", "http://")):
        raise HTTPException(status_code=400, detail="Git repository URL must start with https:// or http://")

    raw_name = (payload.name or "").strip()
    if not raw_name:
        tail = repo_url.rstrip("/").split("/")[-1]
        raw_name = tail[:-4] if tail.endswith(".git") else tail
    clean_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", raw_name).strip("-") or "git-repo"

    workspaces_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../workspaces"))
    os.makedirs(workspaces_root, exist_ok=True)
    url_hash = hashlib.sha1(repo_url.encode("utf-8")).hexdigest()[:8]
    target_dir = os.path.join(workspaces_root, f"{clean_name}-{url_hash}")

    now = datetime.now(timezone.utc)
    if os.path.isdir(os.path.join(target_dir, ".git")):
        try:
            subprocess.run(["git", "-C", target_dir, "pull", "--ff-only"], check=False, capture_output=True, text=True, timeout=30)
        except Exception:
            pass
    else:
        try:
            res = subprocess.run(
                ["git", "clone", "--depth", "1", repo_url, target_dir],
                capture_output=True,
                text=True,
                timeout=60,
            )
            if res.returncode != 0:
                raise HTTPException(status_code=400, detail=f"Git clone failed: {res.stderr.strip() or 'Unable to clone repository'}")
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=504, detail="Git clone timed out after 60 seconds")
        except FileNotFoundError:
            raise HTTPException(status_code=500, detail="Git CLI is not installed on the server")

    detected_count = 0
    for root, dirs, files in os.walk(target_dir):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        detected_count += len(files)

    existing = db.query(Project).filter(Project.folder_path == target_dir).first()
    if existing:
        existing.last_opened_at = now
        existing.file_count = detected_count
        _ensure_prebuilt_scripts(existing.id, db)
        db.add(ProjectChatLog(
            project_id=existing.id,
            role="system",
            event_type="folder_open",
            title="Git Repository Refreshed",
            content=f"Pulled latest changes for `{existing.name}` from `{repo_url}` ({detected_count} files).",
        ))
        db.commit()
        db.refresh(existing)
        return _serialize_project(existing, db)

    ws_id = _make_workspace_id(target_dir, clean_name)
    project = Project(
        name=clean_name,
        folder_path=target_dir,
        workspace_id=ws_id,
        file_count=detected_count,
        created_at=now,
        last_opened_at=now,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    _ensure_prebuilt_scripts(project.id, db)

    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="folder_open",
        title="Git Repository Imaged & Opened",
        content=f"Cloned `{repo_url}` into isolated local workspace `{target_dir}` ({detected_count} files indexed).",
    ))
    db.commit()
    return _serialize_project(project, db)


@router.post("/live-link")
def create_live_link_project(
    payload: LiveLinkRequest,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
):
    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="Live URL is required")
    if not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"

    parsed = urlparse(raw_url)
    hostname = parsed.hostname
    if not hostname:
        raise HTTPException(status_code=400, detail="Invalid URL hostname")

    clean_name = (payload.name or "").strip() or hostname
    now = datetime.now(timezone.utc)

    project = db.query(Project).filter(Project.folder_path == raw_url).first()
    if project:
        project.last_opened_at = now
        _ensure_prebuilt_scripts(project.id, db)
    else:
        ws_id = _make_workspace_id(raw_url, clean_name)
        project = Project(
            name=clean_name,
            folder_path=raw_url,
            workspace_id=ws_id,
            file_count=1,
            created_at=now,
            last_opened_at=now,
        )
        db.add(project)
        db.commit()
        db.refresh(project)
        _ensure_prebuilt_scripts(project.id, db)
        db.add(ProjectChatLog(
            project_id=project.id,
            role="system",
            event_type="folder_open",
            title="Live Link Workspace Initialized",
            content=f"Created isolated workspace `{project.name}` for live URL `{raw_url}`.",
        ))
        db.commit()

    audit_report = None
    try:
        audit_report = run_network_audit(
            project.id,
            NetworkAuditRequest(url=raw_url, api_key=payload.api_key),
            x_gemini_api_key=x_gemini_api_key,
            db=db,
        )
    except HTTPException:
        pass

    return {
        "project": _serialize_project(project, db),
        "audit": audit_report,
    }


@router.delete("/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    db.query(ProjectScript).filter(ProjectScript.project_id == project_id).delete()
    db.query(ProjectChatLog).filter(ProjectChatLog.project_id == project_id).delete()
    db.query(UnifiedFinding).filter(UnifiedFinding.tenant_id == project.workspace_id).delete()
    db.delete(project)
    db.commit()
    return {"status": "deleted", "id": project_id}


@router.get("/{project_id}/tree")
def get_project_tree(project_id: int, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if not os.path.isdir(project.folder_path):
        return {
            "is_local_disk": False,
            "root": project.name,
            "tree": [],
            "message": "Open via full local path (e.g. C:\\path\\to\\folder) to browse live disk files.",
        }

    def build_node(dir_path: str, depth: int = 0) -> List[Dict[str, Any]]:
        if depth > 4:
            return []
        items = []
        try:
            entries = sorted(os.scandir(dir_path), key=lambda e: (not e.is_dir(), e.name.lower()))
        except Exception:
            return []

        for entry in entries[:120]:
            if entry.name in IGNORE_DIRS:
                continue
            rel = os.path.relpath(entry.path, project.folder_path).replace("\\", "/")
            if entry.is_dir():
                items.append({
                    "name": entry.name,
                    "path": rel,
                    "type": "dir",
                    "children": build_node(entry.path, depth + 1),
                })
            else:
                try:
                    size = entry.stat().st_size
                except Exception:
                    size = 0
                items.append({
                    "name": entry.name,
                    "path": rel,
                    "type": "file",
                    "size": size,
                })
        return items

    sev_rank = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1, "INFO": 0}
    flagged_files: Dict[str, Any] = {}
    project_findings = (
        db.query(UnifiedFinding)
        .filter(UnifiedFinding.tenant_id == project.workspace_id)
        .order_by(UnifiedFinding.id.desc())
        .all()
    )
    for f in project_findings:
        if not f.location:
            continue
        norm = f.location.replace("\\", "/").lstrip("./")
        entry = flagged_files.get(norm)
        f_sev = (f.severity or "MEDIUM").upper()
        if not entry:
            flagged_files[norm] = {
                "count": 1,
                "max_severity": f_sev,
                "top_finding": {
                    "id": f.id,
                    "title": f.vulnerability_title,
                    "severity": f_sev,
                    "location": f.location,
                    "description": f.description,
                    "tool": f.tool_used or "SentroniX Scanner",
                },
            }
        else:
            entry["count"] += 1
            if sev_rank.get(f_sev, 0) > sev_rank.get(entry["max_severity"], 0):
                entry["max_severity"] = f_sev
                entry["top_finding"] = {
                    "id": f.id,
                    "title": f.vulnerability_title,
                    "severity": f_sev,
                    "location": f.location,
                    "description": f.description,
                    "tool": f.tool_used or "SentroniX Scanner",
                }

    return {
        "is_local_disk": True,
        "root": project.name,
        "folder_path": project.folder_path,
        "tree": build_node(project.folder_path),
        "flagged_files": flagged_files,
    }


@router.get("/{project_id}/file")
def read_project_file(project_id: int, path: str = Query(...), db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not os.path.isdir(project.folder_path):
        raise HTTPException(status_code=400, detail="Project folder is not accessible on local disk")

    root_abs = os.path.abspath(project.folder_path)
    target_abs = os.path.abspath(os.path.join(root_abs, path))
    if os.path.commonpath([root_abs, target_abs]) != root_abs or not os.path.isfile(target_abs):
        raise HTTPException(status_code=404, detail="File not found in project")

    try:
        with open(target_abs, "r", encoding="utf-8", errors="replace") as fh:
            content = fh.read(120_000)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return {"path": path, "content": content, "size": os.path.getsize(target_abs)}


@router.post("/{project_id}/apply-patch")
def apply_direct_file_patch(project_id: int, payload: ApplyDirectPatchRequest, db: Session = Depends(get_db)):
    """
    Applies an AI remediation patch or edited code directly to a file inside the project folder.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not os.path.isdir(project.folder_path):
        raise HTTPException(status_code=400, detail="Project folder is not accessible on local disk")

    root_abs = os.path.abspath(project.folder_path)
    target_abs = os.path.abspath(os.path.join(root_abs, payload.file_path))
    if os.path.commonpath([root_abs, target_abs]) != root_abs or not os.path.isfile(target_abs):
        raise HTTPException(status_code=404, detail="Target file not found inside project folder")

    try:
        with open(target_abs, "r", encoding="utf-8", errors="replace") as fh:
            original = fh.read()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read file: {str(e)}")

    updated_content = None
    mode = "direct_edit"

    if payload.new_content is not None:
        updated_content = payload.new_content
    elif payload.vulnerable_snippet and payload.remediated_snippet:
        if payload.vulnerable_snippet in original:
            updated_content = original.replace(payload.vulnerable_snippet, payload.remediated_snippet, 1)
            mode = "snippet_replace"
        else:
            raise HTTPException(
                status_code=400,
                detail="Vulnerable snippet not found verbatim in file; edit the code in the workspace editor and click Patch File Directly."
            )
    else:
        raise HTTPException(status_code=400, detail="Provide new_content or vulnerable_snippet + remediated_snippet")

    try:
        with open(target_abs, "w", encoding="utf-8") as fh:
            fh.write(updated_content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to write patched file: {str(e)}")

    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="remediation",
        title=f"Direct Patch Applied: {payload.file_path}",
        content=f"Patched `{payload.file_path}` directly on disk ({mode}).",
    ))
    db.commit()

    return {
        "status": "patched",
        "file_path": payload.file_path,
        "mode": mode,
        "size": len(updated_content),
    }


@router.get("/{project_id}/logs")
def get_project_logs(project_id: int, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    logs = (
        db.query(ProjectChatLog)
        .filter(ProjectChatLog.project_id == project_id)
        .order_by(ProjectChatLog.id.asc())
        .all()
    )
    return [_serialize_log(l) for l in logs]


@router.post("/{project_id}/run-env-checks")
def run_scan_environment(project_id: int, payload: Optional[ProjectScanRequest] = None, db: Session = Depends(get_db)):
    """
    Scan Environment: detects project stack, runs static SAST + config + secret checks,
    saves isolated findings, and returns a structured environment check report.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    scanned_files = 0
    discovered = []
    detected_stack = []
    checks = []
    scan_id = f"env-{project.id}-{int(datetime.now(timezone.utc).timestamp())}"

    def _scan_text(rel_path: str, text: str):
        if os.path.basename(rel_path) == ".env":
            discovered.append({
                "title": "Environment Secret File Exposed (.env)",
                "severity": "MEDIUM",
                "cwe": "CWE-200",
                "location": rel_path,
                "description": "Ensure .env is excluded from version control and production bundles.",
                "snippet": ".env file present in project folder",
            })
        for pattern, title, severity, cwe, desc in SECURITY_PATTERNS:
            match = pattern.search(text)
            if match:
                discovered.append({
                    "title": title,
                    "severity": severity,
                    "cwe": cwe,
                    "location": rel_path,
                    "description": desc,
                    "snippet": match.group(0)[:180],
                })

    if payload and payload.files:
        for f in payload.files[:200]:
            scanned_files += 1
            if f.content:
                _scan_text(f.path, f.content)
    elif os.path.isdir(project.folder_path):
        if os.path.exists(os.path.join(project.folder_path, "requirements.txt")) or os.path.exists(os.path.join(project.folder_path, "backend", "requirements.txt")):
            detected_stack.append("Python / FastAPI")
        if os.path.exists(os.path.join(project.folder_path, "package.json")) or os.path.exists(os.path.join(project.folder_path, "frontend", "package.json")):
            detected_stack.append("Node.js / React")
        if os.path.exists(os.path.join(project.folder_path, "Dockerfile")):
            detected_stack.append("Docker Container")

        for root, dirs, files in os.walk(project.folder_path):
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
            for fname in files:
                _, ext = os.path.splitext(fname)
                if ext.lower() not in SCAN_EXTENSIONS and fname != ".env":
                    continue
                full_path = os.path.join(root, fname)
                rel_path = os.path.relpath(full_path, project.folder_path)
                scanned_files += 1
                try:
                    if os.path.getsize(full_path) <= 250_000:
                        with open(full_path, "r", encoding="utf-8", errors="ignore") as fh:
                            _scan_text(rel_path, fh.read())
                except Exception:
                    continue
                if scanned_files >= 300:
                    break
            if scanned_files >= 300:
                break

    for item in discovered[:30]:
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=project.workspace_id,
            pillar="Scan Environment Audit",
            tool_used="SentroniX Scan Environment",
            vulnerability_title=item["title"],
            severity=item["severity"],
            cwe_id=item["cwe"],
            location=item["location"],
            description=item["description"],
            raw_payload=item["snippet"],
        ))

    checks.append({
        "name": "Static Code & Injection Audit (SAST)",
        "status": "WARN" if any(d["severity"] in ("CRITICAL", "HIGH") for d in discovered) else "PASS",
        "details": f"{scanned_files} source files inspected across {project.name}.",
    })
    checks.append({
        "name": "Secrets & Environment File Exposure",
        "status": "WARN" if any(d["cwe"] in ("CWE-798", "CWE-200") for d in discovered) else "PASS",
        "details": "Checked for hardcoded credentials and exposed .env files.",
    })
    checks.append({
        "name": "Runtime Stack Detection",
        "status": "PASS",
        "details": ", ".join(detected_stack) if detected_stack else "Generic Project Workspace",
    })

    project.file_count = max(project.file_count or 0, scanned_files)
    project.last_opened_at = datetime.now(timezone.utc)

    summary = (
        f"Scan Environment completed on `{project.name}` ({', '.join(detected_stack) or 'Workspace'}): "
        f"{scanned_files} files checked, {len(discovered[:30])} findings saved to `{project.workspace_id}`."
    )
    log_entry = ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="scan",
        title="Scan Environment Completed",
        content=summary,
        metadata_json=json.dumps({
            "scan_id": scan_id,
            "scanned_files": scanned_files,
            "findings_count": len(discovered[:30]),
            "stack": detected_stack,
        }),
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)

    return {
        "project": _serialize_project(project, db),
        "stack": detected_stack,
        "checks": checks,
        "scanned_files": scanned_files,
        "findings": discovered[:30],
        "log": _serialize_log(log_entry),
    }


@router.post("/{project_id}/scan-folder")
def scan_project_folder(project_id: int, payload: Optional[ProjectScanRequest] = None, db: Session = Depends(get_db)):
    return run_scan_environment(project_id, payload, db)


@router.get("/{project_id}/scripts")
def list_project_scripts(project_id: int, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    _ensure_prebuilt_scripts(project_id, db)
    scripts = (
        db.query(ProjectScript)
        .filter(ProjectScript.project_id == project_id)
        .order_by(ProjectScript.is_prebuilt.desc(), ProjectScript.id.desc())
        .all()
    )
    return [_serialize_script(s) for s in scripts]


@router.post("/{project_id}/scripts")
def create_project_script(project_id: int, payload: CreateScriptRequest, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Script name is required")

    extracted_pattern = (payload.pattern_regex or "").strip()
    if not extracted_pattern and payload.script_code:
        m = re.search(r'PATTERN\s*=\s*r?[\'"](.+?)[\'"]', payload.script_code)
        if m:
            extracted_pattern = m.group(1)

    if not extracted_pattern and not (payload.script_code and payload.script_code.strip()):
        raise HTTPException(status_code=400, detail="Provide either a Detection Regex or Script Code")

    if extracted_pattern:
        try:
            re.compile(extracted_pattern)
        except re.error as err:
            raise HTTPException(status_code=400, detail=f"Invalid regex pattern: {err}")

    code_body = (payload.script_code or "").strip() or (
        f"# Custom SentroniX Security Validation Script: {payload.name}\n"
        f"import re\nPATTERN = r\"{extracted_pattern}\"\n"
        f"def validate(file_text):\n    return re.findall(PATTERN, file_text)"
    )

    script = ProjectScript(
        project_id=project_id,
        name=payload.name.strip(),
        category=payload.category or "Custom",
        severity=payload.severity or "HIGH",
        cwe_id=payload.cwe_id or "CWE-20",
        pattern_regex=extracted_pattern or r"__NO_PATTERN__",
        description=payload.description or "Custom project validation script",
        script_code=code_body,
        is_prebuilt=False,
    )
    db.add(script)
    db.commit()
    db.refresh(script)
    return _serialize_script(script)


@router.post("/{project_id}/scripts/{script_id}/run")
def run_project_script(
    project_id: int,
    script_id: int,
    payload: Optional[RunScriptRequest] = None,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    script = db.query(ProjectScript).filter(ProjectScript.id == script_id, ProjectScript.project_id == project_id).first()
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")

    compiled = re.compile(script.pattern_regex)
    matches = []

    if os.path.isdir(project.folder_path):
        for root, dirs, files in os.walk(project.folder_path):
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
            for fname in files:
                _, ext = os.path.splitext(fname)
                if ext.lower() not in SCAN_EXTENSIONS and fname != ".env":
                    continue
                full_path = os.path.join(root, fname)
                rel_path = os.path.relpath(full_path, project.folder_path).replace("\\", "/")
                try:
                    if os.path.getsize(full_path) <= 250_000:
                        with open(full_path, "r", encoding="utf-8", errors="ignore") as fh:
                            text = fh.read()
                        m = compiled.search(text)
                        if m:
                            matches.append({
                                "file": rel_path,
                                "snippet": m.group(0)[:180],
                            })
                except Exception:
                    continue
                if len(matches) >= 15:
                    break
            if len(matches) >= 15:
                break

    patch = None
    if matches:
        first_hit = matches[0]
        key_to_use = (payload.api_key if payload else None) or x_gemini_api_key
        patch = ai_engine.generate_patch({
            "title": f"{script.name} ({script.cwe_id})",
            "tool": "SentroniX Validation Script",
            "severity": script.severity,
            "location": first_hit["file"],
            "description": f"{script.description} Matched: {first_hit['snippet']}",
        }, user_api_key=key_to_use)

        db.add(UnifiedFinding(
            scan_id=f"script-{script.id}-{int(datetime.now(timezone.utc).timestamp())}",
            tenant_id=project.workspace_id,
            pillar="Security Validation Lab",
            tool_used=script.name,
            vulnerability_title=f"{script.name} ({script.cwe_id})",
            severity=script.severity,
            cwe_id=script.cwe_id,
            location=first_hit["file"],
            description=script.description,
            raw_payload=first_hit["snippet"],
            ai_explanation=patch.get("explanation") if patch else None,
            ai_remediation_patch=patch.get("diff") if patch else None,
        ))

    status_label = "WEAKNESS_DETECTED" if matches else "PASSED"
    log_content = (
        f"Executed validation script **{script.name}** (`{script.cwe_id}`) on `{project.name}`: "
        f"{len(matches)} match(es) found."
        + (" AI Remediation Patch generated automatically." if patch else " No weaknesses matched.")
    )
    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="remediation" if patch else "scan",
        title=f"Script Result: {script.name}",
        content=log_content,
    ))
    db.commit()

    return {
        "script": _serialize_script(script),
        "status": status_label,
        "matches": matches,
        "patch": patch,
    }


@router.post("/{project_id}/network-audit")
def run_network_audit(
    project_id: int,
    payload: NetworkAuditRequest,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
):
    """
    Defensive Network & URL Security Audit: checks DNS, TLS/SSL certificate,
    OWASP HTTP security headers, CORS policy, and server banner exposure.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="Target URL is required")
    if not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"

    parsed = urlparse(raw_url)
    hostname = parsed.hostname
    if not hostname:
        raise HTTPException(status_code=400, detail="Invalid URL hostname")

    # 1. DNS Resolution
    resolved_ip = None
    try:
        resolved_ip = socket.gethostbyname(hostname)
    except Exception as e:
        resolved_ip = f"Unresolved ({e})"

    # 2. TLS/SSL Inspection (if HTTPS)
    tls_info = {"enabled": parsed.scheme == "https", "status": "PLAINTEXT_HTTP", "details": "Target uses unencrypted HTTP."}
    if parsed.scheme == "https":
        port = parsed.port or 443
        try:
            ctx = ssl.create_default_context()
            with socket.create_connection((hostname, port), timeout=5) as sock:
                with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                    cert = ssock.getpeercert()
                    tls_info = {
                        "enabled": True,
                        "status": "VALID_TLS",
                        "protocol": ssock.version(),
                        "expires": cert.get("notAfter", "Unknown"),
                        "details": f"Encrypted via {ssock.version()} (Expires: {cert.get('notAfter', 'Unknown')})",
                    }
        except Exception as e:
            tls_info = {
                "enabled": True,
                "status": "TLS_WARNING",
                "details": f"TLS handshake issue: {str(e)[:120]}",
            }

    # 3. HTTP Security Headers Audit
    required_headers = [
        ("Strict-Transport-Security", "HSTS enforces HTTPS connections", "MEDIUM", "CWE-319"),
        ("Content-Security-Policy", "CSP mitigates XSS and data injection", "HIGH", "CWE-79"),
        ("X-Frame-Options", "Prevents clickjacking via framing", "MEDIUM", "CWE-1021"),
        ("X-Content-Type-Options", "Prevents MIME-type sniffing", "LOW", "CWE-693"),
        ("Referrer-Policy", "Controls referrer leakage across origins", "LOW", "CWE-200"),
    ]

    header_checks = []
    missing_issues = []
    status_code = None
    server_banner = None
    cors_origin = None

    try:
        resp = requests.get(raw_url, timeout=6, allow_redirects=True)
        status_code = resp.status_code
        server_banner = resp.headers.get("Server") or resp.headers.get("X-Powered-By")
        cors_origin = resp.headers.get("Access-Control-Allow-Origin")

        for h_name, desc, sev, cwe in required_headers:
            val = resp.headers.get(h_name)
            header_checks.append({
                "header": h_name,
                "present": bool(val),
                "value": val or "Missing",
                "description": desc,
            })
            if not val:
                missing_issues.append((h_name, sev, cwe, desc))

        if cors_origin == "*":
            missing_issues.append(("Wildcard CORS (Access-Control-Allow-Origin: *)", "MEDIUM", "CWE-942", "Restrict CORS origins to trusted domains."))
        if server_banner:
            missing_issues.append((f"Server Banner Exposed ({server_banner})", "LOW", "CWE-200", "Strip Server / X-Powered-By headers in production."))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to reach {raw_url}: {str(e)}")

    scan_id = f"net-{project.id}-{int(datetime.now(timezone.utc).timestamp())}"
    for title, sev, cwe, desc in missing_issues[:10]:
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=project.workspace_id,
            pillar="Network & URL Security",
            tool_used="SentroniX Network Auditor",
            vulnerability_title=f"Missing / Weak {title}" if not title.startswith(("Wildcard", "Server")) else title,
            severity=sev,
            cwe_id=cwe,
            location=raw_url,
            description=desc,
        ))

    patch = None
    if missing_issues:
        key_to_use = payload.api_key or x_gemini_api_key
        missing_names = ", ".join(m[0] for m in missing_issues[:5])
        patch = ai_engine.generate_patch({
            "title": f"HTTP Security Headers & Network Hardening ({missing_names})",
            "tool": "SentroniX Network Auditor",
            "severity": "MEDIUM",
            "location": raw_url,
            "description": f"Target {raw_url} is missing or misconfigured on: {missing_names}. Provide middleware/server header hardening.",
        }, user_api_key=key_to_use)

    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="scan",
        title=f"Network Audit: {hostname}",
        content=(
            f"Audited `{raw_url}` (IP: `{resolved_ip}`, HTTP `{status_code}`, TLS: `{tls_info['status']}`). "
            f"Found {len(missing_issues)} header/network hardening item(s)."
        ),
    ))
    db.commit()

    return {
        "mode": mode_clean,
        "url": raw_url,
        "hostname": hostname,
        "resolved_ip": resolved_ip,
        "http_status": status_code,
        "tls": tls_info,
        "cors_origin": cors_origin,
        "server_banner": server_banner,
        "header_checks": header_checks,
        "issues_count": len(missing_issues),
        "patch": patch,
    }


PORT_RISK_DB = {
    21: ("CRITICAL", "Cleartext FTP credentials & anonymous access risk", "Disable FTP; migrate to SFTP (port 22) or FTPS and block port 21."),
    22: ("LOW", "SSH remote administration exposed", "Enforce key-based auth only (PasswordAuthentication no), disable root login, and restrict via firewall."),
    23: ("CRITICAL", "Unencrypted Telnet remote shell exposed", "Disable Telnet immediately and replace with SSH."),
    25: ("MEDIUM", "SMTP mail relay exposed", "Disable open relay, enforce TLS (STARTTLS), SPF, DKIM, and DMARC."),
    53: ("MEDIUM", "DNS service exposed (amplification/zone transfer risk)", "Disable recursive queries for external IPs and restrict AXFR zone transfers."),
    80: ("MEDIUM", "Unencrypted HTTP service exposed", "Redirect all port 80 traffic to HTTPS (443) with HSTS enabled."),
    110: ("HIGH", "Cleartext POP3 email protocol exposed", "Disable POP3 or enforce POP3S (995) with TLS."),
    135: ("HIGH", "Windows MSRPC endpoint mapper exposed", "Block port 135 on external/public firewall interfaces."),
    139: ("HIGH", "NetBIOS Session Service exposed", "Block port 139 externally and disable legacy SMBv1/NetBIOS."),
    445: ("CRITICAL", "SMB file sharing exposed (ransomware/EternalBlue vector)", "Block port 445 at perimeter firewall immediately; allow only over VPN."),
    1433: ("CRITICAL", "Microsoft SQL Server database exposed", "Bind MSSQL to localhost/private VPC and block port 1433 publicly."),
    3306: ("CRITICAL", "MySQL database port exposed to network", "Bind MySQL to 127.0.0.1 / private subnet and block port 3306 publicly."),
    3389: ("HIGH", "Remote Desktop Protocol (RDP) exposed (brute-force target)", "Place RDP behind VPN/Zero-Trust gateway and enable NLA + MFA."),
    5432: ("CRITICAL", "PostgreSQL database port exposed", "Restrict pg_hba.conf and block port 5432 on public interfaces."),
    5900: ("HIGH", "VNC remote desktop exposed", "Disable direct VNC exposure; tunnel over SSH or VPN."),
    6379: ("CRITICAL", "Redis in-memory store exposed (unauthenticated RCE risk)", "Bind Redis to 127.0.0.1, set requirepass ACL, and block port 6379."),
    8000: ("MEDIUM", "Development HTTP application port exposed", "Serve behind a hardened TLS reverse proxy (Nginx/Caddy) in production."),
    8080: ("MEDIUM", "HTTP proxy / alternate web port exposed", "Restrict admin/proxy access and enforce HTTPS."),
    27017: ("CRITICAL", "MongoDB database port exposed", "Enable authentication, bind to private IP, and block port 27017 publicly."),
}


def _analyze_phishing_url(link_url: str, base_host: str, tag: str) -> Dict[str, Any]:
    """Heuristic phishing & suspicious-link classifier for connected URLs."""
    from urllib.parse import urlparse as _urlparse
    p = _urlparse(link_url)
    host = (p.hostname or "").lower()
    full_low = link_url.lower()
    reasons = []
    score = 0

    is_external = bool(host and base_host and host != base_host and not host.endswith(f".{base_host}"))

    if re.match(r"^\d{1,3}(\.\d{1,3}){3}$", host):
        score += 4
        reasons.append("Uses raw IP address instead of domain name")
    if "xn--" in host:
        score += 4
        reasons.append("Contains Punycode (xn--) IDN homograph pattern")
    if "@" in (p.netloc or ""):
        score += 4
        reasons.append("Contains '@' userinfo credential-masking trick")
    suspicious_tlds = (".tk", ".ml", ".ga", ".cf", ".gq", ".xyz", ".top", ".click", ".zip", ".mov", ".work", ".buzz")
    if any(host.endswith(tld) for tld in suspicious_tlds):
        score += 3
        reasons.append("Uses high-abuse TLD commonly seen in phishing campaigns")
    shorteners = ("bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "rb.gy", "cutt.ly")
    if host in shorteners:
        score += 2
        reasons.append("Obfuscated URL shortener hides final destination")
    if is_external and any(kw in full_low for kw in ("login", "signin", "verify-account", "secure-update", "banking", "wallet-connect", "paypal", "microsoft-auth", "google-verify")):
        score += 3
        reasons.append("External URL contains credential/brand-spoofing keywords")
    if host.count(".") >= 4:
        score += 2
        reasons.append("Excessive subdomain nesting (subdomain spoofing pattern)")
    if p.scheme == "http" and (tag == "FORM" or any(kw in full_low for kw in ("login", "auth", "password", "checkout"))):
        score += 2
        reasons.append("Unencrypted HTTP link on login/form endpoint")

    if score >= 4:
        status = "PHISHING_RISK"
        fix = f"Remove or quarantine suspicious {tag} link '{link_url}'; verify domain ownership and replace with an official HTTPS domain."
    elif score >= 2:
        status = "SUSPICIOUS"
        fix = f"Audit external/shortened {tag} link '{link_url}'; replace URL shorteners or HTTP endpoints with direct verified HTTPS links."
    else:
        status = "SAFE"
        fix = ""

    return {
        "is_external": is_external,
        "phishing_status": status,
        "risk_score": score,
        "reasons": reasons,
        "fix": fix,
    }


def _execute_osint_recon(raw_url: str, project: Optional[Project], db: Session, mode: str = "all") -> Dict[str, Any]:
    import time
    import subprocess
    import shutil
    from concurrent.futures import ThreadPoolExecutor
    from urllib.parse import urljoin, unquote

    if not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"

    parsed = urlparse(raw_url)
    hostname = parsed.hostname
    if not hostname:
        raise HTTPException(status_code=400, detail="Invalid URL hostname")

    host_parts = hostname.split(".")
    root_domain = ".".join(host_parts[-2:]) if len(host_parts) >= 2 and not hostname.replace(".", "").isdigit() else hostname
    if len(host_parts) >= 3 and host_parts[-2] in {"ac", "co", "gov", "edu", "org", "net"} and len(host_parts[-1]) == 2:
        root_domain = ".".join(host_parts[-3:])

    dns_start = time.perf_counter()
    try:
        resolved_ip = socket.gethostbyname(hostname)
    except Exception as e:
        resolved_ip = f"Unresolved ({e})"
    dns_ms = round((time.perf_counter() - dns_start) * 1000, 1)

    def fetch_dns_records():
        records = {
            "A": [resolved_ip] if resolved_ip and "Unresolved" not in str(resolved_ip) else [],
            "AAAA": [], "MX": [], "NS": [], "TXT": [], "SOA": [], "CAA": [], "DMARC": [],
        }
        for rtype in ["AAAA", "MX", "NS", "TXT", "SOA", "CAA"]:
            try:
                r = requests.get(f"https://dns.google/resolve?name={root_domain}&type={rtype}", timeout=4)
                if r.ok:
                    ans = r.json().get("Answer", [])
                    records[rtype] = [a.get("data", "").strip('"') for a in ans[:6] if a.get("data")]
            except Exception:
                pass
        try:
            r_dm = requests.get(f"https://dns.google/resolve?name=_dmarc.{root_domain}&type=TXT", timeout=4)
            if r_dm.ok:
                ans = r_dm.json().get("Answer", [])
                records["DMARC"] = [a.get("data", "").strip('"') for a in ans[:3] if a.get("data")]
        except Exception:
            pass
        return records

    def fetch_footprint_intel():
        intel = {
            "ptr_hostname": "Unavailable",
            "asn": "Private / Localhost",
            "isp": "Local Network",
            "country": "-",
            "city": "-",
            "tls_cert": {"enabled": parsed.scheme == "https", "subject": "-", "issuer": "-", "valid_from": "-", "valid_to": "-", "protocol": "-", "cipher": "-", "sans": []},
            "subdomains": [],
            "http_headers": {},
            "security_txt": {"found": False, "preview": ""},
            "probe_statuses": [],
        }
        if resolved_ip and "Unresolved" not in str(resolved_ip):
            try:
                intel["ptr_hostname"] = socket.gethostbyaddr(resolved_ip)[0]
            except Exception:
                intel["ptr_hostname"] = "No PTR record"
            if not resolved_ip.startswith(("127.", "10.", "192.168.", "::1")):
                try:
                    ipr = requests.get(f"https://ipapi.co/{resolved_ip}/json/", timeout=4, headers={"User-Agent": "SentroniX-Footprint/2.1"})
                    if ipr.ok:
                        ipd = ipr.json()
                        intel["asn"] = ipd.get("asn") or "-"
                        intel["isp"] = ipd.get("org") or "-"
                        intel["country"] = ipd.get("country_name") or "-"
                        intel["city"] = ipd.get("city") or "-"
                except Exception:
                    pass

        if parsed.scheme == "https":
            port = parsed.port or 443
            try:
                ctx = ssl.create_default_context()
                with socket.create_connection((hostname, port), timeout=5) as sock:
                    with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                        cert = ssock.getpeercert() or {}
                        subj = dict(x[0] for x in cert.get("subject", []) if x)
                        iss = dict(x[0] for x in cert.get("issuer", []) if x)
                        sans = [v for k, v in cert.get("subjectAltName", []) if k == "DNS"][:12]
                        ciph = ssock.cipher()
                        intel["tls_cert"] = {
                            "enabled": True,
                            "subject": subj.get("commonName", hostname),
                            "issuer": iss.get("organizationName") or iss.get("commonName", "Unknown CA"),
                            "valid_from": cert.get("notBefore", "-"),
                            "valid_to": cert.get("notAfter", "-"),
                            "protocol": ssock.version() or "-",
                            "cipher": ciph[0] if ciph else "-",
                            "sans": sans,
                        }
            except Exception:
                pass

        if root_domain not in {"localhost", "127.0.0.1"} and not root_domain.replace(".", "").isdigit():
            try:
                cr = requests.get(f"https://crt.sh/?q=%25.{root_domain}&output=json", timeout=6)
                if cr.ok:
                    subs = set()
                    for row in cr.json()[:150]:
                        for name_val in str(row.get("name_value", "")).splitlines():
                            nv = name_val.strip().lower().lstrip("*.")
                            if root_domain in nv:
                                subs.add(nv)
                    intel["subdomains"] = sorted(list(subs))[:20]
            except Exception:
                pass

        base_origin = f"{parsed.scheme}://{parsed.netloc}"
        try:
            hr = requests.get(raw_url, timeout=6, allow_redirects=True, headers={"User-Agent": "SentroniX-Footprint/2.1"})
            key_hdrs = [
                "Server", "X-Powered-By", "Strict-Transport-Security", "Content-Security-Policy",
                "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy",
                "Cache-Control", "Set-Cookie",
            ]
            intel["http_headers"] = {k: hr.headers.get(k) for k in key_hdrs if hr.headers.get(k)}
        except Exception:
            pass

        try:
            st = requests.get(f"{base_origin}/.well-known/security.txt", timeout=3)
            if st.ok and ("contact:" in st.text.lower() or "expires:" in st.text.lower()):
                intel["security_txt"] = {"found": True, "preview": st.text[:300]}
        except Exception:
            pass

        probe_paths = ["/.env", "/.git/config", "/phpinfo.php", "/server-status", "/swagger.json", "/openapi.json", "/admin", "/wp-login.php", "/robots.txt", "/sitemap.xml"]
        def check_p(pth):
            try:
                r = requests.head(f"{base_origin}{pth}", timeout=3, allow_redirects=False)
                return {"path": pth, "status": r.status_code}
            except Exception:
                return {"path": pth, "status": 0}
        with ThreadPoolExecutor(max_workers=5) as pp:
            intel["probe_statuses"] = list(pp.map(check_p, probe_paths))

        # Zero-Hour First-Seen Timeline (RDAP age, CT earliest cert, CIRCL Passive DNS, URLhaus)
        try:
            from app.services.zero_hour_phishing import get_or_enrich_domain_footprint, is_public_routable_host
            tenant_val = project.workspace_id if project else "default-tenant"
            if root_domain and is_public_routable_host(hostname):
                fp = get_or_enrich_domain_footprint(root_domain, tenant_val, db)
                intel["first_seen"] = {
                    "registered_on": fp.registered_on,
                    "domain_age_hours": fp.domain_age_hours,
                    "first_cert_on": fp.first_cert_on,
                    "last_passive_dns_on": fp.last_passive_dns_on,
                    "in_urlhaus": fp.in_urlhaus,
                }
        except Exception:
            pass

        return intel

    def fetch_whois():
        info = {"domain": root_domain, "source": "RDAP", "registrar": "Unknown", "created": "Unknown", "expires": "Unknown", "nameservers": [], "status": [], "raw_excerpt": ""}
        if root_domain in {"localhost", "127.0.0.1"} or root_domain.replace(".", "").isdigit():
            info["source"] = "Local / IP Target"
            info["registrar"] = "N/A (Localhost or IP)"
            return info
        try:
            r = requests.get(f"https://rdap.org/domain/{root_domain}", timeout=6)
            if r.ok:
                data = r.json()
                info["status"] = data.get("status", [])[:4]
                info["nameservers"] = [ns.get("ldhName") for ns in data.get("nameservers", [])[:5] if ns.get("ldhName")]
                for ev in data.get("events", []):
                    act = ev.get("eventAction", "").lower()
                    if act == "registration":
                        info["created"] = ev.get("eventDate", "")[:10]
                    elif act == "expiration":
                        info["expires"] = ev.get("eventDate", "")[:10]
                for ent in data.get("entities", []):
                    if "registrar" in (ent.get("roles") or []):
                        vcard = ent.get("vcardArray", [None, []])[1]
                        for item in vcard:
                            if item[0] == "fn" and len(item) >= 4:
                                info["registrar"] = item[3]
                                break
                return info
        except Exception:
            pass
        try:
            with socket.create_connection(("whois.iana.org", 43), timeout=5) as s:
                s.sendall((root_domain + "\r\n").encode())
                raw = s.recv(4096).decode(errors="ignore")
            info["source"] = "WHOIS Port 43 (IANA)"
            info["raw_excerpt"] = raw[:600]
            for line in raw.splitlines():
                if line.lower().startswith("refer:"):
                    ref_srv = line.split(":", 1)[1].strip()
                    with socket.create_connection((ref_srv, 43), timeout=5) as s2:
                        s2.sendall((root_domain + "\r\n").encode())
                        raw2 = s2.recv(4096).decode(errors="ignore")
                    info["source"] = f"WHOIS ({ref_srv})"
                    info["raw_excerpt"] = raw2[:600]
                    for l2 in raw2.splitlines():
                        ll = l2.lower()
                        if "registrar:" in ll and info["registrar"] == "Unknown":
                            info["registrar"] = l2.split(":", 1)[1].strip()
                        elif ("creation date:" in ll or "created:" in ll) and info["created"] == "Unknown":
                            info["created"] = l2.split(":", 1)[1].strip()[:10]
                        elif ("expiry date:" in ll or "expires:" in ll or "registry expiry" in ll) and info["expires"] == "Unknown":
                            info["expires"] = l2.split(":", 1)[1].strip()[:10]
                    break
        except Exception as e:
            info["raw_excerpt"] = f"WHOIS lookup unavailable: {e}"
        return info

    def run_nmap_scan():
        nmap_bin = shutil.which("nmap") or (
            r"C:\Program Files (x86)\Nmap\nmap.exe" if os.path.exists(r"C:\Program Files (x86)\Nmap\nmap.exe") else None
        )
        ports_out = []
        engine_used = "Python TCP Port Scanner"
        raw_output = ""
        if nmap_bin:
            try:
                proc = subprocess.run(
                    [nmap_bin, "-sT", "-T4", "--top-ports", "100", "-Pn", "--host-timeout", "20s", hostname],
                    capture_output=True,
                    text=True,
                    timeout=25,
                )
                raw_output = (proc.stdout or "") + (proc.stderr or "")
                engine_used = "Nmap CLI (" + os.path.basename(nmap_bin) + ")"
                for line in raw_output.splitlines():
                    m = re.match(r"^(\d+)/(tcp|udp)\s+(open|filtered|closed)\s+(\S+)\s*(.*)$", line.strip())
                    if m:
                        p_num = int(m.group(1))
                        state = m.group(3).upper()
                        risk_entry = PORT_RISK_DB.get(p_num)
                        is_vuln = state == "OPEN" and risk_entry is not None and risk_entry[0] in ("CRITICAL", "HIGH", "MEDIUM", "LOW")
                        ports_out.append({
                            "port": p_num,
                            "protocol": m.group(2).upper(),
                            "state": state,
                            "service": m.group(4),
                            "version": m.group(5).strip() or "-",
                            "vulnerable": is_vuln,
                            "severity": risk_entry[0] if (state == "OPEN" and risk_entry) else ("INFO" if state == "OPEN" else "NONE"),
                            "risk_reason": risk_entry[1] if (state == "OPEN" and risk_entry) else ("Open port detected" if state == "OPEN" else f"Port is {state.lower()}"),
                            "remediation": risk_entry[2] if (state == "OPEN" and risk_entry) else "No action needed unless service should be reachable.",
                        })
            except Exception as e:
                raw_output = f"Nmap fallback triggered: {e}"

        if not ports_out:
            common = [
                (20, "ftp-data"), (21, "ftp"), (22, "ssh"), (23, "telnet"), (25, "smtp"),
                (53, "domain"), (80, "http"), (110, "pop3"), (111, "rpcbind"), (135, "msrpc"),
                (139, "netbios-ssn"), (143, "imap"), (443, "https"), (445, "microsoft-ds"),
                (465, "smtps"), (587, "submission"), (993, "imaps"), (995, "pop3s"),
                (1433, "mssql"), (1521, "oracle"), (2082, "cpanel"), (2083, "cpanel-ssl"),
                (3306, "mysql"), (3389, "ms-wbt-server"), (5432, "postgresql"), (5900, "vnc"),
                (6379, "redis"), (8000, "http-alt"), (8080, "http-proxy"), (8443, "https-alt"),
                (27017, "mongodb"),
            ]

            def check_tcp_port(item):
                p_num, svc = item
                risk_entry = PORT_RISK_DB.get(p_num)
                try:
                    with socket.create_connection((hostname, p_num), timeout=0.8):
                        return {
                            "port": p_num,
                            "protocol": "TCP",
                            "state": "OPEN",
                            "service": svc,
                            "version": "Detected via TCP Connect",
                            "vulnerable": risk_entry is not None,
                            "severity": risk_entry[0] if risk_entry else "INFO",
                            "risk_reason": risk_entry[1] if risk_entry else "Open port detected",
                            "remediation": risk_entry[2] if risk_entry else "Restrict unused ports via firewall rules.",
                        }
                except socket.timeout:
                    return {
                        "port": p_num,
                        "protocol": "TCP",
                        "state": "FILTERED",
                        "service": svc,
                        "version": "-",
                        "vulnerable": False,
                        "severity": "NONE",
                        "risk_reason": "Port filtered / firewall dropped probe",
                        "remediation": "-",
                    }
                except Exception:
                    return {
                        "port": p_num,
                        "protocol": "TCP",
                        "state": "CLOSED",
                        "service": svc,
                        "version": "-",
                        "vulnerable": False,
                        "severity": "NONE",
                        "risk_reason": "Port closed",
                        "remediation": "-",
                    }

            with ThreadPoolExecutor(max_workers=16) as port_pool:
                ports_out = list(port_pool.map(check_tcp_port, common))

        state_rank = {"OPEN": 0, "FILTERED": 1, "CLOSED": 2}
        ports_out.sort(key=lambda x: (state_rank.get(x["state"], 3), x["port"]))
        vuln_ports = [p for p in ports_out if p.get("vulnerable")]
        return {"engine": engine_used, "ports": ports_out, "vulnerable_ports": vuln_ports, "raw_excerpt": raw_output[:1000]}

    def run_osint_footprinting():
        technologies = []
        robots_txt = {"found": False, "disallow_count": 0, "preview": ""}
        sitemap_xml = {"found": False, "urls": []}
        emails_found = []
        site_search_urls = []
        vulnerable_data = []
        wire_frames = []

        wire_frames.append({
            "no": 1,
            "time_ms": dns_ms,
            "protocol": "DNS",
            "source": "SentroniX Scanner",
            "destination": hostname,
            "info": f"Standard query A {hostname} -> {resolved_ip}",
            "status": "OK" if resolved_ip and "Unresolved" not in str(resolved_ip) else "WARN",
        })

        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        tcp_start = time.perf_counter()
        try:
            with socket.create_connection((hostname, port), timeout=5) as sock:
                tcp_ms = round((time.perf_counter() - tcp_start) * 1000, 1)
                wire_frames.append({
                    "no": 2,
                    "time_ms": tcp_ms,
                    "protocol": "TCP",
                    "source": "SentroniX Scanner",
                    "destination": f"{resolved_ip}:{port}",
                    "info": f"SYN -> SYN/ACK -> ACK (RTT {tcp_ms} ms)",
                    "status": "OK",
                })
                if parsed.scheme == "https":
                    tls_start = time.perf_counter()
                    ctx = ssl.create_default_context()
                    with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                        tls_ms = round((time.perf_counter() - tls_start) * 1000, 1)
                        cipher = ssock.cipher()
                        wire_frames.append({
                            "no": 3,
                            "time_ms": tls_ms,
                            "protocol": ssock.version() or "TLS",
                            "source": "SentroniX Scanner",
                            "destination": f"{resolved_ip}:{port}",
                            "info": f"Server Hello • Cipher: {cipher[0] if cipher else 'Negotiated'}",
                            "status": "OK",
                        })
        except Exception as e:
            wire_frames.append({
                "no": 2,
                "time_ms": 0,
                "protocol": "TCP",
                "source": "SentroniX Scanner",
                "destination": f"{hostname}:{port}",
                "info": f"Handshake error: {str(e)[:80]}",
                "status": "WARN",
            })

        http_start = time.perf_counter()
        try:
            resp = requests.get(raw_url, timeout=8, allow_redirects=True, headers={"User-Agent": "SentroniX-OSINT/2.1"})
            http_ms = round((time.perf_counter() - http_start) * 1000, 1)
            wire_frames.append({
                "no": len(wire_frames) + 1,
                "time_ms": http_ms,
                "protocol": "HTTP/HTTPS",
                "source": f"{resolved_ip}:{port}",
                "destination": "SentroniX Scanner",
                "info": f"GET {parsed.path or '/'} -> {resp.status_code} ({len(resp.content)} bytes)",
                "status": "OK" if resp.status_code < 400 else "WARN",
            })
            html_body = resp.text or ""
            hdr_blob = " ".join(f"{k}:{v}" for k, v in resp.headers.items()).lower()
            body_low = html_body.lower()
            tech_sigs = [
                ("Nginx", "nginx" in hdr_blob),
                ("Apache", "apache" in hdr_blob),
                ("Cloudflare", "cloudflare" in hdr_blob),
                ("PHP", "php" in hdr_blob or ".php" in body_low),
                ("WordPress", "wp-content" in body_low or "wordpress" in body_low),
                ("React / Vite", "react" in body_low or "/assets/index-" in body_low or "data-reactroot" in body_low),
                ("Next.js", "__next" in body_low),
                ("Bootstrap", "bootstrap" in body_low),
                ("jQuery", "jquery" in body_low),
                ("FastAPI / Uvicorn", "uvicorn" in hdr_blob),
            ]
            technologies = [name for name, matched in tech_sigs if matched]

            srv_hdr = resp.headers.get("Server") or resp.headers.get("X-Powered-By")
            if srv_hdr:
                vulnerable_data.append({
                    "type": "Server Version Banner",
                    "severity": "LOW",
                    "target": raw_url,
                    "detail": f"Exposed header: {srv_hdr}",
                    "fix": "Strip Server and X-Powered-By headers in Nginx (server_tokens off;) or app middleware.",
                })

            found_em = sorted(list(set(re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", html_body))))[:8]
            emails_found = found_em
            if found_em:
                vulnerable_data.append({
                    "type": "Exposed Email Addresses (OSINT Harvest)",
                    "severity": "LOW",
                    "target": raw_url,
                    "detail": f"Found {len(found_em)} public email(s): {', '.join(found_em[:4])}",
                    "fix": "Replace raw mailto/plaintext emails with contact forms or obfuscated addresses to prevent phishing/spam harvesting.",
                })
        except Exception as e:
            wire_frames.append({
                "no": len(wire_frames) + 1,
                "time_ms": 0,
                "protocol": "HTTP",
                "source": "SentroniX Scanner",
                "destination": hostname,
                "info": f"HTTP probe failed: {str(e)[:80]}",
                "status": "WARN",
            })

        base_origin = f"{parsed.scheme}://{parsed.netloc}"
        try:
            rr = requests.get(f"{base_origin}/robots.txt", timeout=4)
            if rr.ok and "user-agent" in rr.text.lower():
                robots_txt["found"] = True
                robots_txt["disallow_count"] = sum(1 for ln in rr.text.splitlines() if ln.lower().startswith("disallow:"))
                robots_txt["preview"] = rr.text[:400]
                for ln in rr.text.splitlines():
                    if ln.lower().startswith("disallow:"):
                        p_dis = ln.split(":", 1)[1].strip()
                        if any(k in p_dis.lower() for k in ("admin", "backup", "config", "secret", "private", "db", "env")):
                            vulnerable_data.append({
                                "type": "Sensitive Path Listed in robots.txt",
                                "severity": "MEDIUM",
                                "target": f"{base_origin}{p_dis}",
                                "detail": f"robots.txt advertises sensitive path '{p_dis}' to OSINT crawlers.",
                                "fix": "Protect sensitive routes with authentication/IP allowlists instead of relying on robots.txt Disallow.",
                            })
                            break
        except Exception:
            pass

        try:
            sr = requests.get(f"{base_origin}/sitemap.xml", timeout=4)
            if sr.ok and "<loc>" in sr.text.lower():
                sitemap_xml["found"] = True
                locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", sr.text, re.IGNORECASE)
                sitemap_xml["urls"] = locs[:10]
        except Exception:
            pass

        # Safe Footprinting Probe for Exposed Sensitive Files/Endpoints
        sensitive_probes = [
            ("/.env", "CRITICAL", "Environment Secrets File (.env)", ["DB_PASSWORD", "SECRET_KEY", "API_KEY", "JWT_SECRET", "APP_KEY"]),
            ("/.git/config", "HIGH", "Exposed Git Repository (.git/config)", ["[core]", "repositoryformatversion"]),
            ("/phpinfo.php", "HIGH", "Exposed phpinfo() Diagnostics", ["php version", "configuration"]),
            ("/server-status", "MEDIUM", "Exposed Apache Server Status", ["apache server status", "total accesses"]),
            ("/swagger.json", "LOW", "Exposed OpenAPI/Swagger Schema", ["\"swagger\"", "\"openapi\""]),
            ("/openapi.json", "LOW", "Exposed OpenAPI Schema", ["\"openapi\"", "\"paths\""]),
        ]

        def check_probe(item):
            path_p, sev_p, title_p, sigs = item
            probe_url = f"{base_origin}{path_p}"
            try:
                rp = requests.get(probe_url, timeout=3, allow_redirects=False, headers={"User-Agent": "SentroniX-Footprint/2.1"})
                if rp.status_code == 200:
                    body_p = (rp.text or "").lower()
                    if any(sg.lower() in body_p for sg in sigs):
                        return {
                            "type": title_p,
                            "severity": sev_p,
                            "target": probe_url,
                            "detail": f"HTTP 200 returned sensitive signature on {path_p}",
                            "fix": f"Block public access to {path_p} in Nginx/Apache config and remove/rotate exposed secrets.",
                        }
            except Exception:
                pass
            return None

        with ThreadPoolExecutor(max_workers=4) as ppool:
            for hit in ppool.map(check_probe, sensitive_probes):
                if hit:
                    vulnerable_data.append(hit)

        # site: Search OSINT Query (DuckDuckGo HTML + sitemap fallback)
        if root_domain not in {"localhost", "127.0.0.1"} and not root_domain.replace(".", "").isdigit():
            try:
                ddg = requests.get(
                    f"https://html.duckduckgo.com/html/?q=site:{root_domain}",
                    timeout=6,
                    headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) SentroniX-OSINT/2.1"},
                )
                if ddg.ok:
                    for m in re.finditer(r'class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)</a>', ddg.text, re.IGNORECASE | re.DOTALL):
                        href = m.group(1)
                        if "uddg=" in href:
                            href = unquote(href.split("uddg=", 1)[1].split("&", 1)[0])
                        title_txt = re.sub(r"<[^>]+>", "", m.group(2)).strip()
                        if root_domain in href and href.startswith(("http://", "https://")):
                            site_search_urls.append({"title": title_txt or href, "url": href, "source": f"site:{root_domain}"})
                        if len(site_search_urls) >= 10:
                            break
            except Exception:
                pass

        for u in sitemap_xml.get("urls", []):
            if all(s["url"] != u for s in site_search_urls):
                site_search_urls.append({"title": u.replace(base_origin, "") or "/", "url": u, "source": "sitemap.xml"})
            if len(site_search_urls) >= 12:
                break

        for s_item in site_search_urls:
            low_u = s_item["url"].lower()
            if any(k in low_u for k in ("admin", "login", "backup", ".sql", ".env", "phpinfo", "config", "upload")):
                vulnerable_data.append({
                    "type": "Sensitive Indexed URL (site: OSINT)",
                    "severity": "MEDIUM",
                    "target": s_item["url"],
                    "detail": f"Search/sitemap indexing exposed sensitive path: {s_item['url']}",
                    "fix": "Add X-Robots-Tag: noindex on admin/internal routes and enforce strict authentication.",
                })

        tshark_bin = shutil.which("tshark") or (
            r"C:\Program Files\Wireshark\tshark.exe" if os.path.exists(r"C:\Program Files\Wireshark\tshark.exe") else None
        )

        return {
            "technologies": technologies,
            "robots_txt": robots_txt,
            "sitemap_xml": sitemap_xml,
            "emails_found": emails_found,
            "site_search_urls": site_search_urls,
            "vulnerable_data": vulnerable_data,
            "wireshark": {
                "engine": "Wireshark tshark CLI" if tshark_bin else "SentroniX Live Wire & Handshake Inspector",
                "tshark_installed": bool(tshark_bin),
                "frames": wire_frames,
            },
        }

    mode_clean = (mode or "all").strip().lower()
    run_nmap_flag = mode_clean in ("all", "nmap")
    run_osint_flag = mode_clean in ("all", "osint")
    run_footprint_flag = mode_clean in ("all", "footprinting", "footprint")

    with ThreadPoolExecutor(max_workers=5) as executor:
        fut_dns = executor.submit(fetch_dns_records) if (run_osint_flag or run_footprint_flag) else None
        fut_whois = executor.submit(fetch_whois) if run_osint_flag else None
        fut_nmap = executor.submit(run_nmap_scan) if run_nmap_flag else None
        fut_osint = executor.submit(run_osint_footprinting) if (run_osint_flag or run_footprint_flag) else None
        fut_fp = executor.submit(fetch_footprint_intel) if run_footprint_flag else None

        dns_records = fut_dns.result() if fut_dns else {"A": [], "AAAA": [], "MX": [], "NS": [], "TXT": [], "SOA": [], "CAA": [], "DMARC": []}
        whois_info = fut_whois.result() if fut_whois else {"domain": root_domain, "source": "Skipped", "registrar": "-", "created": "-", "expires": "-", "nameservers": [], "status": []}
        nmap_info = fut_nmap.result() if fut_nmap else {"engine": "Not Run", "ports": [], "vulnerable_ports": [], "raw_excerpt": ""}
        osint_info = fut_osint.result() if fut_osint else {
            "technologies": [], "robots_txt": {"found": False, "disallow_count": 0, "preview": ""},
            "sitemap_xml": {"found": False, "urls": []}, "emails_found": [],
            "site_search_urls": [], "vulnerable_data": [], "wireshark": {"engine": "Not Run", "tshark_installed": False, "frames": []},
        }
        footprint_intel = fut_fp.result() if fut_fp else None

    # Check DNS SPF/DMARC gaps as OSINT vulnerable data
    if run_osint_flag and root_domain not in {"localhost", "127.0.0.1"} and not root_domain.replace(".", "").isdigit():
        txt_joined = " ".join(dns_records.get("TXT", [])).lower()
        if "v=spf1" not in txt_joined:
            osint_info["vulnerable_data"].append({
                "type": "Missing SPF DNS Record",
                "severity": "MEDIUM",
                "target": root_domain,
                "detail": f"No SPF (v=spf1) record found in TXT records for {root_domain}, increasing email spoofing/phishing risk.",
                "fix": f"Add DNS TXT record: v=spf1 include:<your-mail-provider> -all",
            })
        if not dns_records.get("DMARC"):
            osint_info["vulnerable_data"].append({
                "type": "Missing DMARC Policy (_dmarc)",
                "severity": "MEDIUM",
                "target": f"_dmarc.{root_domain}",
                "detail": f"No DMARC policy found at _dmarc.{root_domain}, allowing domain spoofing.",
                "fix": f"Add TXT record at _dmarc.{root_domain}: v=DMARC1; p=quarantine; rua=mailto:security@{root_domain}",
            })

    # Persist Nmap Vulnerable Ports & OSINT Vulnerable Data to UnifiedFinding
    tenant_id = project.workspace_id if project else "default-tenant"
    scan_id = f"recon-{project.id if project else 'scan'}-{int(datetime.now(timezone.utc).timestamp())}"

    for p in nmap_info["vulnerable_ports"][:10]:
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=tenant_id,
            pillar="Network & Nmap Recon",
            tool_used=nmap_info["engine"],
            vulnerability_title=f"Vulnerable / Exposed Port {p['port']}/{p['protocol']} ({p['service']})",
            severity=p["severity"],
            cwe_id="CWE-284",
            location=f"{hostname}:{p['port']}",
            description=f"{p['risk_reason']} (Service: {p['service']}, Version: {p['version']})",
            ai_remediation_patch=p["remediation"],
        ))

    for vd in osint_info["vulnerable_data"][:10]:
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=tenant_id,
            pillar="OSINT & Footprinting",
            tool_used="SentroniX OSINT & Footprinter",
            vulnerability_title=vd["type"],
            severity=vd["severity"],
            cwe_id="CWE-200",
            location=vd["target"],
            description=vd["detail"],
            ai_remediation_patch=vd["fix"],
        ))

    if project:
        db.add(ProjectChatLog(
            project_id=project.id,
            role="system",
            event_type="scan",
            title=f"Nmap, OSINT & Footprinting: {hostname}",
            content=(
                f"Completed Nmap + OSINT + Footprinting on `{raw_url}` (`{resolved_ip}`): "
                f"{len(nmap_info['ports'])} port(s) scanned ({len(nmap_info['vulnerable_ports'])} vulnerable), "
                f"{len(osint_info['site_search_urls'])} site: URLs indexed, "
                f"{len(osint_info['vulnerable_data'])} OSINT vulnerable data item(s) found."
            ),
        ))
    db.commit()

    return {
        "mode": mode_clean,
        "url": raw_url,
        "hostname": hostname,
        "resolved_ip": resolved_ip,
        "dns_records": dns_records,
        "whois": whois_info,
        "nmap": nmap_info,
        "wireshark": osint_info["wireshark"],
        "footprint": footprint_intel,
        "osint": {
            "technologies": osint_info["technologies"],
            "robots_txt": osint_info["robots_txt"],
            "sitemap_xml": osint_info["sitemap_xml"],
            "emails_found": osint_info["emails_found"],
            "site_search_urls": osint_info["site_search_urls"],
            "vulnerable_data": osint_info["vulnerable_data"],
        },
    }


@router.post("/recon-scan")
def run_standalone_recon(
    payload: NetworkAuditRequest,
    x_tenant_id: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Runs Nmap, OSINT (WHOIS + site: search), Footprinting, and Wireshark scan from Scans & Workers."""
    raw_url = (payload.url or "").strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="Target URL or hostname is required")
    proj = None
    if x_tenant_id:
        proj = db.query(Project).filter(Project.workspace_id == x_tenant_id).first()
    return _execute_osint_recon(raw_url, proj, db, mode=payload.mode or "all")


@router.post("/{project_id}/osint-recon")
def run_osint_recon(
    project_id: int,
    payload: NetworkAuditRequest,
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    raw_url = (payload.url or "").strip() or (project.folder_path if project.folder_path.startswith(("http://", "https://")) else "")
    if not raw_url:
        raise HTTPException(status_code=400, detail="Target URL is required")
    return _execute_osint_recon(raw_url, project, db)


@router.post("/{project_id}/links-phishing-audit")
def run_links_phishing_audit(
    project_id: int,
    payload: NetworkAuditRequest,
    db: Session = Depends(get_db),
):
    """
    Crawls a project's live URL, tracks ALL connected URLs (internal & external),
    detects Broken Links with Fix Guides, and identifies Phishing / Suspicious links.
    """
    from concurrent.futures import ThreadPoolExecutor
    from urllib.parse import urljoin

    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    raw_url = (payload.url or "").strip() or (project.folder_path if project.folder_path.startswith(("http://", "https://")) else "")
    if not raw_url:
        raise HTTPException(status_code=400, detail="Target URL is required")
    if not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"

    parsed = urlparse(raw_url)
    base_host = (parsed.hostname or "").lower()
    if not base_host:
        raise HTTPException(status_code=400, detail="Invalid URL hostname")

    try:
        resp = requests.get(raw_url, timeout=8, allow_redirects=True, headers={"User-Agent": "SentroniX-LinkPhishingAudit/2.1"})
        html_body = resp.text or ""
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to reach {raw_url}: {str(e)}")

    candidates = []
    for tag, attr in [("a", "href"), ("img", "src"), ("script", "src"), ("link", "href"), ("form", "action"), ("iframe", "src")]:
        for m in re.finditer(rf"<{tag}[^>]+{attr}=[\"']([^\"'#]+)[\"']", html_body, re.IGNORECASE):
            u = m.group(1).strip()
            if u.startswith(("mailto:", "tel:", "javascript:", "data:")):
                continue
            abs_u = urljoin(resp.url, u)
            if abs_u.startswith(("http://", "https://")):
                candidates.append((tag.upper(), abs_u))

    seen = set()
    unique_candidates = []
    for tag, u in candidates:
        if u not in seen:
            seen.add(u)
            unique_candidates.append((tag, u))
        if len(unique_candidates) >= 35:
            break

    def inspect_url(item):
        tag, link_url = item
        is_mixed = parsed.scheme == "https" and link_url.startswith("http://")
        phish = _analyze_phishing_url(link_url, base_host, tag)
        status_code = 0
        final_url = link_url
        ok = False
        broken_fix = ""
        try:
            r_h = requests.head(link_url, timeout=4, allow_redirects=True, headers={"User-Agent": "SentroniX-LinkAudit/2.1"})
            status_code = r_h.status_code
            final_url = r_h.url or link_url
            if status_code in (403, 405):
                r_g = requests.get(link_url, timeout=4, allow_redirects=True, stream=True, headers={"User-Agent": "SentroniX-LinkAudit/2.1"})
                status_code = r_g.status_code
                final_url = r_g.url or link_url
                r_g.close()
            ok = status_code < 400 and not is_mixed
            if is_mixed:
                broken_fix = f"Mixed Content: Change 'http://' to 'https://' for {link_url}."
            elif status_code == 404:
                broken_fix = f"404 Not Found: Update <{tag.lower()}> href/src '{link_url}' to the valid route or add a 301 redirect."
            elif status_code >= 500:
                broken_fix = f"Server Error ({status_code}): Inspect upstream endpoint or replace broken external resource."
            elif status_code >= 400:
                broken_fix = f"HTTP {status_code}: Verify target permissions or remove dead link."
        except Exception as ex:
            broken_fix = f"Unreachable ({str(ex)[:60]}): Remove dead link or host resource locally."

        return {
            "tag": tag,
            "url": link_url,
            "final_url": final_url,
            "status": status_code,
            "ok": ok,
            "mixed_content": is_mixed,
            "broken_fix": broken_fix,
            "is_external": phish["is_external"],
            "phishing_status": phish["phishing_status"],
            "phishing_reasons": phish["reasons"],
            "phishing_fix": phish["fix"],
        }

    with ThreadPoolExecutor(max_workers=8) as pool:
        connected_urls = list(pool.map(inspect_url, unique_candidates))

    broken_links = [u for u in connected_urls if not u["ok"]]
    phishing_links = [u for u in connected_urls if u["phishing_status"] in ("PHISHING_RISK", "SUSPICIOUS")]

    scan_id = f"links-{project.id}-{int(datetime.now(timezone.utc).timestamp())}"
    for bl in broken_links[:10]:
        sev = "MEDIUM" if bl["tag"] in ("SCRIPT", "LINK", "IFRAME") or bl["mixed_content"] or bl["status"] >= 500 else "LOW"
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=project.workspace_id,
            pillar="Broken Link Audit",
            tool_used="SentroniX Broken Link Auditor",
            vulnerability_title=f"Broken {bl['tag']} Link (HTTP {bl['status'] or 'ERR'}): {bl['url'][:80]}",
            severity=sev,
            cwe_id="CWE-311" if bl["mixed_content"] else "CWE-404",
            location=bl["url"],
            description=f"Broken or unreachable {bl['tag']} link detected on {raw_url}.",
            ai_remediation_patch=bl["broken_fix"],
        ))

    for pl in phishing_links[:10]:
        sev = "HIGH" if pl["phishing_status"] == "PHISHING_RISK" else "MEDIUM"
        db.add(UnifiedFinding(
            scan_id=scan_id,
            tenant_id=project.workspace_id,
            pillar="Phishing & Connected URL Audit",
            tool_used="SentroniX Phishing Link Detector",
            vulnerability_title=f"{pl['phishing_status'].replace('_', ' ').title()}: {pl['url'][:80]}",
            severity=sev,
            cwe_id="CWE-601",
            location=pl["url"],
            description="; ".join(pl["phishing_reasons"]) or "Suspicious external/obfuscated URL pattern detected.",
            ai_remediation_patch=pl["phishing_fix"],
        ))

    db.add(ProjectChatLog(
        project_id=project.id,
        role="system",
        event_type="scan",
        title=f"Connected URLs, Broken Links & Phishing Audit: {base_host}",
        content=(
            f"Tracked {len(connected_urls)} connected URL(s) on `{raw_url}`: "
            f"{len(broken_links)} broken link(s), {len(phishing_links)} phishing/suspicious link(s) flagged."
        ),
    ))
    db.commit()

    return {
        "mode": mode_clean,
        "url": raw_url,
        "hostname": base_host,
        "total_connected": len(connected_urls),
        "internal_count": sum(1 for u in connected_urls if not u["is_external"]),
        "external_count": sum(1 for u in connected_urls if u["is_external"]),
        "broken_count": len(broken_links),
        "phishing_count": len(phishing_links),
        "broken_links": broken_links,
        "phishing_links": phishing_links,
        "connected_urls": connected_urls,
    }


@router.post("/{project_id}/chat")
def project_ai_chat(
    project_id: int,
    payload: ProjectChatRequest,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    user_msg = payload.message.strip()
    if not user_msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    user_log = ProjectChatLog(
        project_id=project.id,
        role="user",
        event_type="chat",
        title="Operator Prompt",
        content=user_msg,
    )
    db.add(user_log)
    db.commit()
    db.refresh(user_log)

    findings = (
        db.query(UnifiedFinding)
        .filter(UnifiedFinding.tenant_id == project.workspace_id)
        .order_by(UnifiedFinding.id.desc())
        .limit(10)
        .all()
    )
    findings_context = "\n".join(
        f"- [{f.severity}] {f.vulnerability_title} in {f.location} ({f.cwe_id or 'N/A'})"
        for f in findings
    ) or "No findings recorded yet for this project."

    api_key = payload.api_key or x_gemini_api_key or settings.GEMINI_API_KEY
    reply_text = None

    if api_key:
        try:
            import google.generativeai as genai
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel("gemini-2.5-flash")
            prompt = (
                f"You are SentroniX Security Copilot analyzing project '{project.name}' "
                f"(folder: {project.folder_path}, files: {project.file_count}).\n"
                f"Current findings in this project:\n{findings_context}\n\n"
                f"User question: {user_msg}\n"
                f"Respond concisely with actionable security guidance."
            )
            resp = model.generate_content(prompt)
            if resp and resp.text:
                reply_text = resp.text.strip()
        except Exception:
            reply_text = None

    if not reply_text:
        if findings:
            top = findings[0]
            reply_text = (
                f"Project `{project.name}` currently has {len(findings)} finding(s) in its isolated workspace.\n\n"
                f"Top priority: **[{top.severity}] {top.vulnerability_title}** at `{top.location}`.\n"
                f"Recommended action: {top.description}\n\n"
                f"(Add a Gemini API key in Settings for live LLM deep-dive responses.)"
            )
        else:
            reply_text = (
                f"Workspace `{project.name}` (`{project.folder_path}`) is active with {project.file_count} indexed files "
                f"and 0 recorded vulnerabilities so far. Click **Scan Environment** to run security checks on this directory."
            )

    assistant_log = ProjectChatLog(
        project_id=project.id,
        role="assistant",
        event_type="chat",
        title="SentroniX AI Response",
        content=reply_text,
    )
    db.add(assistant_log)
    project.last_opened_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(assistant_log)

    return {
        "user_log": _serialize_log(user_log),
        "assistant_log": _serialize_log(assistant_log),
    }
