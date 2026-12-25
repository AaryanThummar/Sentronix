import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import {
  ShieldCheck, Code2, Terminal, Radar, FileSpreadsheet, GitBranch,
  Sparkles, ArrowRight, CheckCircle2, Link2, Globe, Lock, Star,
  Layers, Cpu, Bug, Eye, FolderOpen, ScanSearch
} from 'lucide-react'
import ThemeSwitcher from '../components/ThemeSwitcher'

const ROLE_WORKFLOWS = {
  coders: {
    badge: 'FOR CODERS & ENGINEERS',
    title: 'Catch vulnerabilities in your editor workflow—and patch them in one click.',
    description:
      'Open any local repository or Git URL in an isolated SentroniX workspace. Run Semgrep SAST, Trivy SCA, and custom regex/AST scripts, then apply AI-generated code diffs directly to your source files.',
    highlights: [
      'File tree highlights exact files needing patches with severity badges',
      '1-click AI Remediation Patch modal with before/after diff & direct file write',
      'Trivy SCA checks requirements.txt & package.json for vulnerable CVEs',
      'Per-project workspace isolation so findings never bleed across repos',
    ],
    terminalTitle: 'sentronix-patch-lab — auth.py',
    terminalLines: [
      { type: 'cmd', text: '$ sentronix scan ./backend --engine semgrep-sast' },
      { type: 'crit', text: '[CRITICAL] CWE-89 SQL Injection in backend/app/auth.py:34' },
      { type: 'info', text: 'Generating parameterized SQLAlchemy patch...' },
      { type: 'del', text: '- db.execute(f"SELECT * FROM users WHERE username=\'{user}\'")' },
      { type: 'add', text: '+ db.execute(text("SELECT * FROM users WHERE username=:u"), {"u": user})' },
      { type: 'ok', text: 'Patch verified & written cleanly to backend/app/auth.py' },
    ],
    ctaLabel: 'Open Projects & Patch Lab',
    ctaTo: '/projects',
  },
  testers: {
    badge: 'FOR QA & SECURITY TESTERS',
    title: 'Probe live URLs, ports, OSINT leaks, broken links, and phishing risks.',
    description:
      'Point SentroniX at any staging or production URL. Run OWASP ZAP & Nuclei DAST, Nmap vulnerable port discovery, WHOIS + site: OSINT, high-level footprinting, and broken-link + phishing crawlers independently.',
    highlights: [
      'Separate Nmap Scanner flagging CRITICAL/HIGH exposed ports (FTP, DBs, RDP)',
      'OSINT Intelligence with WHOIS, site: indexed URLs & missing SPF/DMARC',
      'High-level Footprinting: ASN, PTR, TLS SANs, crt.sh subdomains & wire frames',
      'Broken Link Checker + Phishing URL detector tracking every connected link',
    ],
    terminalTitle: 'sentronix-recon — live-target',
    terminalLines: [
      { type: 'cmd', text: '$ sentronix recon https://staging.example.com --mode nmap,osint' },
      { type: 'crit', text: '[CRITICAL] Nmap: 3306/TCP (mysql) OPEN — Bind to private VPC' },
      { type: 'warn', text: '[MEDIUM]   OSINT: Missing DMARC policy (_dmarc.example.com)' },
      { type: 'warn', text: '[HIGH]     Phishing Check: Suspicious external redirect flagged' },
      { type: 'info', text: '[WIRE]     TLSv1.3 Server Hello • TLS_AES_256_GCM_SHA384 (182ms)' },
      { type: 'ok', text: 'Isolated Live-Link project & DAST audit report archived' },
    ],
    ctaLabel: 'Open Scans & Workers',
    ctaTo: '/scans',
  },
  reviewers: {
    badge: 'FOR REVIEWERS & AUDITORS',
    title: 'Review risk posture visually and export board-ready Excel & PDF audits.',
    description:
      'Every project and live link gets its own isolated report history, severity distribution charts, and a 4-sheet color-coded Excel (.xlsx) workbook with detailed issue impact and exact code fixes.',
    highlights: [
      'Strict single-project & single-live-link report isolation and history',
      '4-Sheet Excel (.xlsx): Executive Summary, Findings & Fixes, Nmap/OSINT, Links/Phishing',
      'Findings prioritized CRITICAL -> HIGH -> MEDIUM -> LOW with SLA targets',
      'Print-ready Executive PDF Preview with MITRE ATT&CK & OWASP Top 10 matrices',
    ],
    terminalTitle: 'sentronix-audit — REP-2026-001.xlsx',
    terminalLines: [
      { type: 'cmd', text: '$ sentronix report export --project staging.example.com --format xlsx' },
      { type: 'info', text: 'Compiling Sheet 1: Executive Summary & Severity Matrix...' },
      { type: 'info', text: 'Compiling Sheet 2: Findings & Exact Code-Change Guides...' },
      { type: 'info', text: 'Compiling Sheet 3: Nmap Vulnerable Ports & OSINT Data...' },
      { type: 'info', text: 'Compiling Sheet 4: Broken Links & Phishing URL Audit...' },
      { type: 'ok', text: 'Saved SentroniX_staging_ALL_2026-12-11.xlsx (Grade D -> Action Plan ready)' },
    ],
    ctaLabel: 'Open Audit Reports',
    ctaTo: '/reports',
  },
}

