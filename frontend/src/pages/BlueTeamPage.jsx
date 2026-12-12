import React, { useState } from 'react'
import { motion } from 'motion/react'
import {
  ShieldCheck, ShieldAlert, Search, FileSearch, Lock, Server,
  AlertTriangle, CheckCircle2, Copy, Check, RefreshCw, BookOpen,
  Activity, Globe, Sparkles
} from 'lucide-react'
import { apiFetch } from '../apiConfig'
import { KokonutSpringButton } from '../components/kokonut/MotionPrimitives'
import KokonutSelect from '../components/kokonut/KokonutSelect'
import AIPatchModal from '../components/AIPatchModal'

const SAMPLE_LOGS = `192.168.1.45 - - [04/Dec/2026:08:12:01] "GET /api/v1/users?id=1 UNION SELECT password FROM users HTTP/1.1" 403 182 "-" "sqlmap/1.7"
10.0.0.18 - - [04/Dec/2026:08:12:04] "POST /api/v1/auth/login HTTP/1.1" 401 94 "-" "Mozilla/5.0"
10.0.0.18 - - [04/Dec/2026:08:12:05] "POST /api/v1/auth/login HTTP/1.1" 401 94 "-" "Mozilla/5.0"
203.0.113.99 - - [04/Dec/2026:08:12:10] "GET /download?file=../../../../etc/passwd HTTP/1.1" 403 120 "-" "Nuclei - Open-source project"`

const HARDENING_CHECKLIST = [
  { id: 'tls', title: 'Enforce TLS 1.3 & HSTS Preload', desc: 'Redirect all plaintext HTTP traffic to HTTPS and set Strict-Transport-Security.' },
  { id: 'csp', title: 'Strict Content-Security-Policy (CSP)', desc: 'Restrict script-src and frame-ancestors to prevent XSS and clickjacking.' },
  { id: 'auth', title: 'Rate Limiting & Account Lockout', desc: 'Protect login and token endpoints against brute-force and credential stuffing.' },
  { id: 'secrets', title: 'Zero Hardcoded Secrets & Key Rotation', desc: 'Load API keys from environment/vault and rotate compromised tokens immediately.' },
  { id: 'cors', title: 'Explicit CORS Origin Allowlist', desc: 'Never combine wildcard (*) origins with allow_credentials=True.' },
  { id: 'audit', title: 'Centralized Immutable Audit Logging', desc: 'Log authentication, privilege changes, and WAF blocks with correlation IDs.' },
]

const IR_PLAYBOOKS = [
  {
    id: 'cred',
    title: 'Compromised Credential / API Key',
    severity: 'CRITICAL',
    steps: [
      'Revoke the exposed token/key immediately at the identity provider.',
      'Invalidate active JWT/session tokens and enforce MFA re-authentication.',
      'Audit access logs for unauthorized API calls from unfamiliar IPs.',
      'Move secrets to environment variables or a secret manager and add pre-commit secret scanning.',
    ],
  },
  {
    id: 'sqli',
    title: 'Active SQL Injection Detection',
    severity: 'CRITICAL',
    steps: [
      'Enable WAF SQLi blocking rules and temporarily block offending source IP ranges.',
      'Replace dynamic string/f-string queries with parameterized SQLAlchemy bind parameters.',
      'Verify database user has least-privilege permissions (no DROP/FILE privileges).',
      'Inspect database audit logs for unexpected data exfiltration.',
    ],
  },
  {
    id: 'phish',
    title: 'Phishing & Brand Spoofing Alert',
    severity: 'HIGH',
    steps: [
      'Quarantine the suspicious email/URL and block the domain at the DNS/proxy layer.',
      'Verify SPF, DKIM, and DMARC enforcement (p=reject) on organizational domains.',
      'Alert impacted users and check for credential reuse.',
    ],
  },
]

