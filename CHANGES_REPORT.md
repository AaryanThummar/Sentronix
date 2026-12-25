# SentroniX — New Changes Report

## 1. UI/UX Pro Max Redesign & SaaS Landing Page
- **SaaS Landing Page (`frontend/src/pages/LandingPage.jsx`):** Built a full-bleed product landing page at `/` tailored for **Coders**, **QA/Security Testers**, and **Code Reviewers**, featuring:
  - Sticky glassmorphism top navbar with `ThemeSwitcher` and direct workspace links (`/dashboard`, `/projects`, `/scans`, `/reports`).
  - Hero section with live interactive pipeline terminal & AI parameterized code-diff preview.
  - Interactive **Role Workflow Switcher** (`For Coders` | `For Testers` | `For Reviewers`).
  - 6-card Bento capability grid, 5-star engineering testimonials, and conversion CTAs.
- **App Shell & Typography (`frontend/index.html`, `frontend/src/index.css`, `frontend/src/App.jsx`, `frontend/src/pages/DashboardPage.jsx`, `frontend/src/components/GlobalSearchBar.jsx`):**
  - Switched typography to `Space Grotesk`, `DM Sans`, and `JetBrains Mono`.
  - Routed `/` to `LandingPage` and `/dashboard` to `DashboardPage` with organized sidebar sections (*Workspace*, *Defense & Recon*, *Governance*), **Product Home (`v2.4`)** link, and a 3-card **Role Quick-Launch Strip** on the Dashboard.
  - Added Kokonut UI (`motion/react`) transitions, `KokonutSelect`, `PopupDialog`, `SentronixLogoLoader`, Light/Dark/Custom `ThemeSwitcher` (`themeManager.js`), and accessible `cursor-pointer` / `focus-visible` states.

## 2. Isolated Project Workspaces, Broken Links & Phishing Detector
- **Projects Workspace (`backend/app/models/project.py`, `backend/app/api/v1/projects.py`, `frontend/src/pages/ProjectsPage.jsx`):**
  - Added `Project`, `ProjectChatLog`, and `ProjectScript` models with strict `X-Tenant-ID` workspace isolation (`tenantSession.js`).
  - Added local folder registration, Git repo cloning, file upload, File Tree highlighting files needing patches (`Patch (N)`), Scan Environment, Security Test & Patch Lab, and direct file patching via `AIPatchModal.jsx` (`POST /api/v1/projects/{id}/apply-patch`).
  - Added **Live Link Projects** (`POST /api/v1/projects/live-link`) and automatic live-link creation from **ZAP & Nuclei DAST** in `AppDefenseTab.jsx`.
  - Added a dedicated **Broken Links & Phishing** tab (`POST /api/v1/projects/{id}/links-phishing-audit`) that crawls connected URLs, flags broken links (`4xx`/`5xx`/mixed `http://`/unreachable) with fix guides, and classifies connected URLs (`SAFE`, `SUSPICIOUS`, `PHISHING_RISK`).

## 3. Separated Nmap, OSINT & High-Level Footprinting in Scans & Workers
- **Sub-Navigated Scanners (`frontend/src/pages/ScansPage.jsx`, `backend/app/api/v1/projects.py`):**
  - Moved Nmap, OSINT, and Footprinting out of Projects into **Scans & Workers** (`/scans`) with 4 dedicated sub-pages (`Nmap Scanner`, `OSINT (WHOIS & site:)`, `Footprinting & Wire`, `Steg & Malware`) and independent `mode` execution (`POST /api/v1/projects/recon-scan`).
  - **Nmap Scanner:** Runs `nmap.exe` (`--top-ports 100`) with concurrent 31-port TCP fallback, displaying `OPEN`/`FILTERED`/`CLOSED` ports and flagging **Vulnerable Ports** via `PORT_RISK_DB` with severity and remediation.
  - **OSINT Intelligence:** Runs **WHOIS** (RDAP + port 43 fallback), **`site:<domain>`** search (DuckDuckGo HTML + `sitemap.xml`), and **OSINT Vulnerable Data** detection (missing SPF/DMARC, exposed emails, leaked server banners, sensitive indexed URLs).
  - **High-Level Footprinting & Wire:** Collects Reverse DNS (`PTR`), ASN/ISP & geolocation, tech stack, `robots.txt`/`sitemap.xml`/`security.txt`, SSL/TLS certificate & SANs, `crt.sh` subdomains, full DNS zone (`A`, `AAAA`, `MX`, `NS`, `TXT`, `SOA`, `CAA`, `DMARC`), HTTP headers, sensitive path probes, and Wireshark/tshark handshake frames.
- **SAST/SCA Presets (`frontend/src/components/Dashboard/AppDefenseTab.jsx`):** Added preset path dropdowns and a **Custom Path...** option for Semgrep SAST and Trivy Dependency SCA.

## 4. Per-Project Reporting & 4-Sheet Styled Excel (`.xlsx`) Export
- **Backend Reporting (`backend/app/api/v1/reports.py`):**
  - Enforced strict tenant isolation (`StegAnalysisResult` and baseline fallbacks restricted to `default-tenant`).
  - Sorted findings strictly `CRITICAL -> HIGH -> MEDIUM -> LOW -> INFO` with detailed issue descriptions and concrete code/config fix guides.
  - Added `POST /api/v1/reports/export-xlsx` and `POST /api/v1/reports/export-xlsx-form` using `openpyxl` to generate a **4-sheet styled Excel workbook**:
    1. `Executive Summary`
    2. `Findings & Remediation`
    3. `Nmap & OSINT Recon`
    4. `Broken Links & Phishing`
- **Reports UI (`frontend/src/pages/ReportsPage.jsx`):**
  - Added per-project/live-link report history (`This Project` vs `All Projects`), severity donut & detection engine charts (with `Other` grouping), **Select Report to Download** & **Download Format** selectors, `window.showSaveFilePicker` Excel saving, and a viewport-centered scroll-locked Audit Preview modal.

## 5. Browser Extension & Phishing False-Positive Fixes
- **Extension & Backend URL Checker (`browser-extension/content.js`, `browser-extension/background.js`, `browser-extension/popup.js`, `backend/app/api/v1/defense.py`):**
  - Fixed false-positive `PHISHING RISK` alerts on official download links (`.exe`, `.zip`, `.iso`) and walkthrough/tech links by whitelisting `TRUSTED_OFFICIAL_DOMAINS` + same-origin hosts and restricting TLD, brand, and typosquatting checks strictly to `hostname`.
  - Excluded local SentroniX `/api/v1/reports/` exports from download pause interception.

## 6. Documentation Added
- Added [SENTRONIX_PROJECT_DESCRIPTION.md](./SENTRONIX_PROJECT_DESCRIPTION.md) and [CHANGES_REPORT.md](./CHANGES_REPORT.md).

