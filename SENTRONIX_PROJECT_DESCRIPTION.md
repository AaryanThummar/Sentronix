# SentroniX — Purple Team AI Security Platform

## 1. Project Overview

**SentroniX** is a full-stack, self-hosted **Purple Team AI Security & Compliance Platform** built for **Coders**, **QA/Security Testers**, and **Code Reviewers / Auditors**. It unifies Static Application Security Testing (SAST), Dynamic Application Security Testing (DAST), Software Composition Analysis (SCA), Nmap network & vulnerable port scanning, OSINT & high-level footprinting, broken-link & phishing URL detection, steganography & malware forensics, AI-assisted code remediation, and executive Excel/PDF compliance reporting into a single tenant-isolated workspace.

### Who Uses SentroniX?
- **Coders & Engineers:** Open local repositories, Git URLs, or uploaded files in isolated workspaces; inspect highlighted files needing patches in the file tree; run Semgrep SAST, Trivy SCA, and custom validation scripts; and apply AI-generated code diffs directly to source files.
- **QA & Security Testers:** Scan live staging/production URLs with OWASP ZAP & Nuclei DAST; run **Nmap** to flag vulnerable open ports; run **OSINT** (`WHOIS`, `site:` search, DNS/SPF/DMARC leak checks); perform **High-Level Footprinting** (ASN, PTR, TLS SANs, `crt.sh` subdomains, DNS zone, HTTP headers, path probes, and Wireshark/tshark handshake frames); and crawl connected URLs for **Broken Links & Phishing Risks**.
- **Reviewers & Security Auditors:** Inspect per-project and per-live-link report history, severity distribution donut/bar charts (`CRITICAL -> HIGH -> MEDIUM -> LOW`), print-ready Executive PDFs with MITRE ATT&CK & OWASP Top 10 matrices, and export **4-sheet styled Excel (`.xlsx`)** workbooks containing detailed issue impact and exact code/config changes.

---

## 2. Technology Stack

| Layer | Technologies Used |
|---|---|
| **Backend API** | Python 3.13, FastAPI (`0.110.0`), Uvicorn (`0.27.1`), SQLAlchemy (`2.x`), Pydantic Settings |
| **Database & Queue** | SQLite (`sentronix.db`, zero-Docker local mode) / PostgreSQL + Celery (`5.3.6`) & Redis (`5.0.2`) |
| **Excel & Reporting** | `openpyxl` (`3.1.5`) for multi-sheet styled `.xlsx` workbooks; browser print-to-PDF & JSON export |
| **AI Remediation** | Google Gemini (`google-generativeai`) with BYOK (`X-Gemini-API-Key`) and offline deterministic fallback patches |
| **Frontend SPA** | React (`19.2.8`), Vite (`8.2.0`), React Router (`7.18.2`), Tailwind CSS v4 (`@tailwindcss/postcss`), `motion` (`14.14.0`), `lucide-react` |
| **Typography & Design** | `Space Grotesk`, `DM Sans`, `JetBrains Mono`; Light, Dark, and Custom themes via CSS variables (`--sx-*`) |
| **Security & Recon Tools** | `nmap.exe` (CLI with concurrent Python TCP fallback), RDAP/WHOIS port 43, DNS-over-HTTPS (`dns.google`), `crt.sh` CT logs, `tshark` / live wire handshake inspector |
| **Browser Extension** | Chrome Extension (`browser-extension/`): `manifest.json`, `background.js`, `content.js`, `popup.html`, `popup.js` |

---

## 3. Repository Structure