const FEATURES = [
  {
    icon: Code2,
    title: 'SAST, SCA & AI Auto-Patch',
    desc: 'Semgrep static analysis and Trivy dependency CVE scanning paired with one-click AI code diff generation.',
    tag: 'Coders',
  },
  {
    icon: Radar,
    title: 'Nmap & Vulnerable Port Triage',
    desc: 'Dedicated Nmap CLI scanner highlighting exposed FTP, SMB, MySQL, PostgreSQL, Redis, and RDP ports with fixes.',
    tag: 'Testers',
  },
  {
    icon: Globe,
    title: 'OSINT, WHOIS & Footprinting',
    desc: 'WHOIS metadata, site: dork discovery, ASN/PTR geolocation, TLS SANs, crt.sh subdomains, and DNS/DMARC checks.',
    tag: 'Testers',
  },
  {
    icon: Link2,
    title: 'Broken Links & Phishing Detector',
    desc: 'Tracks every internal and external URL connected to your target, flags 4xx/5xx/mixed links, and detects phishing.',
    tag: 'Testers',
  },
  {
    icon: FileSpreadsheet,
    title: '4-Sheet Visual Excel & PDF Reports',
    desc: 'Color-coded CRITICAL-to-LOW severity matrices, executive PDFs, and per-project report history.',
    tag: 'Reviewers',
  },
  {
    icon: Lock,
    title: 'Strict Workspace Isolation',
    desc: 'Every local folder, Git repo, and live link operates in its own tenant scope with zero cross-project telemetry leak.',
    tag: 'All Teams',
  },
]

const TESTIMONIALS = [
  {
    quote:
      'Having Semgrep findings, exact before/after SQL fixes, and direct file patching in one project tree cut our PR security review cycle in half.',
    author: 'Aarav Mehta',
    role: 'Staff Backend Engineer',
    persona: 'Coder',
  },
  {
    quote:
      'Being able to run Nmap, WHOIS, crt.sh footprinting, and broken-link phishing checks separately on every staging link saves hours of manual CLI stitching.',
    author: 'Elena Rostova',
    role: 'Lead Security QA Tester',
    persona: 'Tester',
  },
  {
    quote:
      'The 4-sheet Excel export gives our engineering leads both the executive grade and exact Nginx/code changes to hand straight to developers.',
    author: 'Marcus Chen',
    role: 'Principal Code Reviewer',
    persona: 'Reviewer',
  },
]