export default function BlueTeamPage() {
  const [activeTab, setActiveTab] = useState('log_hunter') // 'log_hunter' | 'url_guard' | 'hardening' | 'playbooks'

  // Log & IOC Hunter
  const [logInput, setLogInput] = useState(SAMPLE_LOGS)
  const [isAnalyzingLogs, setIsAnalyzingLogs] = useState(false)
  const [logReport, setLogReport] = useState(null)
  const [patchFinding, setPatchFinding] = useState(null)

  // Phishing & URL Inspector
  const [urlInput, setUrlInput] = useState('')
  const [isCheckingUrl, setIsCheckingUrl] = useState(false)
  const [urlResult, setUrlResult] = useState(null)

  // Hardening Generator & Checklist
  const [stack, setStack] = useState('fastapi')
  const [hardeningSnippet, setHardeningSnippet] = useState('')
  const [copiedConfig, setCopiedConfig] = useState(false)
  const [checkedItems, setCheckedItems] = useState(() => {
    try {
      const saved = localStorage.getItem('sentronix_blue_checklist')
      return saved ? JSON.parse(saved) : { tls: true, auth: true }
    } catch {
      return { tls: true, auth: true }
    }
  })

  const handleAnalyzeLogs = async () => {
    if (!logInput.trim() || isAnalyzingLogs) return
    setIsAnalyzingLogs(true)
    try {
      const res = await apiFetch('/api/v1/defense/analyze-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logs: logInput }),
      })
      if (res.ok) setLogReport(await res.json())
    } catch (e) {
      console.error('Log analysis failed:', e)
    } finally {
      setIsAnalyzingLogs(false)
    }
  }

  const handleCheckUrl = async (e) => {
    e.preventDefault()
    if (!urlInput.trim() || isCheckingUrl) return
    setIsCheckingUrl(true)
    try {
      const res = await apiFetch('/api/v1/defense/check-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() }),
      })
      if (res.ok) setUrlResult(await res.json())
    } catch (e) {
      console.error('URL check failed:', e)
    } finally {
      setIsCheckingUrl(false)
    }
  }

  const handleGenerateConfig = async (targetStack = stack) => {
    try {
      const res = await apiFetch('/api/v1/defense/hardening-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stack: targetStack }),
      })
      if (res.ok) {
        const data = await res.json()
        setHardeningSnippet(data.config)
      }
    } catch (e) {
      console.error('Failed to generate config:', e)
    }
  }

  const toggleChecklist = (id) => {
    const next = { ...checkedItems, [id]: !checkedItems[id] }
    setCheckedItems(next)
    try {
      localStorage.setItem('sentronix_blue_checklist', JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const completedCount = HARDENING_CHECKLIST.filter((c) => checkedItems[c.id]).length

  return (
    <main className="p-4 md:p-8 flex-1 w-full max-w-[1600px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant pb-4">
        <div>
          <h1 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2.5">
            <ShieldCheck className="text-success-defensive" size={26} />
            Blue Team Defense Center
          </h1>
          <p className="font-body-sm text-body-sm text-text-muted mt-1">
            Defensive SOC tools: hunt Indicators of Compromise (IOCs) in logs, inspect phishing URLs, generate hardening middleware, and follow incident response playbooks.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-success-defensive/10 text-success-defensive border border-success-defensive/25 text-xs font-semibold flex items-center gap-1.5">
            <Activity size={13} />
            Hardening Score: {completedCount}/{HARDENING_CHECKLIST.length}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-outline-variant pb-2.5">
        {[
          { id: 'log_hunter', label: 'Log & IOC Threat Hunter', Icon: FileSearch },
          { id: 'url_guard', label: 'Phishing & URL Guard', Icon: Globe },
          { id: 'hardening', label: 'Hardening & Middleware', Icon: Lock },
          { id: 'playbooks', label: 'Incident Response Playbooks', Icon: BookOpen },
        ].map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id)
                if (id === 'hardening' && !hardeningSnippet) handleGenerateConfig(stack)
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                isActive
                  ? 'bg-accent-soft text-primary font-bold border border-primary/20'
                  : 'text-text-secondary hover:text-on-surface hover:bg-surface-hover border border-transparent'
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: LOG & IOC THREAT HUNTER */}
      {activeTab === 'log_hunter' && (
        <div className="space-y-6">
          <div className="bento-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <FileSearch size={16} className="text-primary" />
                Paste Access / Auth / Server Logs
              </h2>
              <KokonutSpringButton
                onClick={handleAnalyzeLogs}
                disabled={isAnalyzingLogs}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
              >
                {isAnalyzingLogs ? <RefreshCw size={13} className="animate-spin" /> : <Search size={13} />}
                {isAnalyzingLogs ? 'Analyzing...' : 'Hunt IOCs'}
              </KokonutSpringButton>
            </div>
            <textarea
              rows={11}
              value={logInput}
              onChange={(e) => setLogInput(e.target.value)}
              placeholder="Paste HTTP access logs, auth logs, or reverse proxy logs..."
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary leading-relaxed"
            />
          </div>

          <div className="bento-card space-y-4">
            <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
              <ShieldAlert size={16} className="text-danger-offensive" />
              SOC Detection Results
            </h2>
            {logReport ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant">
                    <span className="text-[11px] text-text-muted block">Lines Analyzed</span>
                    <span className="text-lg font-bold text-on-surface">{logReport.lines_analyzed}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant">
                    <span className="text-[11px] text-text-muted block">IOC Detections</span>
                    <span className="text-lg font-bold text-danger-offensive">{logReport.detections_count}</span>
                  </div>
                </div>

                {logReport.top_source_ips?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {logReport.top_source_ips.map((ip) => (
                      <span key={ip.ip} className="px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant text-[11px] font-mono text-on-surface">
                        {ip.ip} ({ip.events}x)
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {logReport.detections.map((d, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-on-surface">Line {d.line}: {d.rule}</span>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="px-2 py-0.5 rounded bg-error-container/60 text-danger-offensive text-[10px] font-bold">
                            {d.severity}
                          </span>
                          <KokonutSpringButton
                            onClick={() =>
                              setPatchFinding({
                                id: `soc-${idx}`,
                                title: d.rule,
                                severity: d.severity,
                                location: `Log Line ${d.line}`,
                                description: `${d.recommended_action} | Excerpt: ${d.excerpt}`,
                                tool: 'SentroniX Log Hunter',
                              })
                            }
                            className="px-2.5 py-1 rounded-md bg-primary text-on-primary hover:bg-primary-container font-semibold text-[11px] inline-flex items-center gap-1 shadow-xs"
                          >
                            <Sparkles size={11} /> AI Patch
                          </KokonutSpringButton>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] text-text-muted truncate">{d.excerpt}</p>
                      <p className="text-[11px] text-success-defensive font-medium">Action: {d.recommended_action}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
                Click <strong>Hunt IOCs</strong> to scan logs for brute-force spikes, SQLi/XSS probes, and scanner signatures.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PHISHING & URL GUARD */}
      {activeTab === 'url_guard' && (
        <div className="bento-card space-y-4 max-w-3xl">
          <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
            <Globe size={16} className="text-primary" />
            Phishing & Malicious URL Inspector
          </h2>
          <form onSubmit={handleCheckUrl} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://secure-paypal-login.xyz/verify"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
            />
            <KokonutSpringButton
              type="submit"
              disabled={isCheckingUrl}
              className="px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              {isCheckingUrl ? <RefreshCw size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              Inspect URL
            </KokonutSpringButton>
          </form>

          {urlResult && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-on-surface uppercase">
                  Verdict: {urlResult.category}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  urlResult.is_malicious ? 'bg-error-container text-danger-offensive' : 'bg-success-defensive/10 text-success-defensive'
                }`}>
                  Risk Score: {urlResult.risk_score}/100
                </span>
              </div>
              <ul className="space-y-1 text-xs text-text-secondary list-disc list-inside">
                {urlResult.reasons?.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </motion.div>
          )}
        </div>
      )}

      {/* TAB 3: HARDENING & MIDDLEWARE */}
      {activeTab === 'hardening' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bento-card space-y-3">
            <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
              <CheckCircle2 size={16} className="text-success-defensive" />
              Blue Team Hardening Checklist ({completedCount}/{HARDENING_CHECKLIST.length})
            </h2>
            <div className="space-y-2">
              {HARDENING_CHECKLIST.map((item) => {
                const checked = !!checkedItems[item.id]
                return (
                  <label
                    key={item.id}
                    className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                      checked
                        ? 'bg-success-defensive/5 border-success-defensive/30'
                        : 'bg-surface-container-low border-outline-variant hover:border-primary/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleChecklist(item.id)}
                      className="mt-0.5 w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-on-surface block">{item.title}</span>
                      <span className="text-[11px] text-text-muted">{item.desc}</span>
                    </div>
                  </label>
                )
              })}
            </div>
          </div>

          <div className="lg:col-span-6 bento-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Server size={16} className="text-primary" />
                Security Headers Middleware Generator
              </h2>
              <KokonutSelect
                value={stack}
                onChange={(val) => {
                  setStack(val)
                  handleGenerateConfig(val)
                }}
                className="w-36"
                options={[
                  { value: 'fastapi', label: 'FastAPI' },
                  { value: 'nginx', label: 'Nginx' },
                  { value: 'express', label: 'Express.js' },
                ]}
              />
            </div>

            <div className="relative">
              <pre className="p-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant text-[11px] font-mono text-on-surface overflow-x-auto leading-relaxed">
                {hardeningSnippet || 'Select a stack to generate defensive security headers...'}
              </pre>
              {hardeningSnippet && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(hardeningSnippet)
                    setCopiedConfig(true)
                    setTimeout(() => setCopiedConfig(false), 2000)
                  }}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-accent-soft text-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedConfig ? <Check size={13} /> : <Copy size={13} />}
                  {copiedConfig ? 'Copied!' : 'Copy Middleware'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: INCIDENT RESPONSE PLAYBOOKS */}
      {activeTab === 'playbooks' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {IR_PLAYBOOKS.map((pb) => (
            <div key={pb.id} className="bento-card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-danger-offensive" />
                  {pb.title}
                </h3>
                <span className="px-2 py-0.5 rounded bg-error-container text-danger-offensive text-[10px] font-bold">
                  {pb.severity}
                </span>
              </div>
              <ol className="space-y-2 text-xs text-text-secondary list-decimal list-inside">
                {pb.steps.map((s, idx) => (
                  <li key={idx} className="leading-relaxed">{s}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <AIPatchModal
        isOpen={!!patchFinding}
        onClose={() => setPatchFinding(null)}
        finding={patchFinding}
      />
    </main>
  )
}