```text
Sentronx/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entry point, CORS, router mounting, compiled SPA serving
│   │   ├── core/                    # Config settings and SQLAlchemy database engine
│   │   ├── models/
│   │   │   ├── project.py           # Project, ProjectChatLog, ProjectScript
│   │   │   ├── vulnerability.py     # UnifiedFinding (tenant-scoped findings & AI patches)
│   │   │   ├── steg.py              # StegAnalysisResult
│   │   │   └── user.py              # User accounts & auth
│   │   ├── api/v1/
│   │   │   ├── auth.py              # Authentication endpoints
│   │   │   ├── dashboard.py         # /stats & /findings scoped by X-Tenant-ID
│   │   │   ├── projects.py          # Workspaces, File Tree, Scripts, Network Audit, Nmap/OSINT/Footprinting, Broken Links & Phishing
│   │   │   ├── defense.py           # Blue Team tools & /check-url phishing intelligence
│   │   │   ├── app_defense.py       # Semgrep SAST, ZAP/Nuclei DAST, Trivy SCA triggers & results
│   │   │   ├── steg.py              # Image steganography payload extraction
│   │   │   ├── ai.py                # AI patch generation
│   │   │   ├── red_team.py          # Red team simulation APIs
│   │   │   └── reports.py           # Scoped report findings, detailed issue/fix guides, .xlsx export
│   │   ├── services/                # ai_engine.py, red_team_engine.py, steg_service.py
│   │   └── workers/                 # Celery tasks (tasks_app_defense.py, tasks_file_defense.py, tasks_sast.py)
│   └── requirements.txt
├── frontend/
│   ├── index.html                   # Google Fonts (Space Grotesk, DM Sans, JetBrains Mono)
│   ├── tailwind.config.js           # Theme color tokens mapped to --sx-* CSS variables
│   └── src/
│       ├── App.jsx                  # Landing page routing (/), collapsible sidebar & top app bar
│       ├── index.css                # Light/Dark themes, .bento-card surfaces, scrollbars, focus states
│       ├── apiConfig.js             # API_BASE_URL & apiFetch (auto-injects X-Tenant-ID)
│       ├── tenantSession.js         # Active project/workspace persistence & event sync
│       ├── themeManager.js          # Light, Dark, and Custom palette management
│       ├── pages/
│       │   ├── LandingPage.jsx      # SaaS product landing page (Coders, Testers, Reviewers)
│       │   ├── DashboardPage.jsx    # Executive Overview, KPIs, Role Quick-Launch, App & Code Defense tab
│       │   ├── ProjectsPage.jsx     # File tree, AI Chat, Scan Env, Broken Links & Phishing, Validation Lab
│       │   ├── BlueTeamPage.jsx     # Blue Team Defense Center
│       │   ├── ScansPage.jsx        # Sub-navigated Nmap, OSINT, Footprinting & Wire, Steg & Malware
│       │   ├── ReportsPage.jsx      # Per-project reports, history, charts, PDF modal, 4-sheet Excel export
│       │   └── SettingsPage.jsx     # BYOK API keys, integrations & configuration
│       └── components/
│           ├── Dashboard/AppDefenseTab.jsx  # Semgrep SAST, ZAP/Nuclei DAST (auto Live-Link creation), Trivy SCA
│           ├── kokonut/                     # MotionPrimitives, KokonutSelect, PopupDialog, SentronixLogoLoader
│           ├── AIPatchModal.jsx             # Full-screen AI remediation diff & direct file patching
│           ├── GlobalSearchBar.jsx          # Ctrl+K global search across pages, attacks, and findings
│           ├── ThemeSwitcher.jsx            # Light / Dark / Custom theme selector
│           ├── NotificationCenter.jsx       # Security alerts popover
│           └── UserProfileDropdown.jsx      # User profile & session menu
├── browser-extension/               # Chrome Active Defense extension (phishing guard & download scanner)
└── SENTRONIX_PROJECT_DESCRIPTION.md # This project overview document
```

---

## 4. Core Features & Workflows

### 4.1 SaaS Landing Page (`/`) & App Shell (`/dashboard`, `/projects`, `/defense`, `/scans`, `/reports`, `/settings`)
- **SaaS Landing Page (`LandingPage.jsx`):** Full-screen product showcase with interactive role workflows (**For Coders**, **For Testers**, **For Reviewers**), live terminal/diff preview, 6-card capability grid, engineering reviews, and direct CTAs into the workspace.
- **Unified App Shell (`App.jsx`):** Collapsible sidebar organized into *Workspace*, *Defense & Recon*, and *Governance*, plus `GlobalSearchBar` (`Ctrl+K`), `ThemeSwitcher`, `NotificationCenter`, and `PopupDialogHost`.

### 4.2 Per-Project & Live-Link Workspace Isolation
- Every registered folder, cloned Git repository, uploaded file batch, or live URL (`POST /api/v1/projects/live-link`) receives a unique `workspace_id`.
- `apiFetch` automatically attaches `X-Tenant-ID`, isolating Dashboard telemetry, App & Code Defense findings, Reports, and Report History per project or live link.
- **Projects (`ProjectsPage.jsx`):**
  - **AI Chat & History:** Persistent per-project security log and Gemini-powered copilot.
  - **File Structure:** Interactive tree highlighting files needing patches (`Patch (N)` badges) and inline code viewer.
  - **Scan Environment:** Automated project-level static checks with 1-click **AI Patch** modal that can write fixes directly to project files (`POST /api/v1/projects/{id}/apply-patch`).
  - **Network & URL Audit:** DNS resolution, TLS/SSL certificate check, OWASP security headers checklist, CORS/server banner inspection, and AI hardening patch.
  - **Broken Links & Phishing (`POST /api/v1/projects/{id}/links-phishing-audit`):** Separate tab that crawls all connected URLs (`<a>`, `<img>`, `<script>`, `<link>`, `<form>`, `<iframe>`), identifies internal vs. external links, reports **Broken Links** (`4xx`/`5xx`/mixed `http://`/unreachable) with exact fix guides, and flags **Phishing / Suspicious URLs** (`IP` literals, Punycode `xn--`, `@` userinfo tricks, high-abuse TLDs, URL shorteners, brand spoofing, excessive subdomains).
  - **Security Test & Patch Lab:** Pre-built and custom regex/script security validators (`ProjectScript`).