export default function LandingPage() {
  const [activeRole, setActiveRole] = useState('coders')
  const roleData = ROLE_WORKFLOWS[activeRole]

  return (
    <div className="min-h-screen bg-background text-on-background flex flex-col selection:bg-primary/20 selection:text-primary">
      {/* Top SaaS Navigation */}
      <header className="sticky top-0 z-50 w-full bg-surface/85 backdrop-blur-lg border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 cursor-pointer group">
            <img
              src="/loooogo2.png"
              alt="SentroniX Logo"
              className="w-9 h-9 rounded-lg object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <div>
              <span className="text-lg font-bold tracking-tight text-primary block leading-none">SENTRONIX</span>
              <span className="text-[11px] text-text-muted font-medium">Purple Team AI Platform</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-text-secondary">
            <a href="#workflows" className="hover:text-primary transition-colors cursor-pointer">Workflows</a>
            <a href="#capabilities" className="hover:text-primary transition-colors cursor-pointer">Capabilities</a>
            <a href="#reviews" className="hover:text-primary transition-colors cursor-pointer">Reviews</a>
            <Link to="/projects" className="hover:text-primary transition-colors cursor-pointer">Projects</Link>
            <Link to="/scans" className="hover:text-primary transition-colors cursor-pointer">Scans &amp; Nmap</Link>
            <Link to="/reports" className="hover:text-primary transition-colors cursor-pointer">Reports</Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher />
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all duration-200 cursor-pointer whitespace-nowrap"
            >
              Launch Workspace
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-outline-variant bg-gradient-to-b from-surface via-background to-background">
        <div
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgb(var(--sx-primary) / 0.16), transparent 45%), radial-gradient(circle at 80% 10%, rgb(var(--sx-success-defensive) / 0.12), transparent 40%)',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-soft border border-primary/25 text-primary text-xs font-semibold">
              <Sparkles size={13} />
              <span>Unified Security Workbench for Coders, Testers &amp; Reviewers</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface leading-[1.1]">
              Ship Clean Code.{' '}
              <span className="text-primary">Test Live Targets.</span>{' '}
              Review With Proof.
            </h1>

            <p className="text-sm sm:text-base text-text-secondary leading-relaxed max-w-xl">
              SentroniX brings Semgrep SAST, OWASP ZAP &amp; Nuclei DAST, Nmap vulnerable port discovery,
              OSINT &amp; high-level footprinting, broken-link phishing checks, and 4-sheet Excel audit reports
              into one fast, isolated workspace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/dashboard"
                className="px-5 py-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-sm font-semibold flex items-center gap-2 shadow-md transition-all duration-200 cursor-pointer"
              >
                <ShieldCheck size={17} />
                Open Security Dashboard
                <ArrowRight size={15} />
              </Link>
              <Link
                to="/scans"
                className="px-5 py-3 rounded-xl bg-surface hover:bg-surface-hover text-on-surface border border-outline-variant text-sm font-semibold flex items-center gap-2 transition-all duration-200 cursor-pointer"
              >
                <ScanSearch size={17} className="text-primary" />
                Run Nmap &amp; OSINT
              </Link>
              <Link
                to="/projects"
                className="px-4 py-3 rounded-xl text-text-secondary hover:text-primary text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FolderOpen size={16} />
                Browse Projects
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-text-muted">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-success-defensive" /> Per-Project Isolation
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-success-defensive" /> AI Code Patch Diffs
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-success-defensive" /> 4-Sheet Excel &amp; PDF
              </span>
            </div>
          </div>

          {/* Interactive Code & Telemetry Terminal Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-outline-variant bg-surface shadow-2xl overflow-hidden">
              <div className="px-4 py-3 bg-surface-container-low border-b border-outline-variant flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                  <span className="ml-2 font-mono text-[11px] text-text-muted flex items-center gap-1.5">
                    <Terminal size={12} className="text-primary" />
                    sentronix-workbench — live-pipeline
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-accent-soft text-primary font-mono text-[10px] font-bold">
                  ISOLATED TENANT
                </span>
              </div>

              <div className="p-5 font-mono text-xs space-y-2.5 bg-[#0f131d] text-slate-200">
                <div className="text-sky-400">$ sentronix audit --project Sentronx --url https://staging.app</div>
                <div className="text-slate-400">[SAST] Semgrep AST scanned 93 files → 1 Critical, 2 High</div>
                <div className="text-red-400 font-semibold">[CRITICAL] CWE-89 SQL Injection in backend/app/auth.py:34</div>
                <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 space-y-1 text-[11px]">
                  <div className="text-red-400">- db.execute(f&quot;SELECT * FROM users WHERE username=&apos;&#123;u&#125;&apos;&quot;)</div>
                  <div className="text-emerald-400">+ db.execute(text(&quot;SELECT * FROM users WHERE username=:u&quot;), &#123;&quot;u&quot;: u&#125;)</div>
                </div>
                <div className="text-amber-300">[NMAP] 21/TCP (ftp) OPEN • [OSINT] Missing DMARC • [LINKS] 0 Phishing</div>
                <div className="text-emerald-400 flex items-center gap-1.5 pt-1">
                  <CheckCircle2 size={14} />
                  <span>Exported SentroniX_Sentronx_ALL.xlsx (4 visual sheets ready)</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="border-b border-outline-variant bg-surface-container-low/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center">
          {[
            { value: '6+ Engines', label: 'SAST, DAST, SCA, Nmap, OSINT & Steg' },
            { value: '4-Sheet .xlsx', label: 'Executive Summary, Fixes, Recon & Links' },
            { value: 'CRITICAL → LOW', label: 'Prioritized Color-Coded Remediation' },
            { value: '100% Isolated', label: 'Per-Project & Per-Live-Link History' },
          ].map((m) => (
            <div key={m.value} className="space-y-1">
              <div className="text-xl sm:text-2xl font-bold text-primary">{m.value}</div>
              <div className="text-xs text-text-secondary">{m.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Role Workflows: Coders, Testers, Reviewers */}
      <section id="workflows" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 w-full space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">Built For Every Engineering Role</span>
            <h2 className="text-2xl sm:text-3xl font-bold text-on-surface">
              One platform tailored for Coders, Testers, and Reviewers
            </h2>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant">
            {[
              { id: 'coders', label: 'For Coders', Icon: Code2 },
              { id: 'testers', label: 'For Testers', Icon: Bug },
              { id: 'reviewers', label: 'For Reviewers', Icon: Eye },
            ].map(({ id, label, Icon }) => {
              const active = activeRole === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveRole(id)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-text-secondary hover:text-on-surface'
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeRole}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
          >
            <div className="lg:col-span-6 bento-card p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="inline-block px-2.5 py-1 rounded-md bg-accent-soft text-primary font-mono text-[10px] font-bold">
                  {roleData.badge}
                </span>
                <h3 className="text-xl sm:text-2xl font-bold text-on-surface leading-snug">
                  {roleData.title}
                </h3>
                <p className="text-sm text-text-secondary leading-relaxed">
                  {roleData.description}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {roleData.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2.5 text-xs sm:text-sm text-on-surface">
                      <CheckCircle2 size={16} className="text-success-defensive shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <Link
                  to={roleData.ctaTo}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold transition-colors cursor-pointer"
                >
                  {roleData.ctaLabel}
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl border border-outline-variant bg-[#0f131d] text-slate-200 overflow-hidden flex flex-col shadow-lg">
              <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
                <span className="font-mono text-[11px] text-slate-300 flex items-center gap-2">
                  <Terminal size={13} className="text-sky-400" />
                  {roleData.terminalTitle}
                </span>
                <span className="font-mono text-[10px] text-emerald-400">LIVE OUTPUT</span>
              </div>
              <div className="p-5 font-mono text-xs space-y-2.5 flex-1">
                {roleData.terminalLines.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.type === 'cmd'
                        ? 'text-sky-400 font-semibold'
                        : line.type === 'crit'
                        ? 'text-red-400 font-semibold'
                        : line.type === 'warn'
                        ? 'text-amber-300'
                        : line.type === 'del'
                        ? 'text-red-400 bg-red-950/40 px-2 py-1 rounded'
                        : line.type === 'add'
                        ? 'text-emerald-400 bg-emerald-950/40 px-2 py-1 rounded'
                        : line.type === 'ok'
                        ? 'text-emerald-400 font-semibold pt-1'
                        : 'text-slate-400'
                    }
                  >
                    {line.text}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Capabilities Bento Grid */}
      <section id="capabilities" className="bg-surface-container-low/50 border-y border-outline-variant py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">Full-Stack Security Suite</span>
            <h2 className="text-2xl sm:text-3xl font-bold text-on-surface">
              Every scan, footprint, and fix in one place
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map(({ icon: Icon, title, desc, tag }) => (
              <div
                key={title}
                className="bento-card p-6 flex flex-col justify-between space-y-4 hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-accent-soft text-primary flex items-center justify-center">
                      <Icon size={20} />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-[10px] font-semibold text-text-secondary">
                      {tag}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-on-surface">{title}</h3>
                  <p className="text-xs text-text-secondary leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Reviews / Social Proof */}
      <section id="reviews" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 w-full space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-primary">Engineering Feedback</span>
          <h2 className="text-2xl sm:text-3xl font-bold text-on-surface">
            Trusted across development, QA, and security review teams
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {TESTIMONIALS.map((t) => (
            <div key={t.author} className="bento-card p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-1 text-amber-500">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} size={14} fill="currentColor" />
                  ))}
                </div>
                <p className="text-xs sm:text-sm text-on-surface leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              </div>
              <div className="pt-3 border-t border-outline-variant flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-on-surface">{t.author}</div>
                  <div className="text-[11px] text-text-muted">{t.role}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-accent-soft text-primary text-[10px] font-bold">
                  {t.persona}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 w-full">
        <div className="rounded-2xl border border-primary/25 bg-gradient-to-r from-accent-soft via-surface to-accent-soft p-8 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-on-surface">
              Ready to audit your codebase or live deployment?
            </h2>
            <p className="text-sm text-text-secondary">
              Jump straight into the SentroniX dashboard, inspect projects, run Nmap &amp; OSINT, or export a 4-sheet Excel audit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/dashboard"
              className="px-5 py-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              Launch Dashboard
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/reports"
              className="px-5 py-3 rounded-xl bg-surface hover:bg-surface-hover text-on-surface border border-outline-variant text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FileSpreadsheet size={14} className="text-primary" />
              View Audit Reports
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-outline-variant bg-surface py-8 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-muted">
          <div className="flex items-center gap-2">
            <img src="/loooogo2.png" alt="SentroniX" className="w-6 h-6 object-contain" />
            <span className="font-semibold text-on-surface">SentroniX</span>
            <span>• Purple Team AI Security Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/dashboard" className="hover:text-primary transition-colors">Dashboard</Link>
            <Link to="/projects" className="hover:text-primary transition-colors">Projects</Link>
            <Link to="/defense" className="hover:text-primary transition-colors">Blue Team</Link>
            <Link to="/scans" className="hover:text-primary transition-colors">Scans &amp; Workers</Link>
            <Link to="/reports" className="hover:text-primary transition-colors">Reports</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