### 4.3 Scans & Workers (`/scans` — `ScansPage.jsx`)
Organized into four dedicated sub-navigation pages so each scanner runs independently:
1. **Nmap Scanner (`mode: "nmap"`):** Uses `nmap.exe` (`-sT -T4 --top-ports 100 -Pn`) with a concurrent 31-port TCP fallback; shows `OPEN`, `FILTERED`, and `CLOSED` ports, highlights **Vulnerable Ports** via `PORT_RISK_DB` (`21/FTP`, `22/SSH`, `23/Telnet`, `25/SMTP`, `53/DNS`, `80/HTTP`, `110/POP3`, `135/MSRPC`, `139/NetBIOS`, `445/SMB`, `1433/MSSQL`, `3306/MySQL`, `3389/RDP`, `5432/PostgreSQL`, `5900/VNC`, `6379/Redis`, `8000`, `8080`, `27017/MongoDB`) with severity and remediation, and filters between `All Ports` and `Open`.
2. **OSINT (WHOIS & `site:` Search, `mode: "osint"`):** Queries RDAP / WHOIS port 43 for domain registration metadata, runs `site:<domain>` search discovery (DuckDuckGo HTML + `sitemap.xml`), and surfaces **OSINT Vulnerable Data** (missing SPF/DMARC, leaked emails, server banners, sensitive `robots.txt` / indexed URLs) with fixes.
3. **Footprinting & Wire (`mode: "footprinting"`):** Collects Reverse DNS (`PTR`), ASN/ISP & geolocation, fingerprinted tech stack, `robots.txt` / `sitemap.xml` / `security.txt`, SSL/TLS certificate & SANs, Certificate Transparency (`crt.sh`) subdomains, full DNS zone (`A`, `AAAA`, `MX`, `NS`, `TXT`, `SOA`, `CAA`, `DMARC`), HTTP response headers, sensitive path probes (`/.env`, `/.git/config`, `/phpinfo.php`, `/server-status`, `/swagger.json`, `/openapi.json`, `/admin`, `/wp-login.php`), and Wireshark/tshark handshake frames.
4. **Steg & Malware:** Image steganography trailing-byte/payload extraction and script/file malware signature scanning.

### 4.4 App & Code Defense (`AppDefenseTab.jsx`)
- **Semgrep SAST** and **Trivy Dependency SCA** with preset path dropdowns (`./backend`, `./frontend`, `.`, `./browser-extension`, `requirements.txt`, `package.json`) plus a **Custom Path...** input.
- **ZAP & Nuclei DAST** that automatically creates/selects an isolated Live Link project (`POST /api/v1/projects/live-link`), executes the scan under that project's `X-Tenant-ID`, and archives a separate DAST report into `localStorage` (`sentronix_reports_history_<workspace_id>`).

### 4.5 Reports & 4-Sheet Excel Export (`/reports` — `ReportsPage.jsx`, `reports.py`)
- **Strict Single-Project Reporting:** Select any project or live link, report template, pillar scope, and download format (`Excel (.xlsx)`, `PDF`, `JSON`), or pick a specific archived report from **Select Report to Download**.
- **Visual Analytics:** Severity Distribution donut + progress bars (`CRITICAL -> HIGH -> MEDIUM -> LOW`) and Findings by Detection Engine breakdown (with `Other` grouping).
- **Audit Preview Modal:** Portal-rendered (`document.body`), scroll-locked preview showing severity badges, detailed issue descriptions, monospace code/config change guides, MITRE ATT&CK matrix, and print-to-PDF support.
- **4-Sheet Styled Excel (`.xlsx`) Export (`POST /api/v1/reports/export-xlsx` & `/export-xlsx-form`):**
  1. `Executive Summary`: Project/Live-Link metadata, Security Grade, color-coded Severity Distribution Matrix with SLA targets, and prioritized issue/fix overview.
  2. `Findings & Remediation`: Findings sorted `CRITICAL -> LOW -> INFO` with detailed issue descriptions and exact code/config change instructions.
  3. `Nmap & OSINT Recon`: Nmap vulnerable ports and OSINT/Footprinting vulnerable data with severity badges and fixes.
  4. `Broken Links & Phishing`: Broken links, connected/flagged URLs, phishing indicators, and remediation steps.

### 4.6 Chrome Browser Extension (`browser-extension/`)
- **Real-Time Phishing Guard (`content.js`):** Scans links on web pages using hostname-only checks for typosquatting, Punycode (`xn--`), raw IP hosts, `@` credential tricks, and high-risk TLDs while whitelisting `TRUSTED_OFFICIAL_DOMAINS` and same-origin links to avoid false positives on official downloads or walkthrough links.
- **Background Worker & Popup (`background.js`, `popup.js`):** Context-menu link/page scanning via `/api/v1/defense/check-url`, download defense notifications (skipping SentroniX local report exports), and quick URL inspection popup.

---

## 5. Running Locally

```powershell
# 1. Build Frontend
cd frontend
npm install
npm run build

# 2. Start Backend (serves both API and compiled frontend/dist on port 8000)
cd ..\backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **`http://localhost:8000/`** for the SaaS Landing Page or **`http://localhost:8000/dashboard`** for the Security Dashboard.
