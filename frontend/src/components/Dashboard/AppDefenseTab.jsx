import React, { useState, useEffect } from 'react'
import { Play, ShieldAlert, Code, Link, Archive, RefreshCw, X, FileText, ChevronRight, Wand2 } from 'lucide-react'
import { apiFetch } from '../../apiConfig'
import { setActiveProject } from '../../tenantSession'
import KokonutSelect from '../kokonut/KokonutSelect'

export default function AppDefenseTab({ onOpenPatch }) {
  const [sastPath, setSastPath] = useState('./backend')
  const [sastPreset, setSastPreset] = useState('./backend')
  const [dastUrl, setDastUrl] = useState(() => 
    typeof window !== 'undefined' && window.location.hostname !== 'localhost' 
      ? window.location.origin 
      : 'http://localhost:8000'
  )
  const [dastType, setDastType] = useState('nuclei')
  const [scaPath, setScaPath] = useState('.')
  const [scaPreset, setScaPreset] = useState('.')

  const [scanStatus, setScanStatus] = useState({
    sast: { state: 'Idle', scanId: null, error: null },
    dast: { state: 'Idle', scanId: null, error: null },
    sca: { state: 'Idle', scanId: null, error: null }
  })

  const [findings, setFindings] = useState([])
  const [selectedFinding, setSelectedFinding] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [stats, setStats] = useState({ total_scans: 0, critical_high_count: 0, medium_low_count: 0, total_findings: 0 })

  const fetchAppData = async () => {
    try {
      const statsRes = await apiFetch('/api/v1/defense/app/stats')
      if (statsRes.ok) setStats(await statsRes.json())
      const findingsRes = await apiFetch('/api/v1/defense/app/findings')
      if (findingsRes.ok) setFindings(await findingsRes.json())
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    fetchAppData()
    const interval = setInterval(fetchAppData, 10000)
    return () => clearInterval(interval)
  }, [])

  // Start SAST Scan
  const startSast = async () => {
    setScanStatus(prev => ({ ...prev, sast: { state: 'Queued', scanId: null, error: null } }))
    try {
      const res = await apiFetch('/api/v1/defense/app/sast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_path: sastPath })
      })
      if (!res.ok) throw new Error("Trigger failed")
      const data = await res.json()
      setScanStatus(prev => ({ ...prev, sast: { state: 'Scanning', scanId: data.scan_id, error: null } }))
      
      // Poll results
      pollResults(data.scan_id, 'sast')
    } catch (err) {
      setScanStatus(prev => ({ ...prev, sast: { state: 'Failed', scanId: null, error: err.message } }))
    }
  }

  // Start DAST Scan (auto-creates/selects isolated Live Link project & separate report)
  const startDast = async () => {
    setScanStatus(prev => ({ ...prev, dast: { state: 'Queued', scanId: null, error: null } }))
    try {
      let liveProject = null
      if (dastUrl && dastUrl.trim()) {
        try {
          const projRes = await apiFetch('/api/v1/projects/live-link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: dastUrl.trim() })
          })
          if (projRes.ok) {
            const projData = await projRes.json()
            if (projData.project) {
              liveProject = projData.project
              setActiveProject(liveProject)
            }
          }
        } catch {
          // fallback to current workspace if live-link creation fails
        }
      }

      const customHeaders = liveProject?.workspace_id
        ? { 'Content-Type': 'application/json', 'X-Tenant-ID': liveProject.workspace_id }
        : { 'Content-Type': 'application/json' }

      const res = await apiFetch('/api/v1/defense/app/dast', {
        method: 'POST',
        headers: customHeaders,
        body: JSON.stringify({ target_url: dastUrl, scan_type: dastType })
      })
      if (!res.ok) throw new Error("Trigger failed")
      const data = await res.json()
      setScanStatus(prev => ({ ...prev, dast: { state: 'Scanning', scanId: data.scan_id, error: null } }))

      // Poll results and save separate report for the live link project
      pollResults(data.scan_id, 'dast', liveProject)
    } catch (err) {
      setScanStatus(prev => ({ ...prev, dast: { state: 'Failed', scanId: null, error: err.message } }))
    }
  }

  // Start SCA Scan
  const startSca = async () => {
    setScanStatus(prev => ({ ...prev, sca: { state: 'Queued', scanId: null, error: null } }))
    try {
      const res = await apiFetch('/api/v1/defense/app/sca', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_path: scaPath })
      })
      if (!res.ok) throw new Error("Trigger failed")
      const data = await res.json()
      setScanStatus(prev => ({ ...prev, sca: { state: 'Scanning', scanId: data.scan_id, error: null } }))
      
      // Poll results
      pollResults(data.scan_id, 'sca')
    } catch (err) {
      setScanStatus(prev => ({ ...prev, sca: { state: 'Failed', scanId: null, error: err.message } }))
    }
  }

  // Helper to archive a separate DAST report for a Live Link project
  const saveLiveLinkReport = (proj, scanFindings) => {
    if (!proj?.workspace_id) return
    try {
      const sevOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 }
      const getFix = (f) => {
        if (f.remediation) return f.remediation
        const t = `${f.title || f.vulnerability_title || ''} ${f.cwe || f.cwe_id || ''} ${f.description || ''}`.toLowerCase()
        if (t.includes('csrf') || t.includes('352')) return 'Enforce anti-CSRF tokens and set SameSite=Lax/Strict, HttpOnly, and Secure flags on session cookies.'
        if (t.includes('cors') || t.includes('942')) return 'Replace wildcard Access-Control-Allow-Origin with an explicit allowlist of trusted origins.'
        if (t.includes('x-frame') || t.includes('1021') || t.includes('clickjack')) return "Set X-Frame-Options: DENY and Content-Security-Policy: frame-ancestors 'self'."
        if (t.includes('.git') || t.includes('538')) return 'Block public web access to .git and hidden metadata directories in server config.'
        if (t.includes('tls') || t.includes('ssl') || t.includes('https')) return 'Enforce HTTPS with TLS 1.2/1.3 and valid CA-signed certificates.'
        if (t.includes('header') || t.includes('csp') || t.includes('hsts') || t.includes('693')) return 'Configure Strict-Transport-Security, Content-Security-Policy, and X-Content-Type-Options: nosniff headers.'
        return 'Apply vendor security patch, validate untrusted inputs, harden server headers, and re-scan.'
      }
      const sortedFindings = [...(scanFindings || [])]
        .map((f) => ({
          ...f,
          severity: (f.severity || 'INFO').toUpperCase(),
          remediation: getFix(f),
        }))
        .sort((a, b) => (sevOrder[a.severity] ?? 4) - (sevOrder[b.severity] ?? 4))

      const key = `sentronix_reports_history_${proj.workspace_id}`
      const existing = JSON.parse(localStorage.getItem(key) || '[]')
      const crit = sortedFindings.filter(f => f.severity === 'CRITICAL').length
      const high = sortedFindings.filter(f => f.severity === 'HIGH').length
      const grade = crit > 0 ? 'D' : high > 0 ? 'C' : 'A'
      const gradeLabel = crit > 0 ? 'High Risk' : high > 0 ? 'Medium Risk' : 'Hardened'
      const newRep = {
        id: `REP-${new Date().getFullYear()}-${String(existing.length + 1).padStart(3, '0')}`,
        name: `DAST Live Link Audit (${proj.name})`,
        projectName: proj.name,
        projectPath: proj.folder_path,
        isLiveLink: true,
        workspaceId: proj.workspace_id,
        type: 'TECHNICAL',
        scope: 'dast',
        date: new Date().toLocaleString(),
        author: `${dastType.toUpperCase()} DAST Engine`,
        findingsCount: sortedFindings.length,
        findings: sortedFindings,
        criticalCount: crit,
        grade,
        gradeLabel,
        complianceScore: grade === 'A' ? '98%' : grade === 'B' ? '94%' : '88%',
        summaryText: `[Target: ${proj.name} (${proj.folder_path})] Automated ${dastType.toUpperCase()} DAST security assessment identified ${sortedFindings.length} finding(s) with Grade ${grade} (${gradeLabel}).`,
        status: 'Ready',
        format: 'PDF / EXCEL / JSON',
      }
      localStorage.setItem(key, JSON.stringify([newRep, ...existing].slice(0, 30)))
    } catch {
      // ignore
    }
  }

  // Helper to simulate polling
  const pollResults = async (scanId, key, liveProject = null) => {
    let attempts = 0
    const maxAttempts = 5
    
    const interval = setInterval(async () => {
      attempts++
      try {
        const headers = liveProject?.workspace_id ? { 'X-Tenant-ID': liveProject.workspace_id } : {}
        const res = await apiFetch(`/api/v1/defense/app/results/${scanId}`, { headers })
        if (res.ok) {
          const data = await res.json()
          if (data.findings && data.findings.length > 0) {
            setFindings(prev => {
              // Deduplicate findings
              const filtered = prev.filter(f => !f.id.toString().startsWith(key))
              return [...data.findings, ...filtered]
            })
            if (key === 'dast' && liveProject) {
              saveLiveLinkReport(liveProject, data.findings)
            }
            setScanStatus(prev => ({ ...prev, [key]: { ...prev[key], state: 'Completed' } }))
            clearInterval(interval)
            fetchAppData()
            return
          }
        }
      } catch (e) {
        console.error("Polling error", e)
      }
      
      if (attempts >= maxAttempts) {
        if (key === 'dast' && liveProject) {
          saveLiveLinkReport(liveProject, [])
        }
        setScanStatus(prev => ({ ...prev, [key]: { ...prev[key], state: 'Completed' } }))
        clearInterval(interval)
        fetchAppData()
      }
    }, 1500)
  }

  // Real-time dynamic stats synchronized between backend telemetry and active scan findings
  const uniqueScansCount = new Set(findings.map(f => f.scan_id).filter(Boolean)).size;
  const criticalHighCount = findings.filter(f => f.severity === 'CRITICAL' || f.severity === 'HIGH').length;
  const mediumLowCount = findings.filter(f => f.severity === 'MEDIUM' || f.severity === 'LOW' || f.severity === 'INFO' || f.severity === 'WARNING').length;

  const displayTotalScans = Math.max(stats.total_scans || 0, uniqueScansCount);
  const displayCritHigh = Math.max(stats.critical_high_count || 0, criticalHighCount);
  const displayMedLow = Math.max(stats.medium_low_count || 0, mediumLowCount);
  const displayTotalFindings = Math.max(stats.total_findings || 0, findings.length);

  return (
    <div className="space-y-grid-gap relative">
      {/* 0. Live Statistics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full">
        <div className="bento-card bg-surface-container-low flex flex-col justify-center">
          <span className="font-label-md text-label-md text-text-secondary">Total Scans Run</span>
          <span className="font-headline-lg text-headline-lg text-on-surface">{displayTotalScans}</span>
        </div>
        <div className="bento-card bg-error-container/10 border border-error-container/20 flex flex-col justify-center">
          <span className="font-label-md text-label-md text-danger-offensive flex items-center gap-2"><ShieldAlert size={16}/> Critical & High Threats</span>
          <span className="font-headline-lg text-headline-lg text-danger-offensive">{displayCritHigh}</span>
        </div>
        <div className="bento-card bg-surface-container-low border border-border-subtle flex flex-col justify-center">
          <span className="font-label-md text-label-md text-text-secondary flex items-center gap-2">Medium & Low Threats</span>
          <span className="font-headline-lg text-headline-lg text-text-secondary">{displayMedLow}</span>
        </div>
        <div className="bento-card bg-surface-container-low flex flex-col justify-center">
          <span className="font-label-md text-label-md text-text-secondary">Total Active Findings</span>
          <span className="font-headline-lg text-headline-lg text-on-surface">{displayTotalFindings}</span>
        </div>
      </div>

      {/* 1. Controllers Row (Bento Style) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 w-full">
        
        {/* SAST Card */}
        <div className="bento-card flex flex-col justify-between">
          <div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-2">
              <Code size={20} className="text-primary" />
              Semgrep SAST
            </h3>
            <p className="font-body-sm text-body-sm text-text-muted mb-4">Static analysis for hardcoded secrets, injection vulnerabilities, and weak cryptography.</p>
          </div>
          <div className="space-y-3">
            <KokonutSelect
              value={sastPreset}
              onChange={(val) => {
                setSastPreset(val)
                if (val !== '__custom__') setSastPath(val)
              }}
              ariaLabel="Select Semgrep SAST target"
              options={[
                { value: './backend', label: 'Backend API (./backend)' },
                { value: './frontend', label: 'Frontend SPA (./frontend)' },
                { value: '.', label: 'Full Workspace Root (.)' },
                { value: './browser-extension', label: 'Browser Extension (./browser-extension)' },
                { value: '__custom__', label: 'Custom Path...' },
              ]}
            />
            {sastPreset === '__custom__' && (
              <input 
                type="text" 
                value={sastPath}
                onChange={(e) => setSastPath(e.target.value)}
                placeholder="Enter custom folder or file path (e.g. ./src)"
                className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
              />
            )}
            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${scanStatus.sast.state === 'Completed' ? 'bg-success-defensive/10 text-success-defensive' : scanStatus.sast.state === 'Scanning' ? 'bg-primary-container text-on-primary' : 'bg-surface-variant text-text-muted'}`}>
                {scanStatus.sast.state}
              </span>
              <button 
                onClick={startSast}
                disabled={scanStatus.sast.state === 'Scanning' || scanStatus.sast.state === 'Queued'}
                className="bg-primary text-on-primary px-4 py-1.5 rounded-lg font-label-md text-label-md hover:bg-surface-tint flex items-center gap-1.5 transition-colors"
              >
                <Play size={14} /> Scan
              </button>
            </div>
          </div>
        </div>

        {/* DAST Card */}
        <div className="bento-card flex flex-col justify-between">
          <div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-2">
              <Link size={20} className="text-secondary-fixed" />
              ZAP & Nuclei DAST
            </h3>
            <p className="font-body-sm text-body-sm text-text-muted mb-4">Dynamic web inspection scanning for exposed repos, outdated server headers, and web vulns.</p>
          </div>
          <div className="space-y-3">
            <div className="flex gap-2">
              <input 
                type="text" 
                value={dastUrl}
                onChange={(e) => setDastUrl(e.target.value)}
                placeholder="Target URL (e.g. http://localhost)"
                className="flex-1 bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
              />
              <KokonutSelect
                value={dastType}
                onChange={setDastType}
                ariaLabel="Select DAST scanner"
                className="w-36"
                options={[
                  { value: 'nuclei', label: 'Nuclei' },
                  { value: 'zap', label: 'OWASP ZAP' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${scanStatus.dast.state === 'Completed' ? 'bg-success-defensive/10 text-success-defensive' : scanStatus.dast.state === 'Scanning' ? 'bg-primary-container text-on-primary' : 'bg-surface-variant text-text-muted'}`}>
                {scanStatus.dast.state}
              </span>
              <button 
                onClick={startDast}
                disabled={scanStatus.dast.state === 'Scanning' || scanStatus.dast.state === 'Queued'}
                className="bg-primary text-on-primary px-4 py-1.5 rounded-lg font-label-md text-label-md hover:bg-surface-tint flex items-center gap-1.5 transition-colors"
              >
                <Play size={14} /> Scan
              </button>
            </div>
          </div>
        </div>

        {/* SCA Card */}
        <div className="bento-card flex flex-col justify-between">
          <div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-2">
              <Archive size={20} className="text-success-defensive" />
              Trivy Dependency SCA
            </h3>
            <p className="font-body-sm text-body-sm text-text-muted mb-4">Software composition analysis scanning for vulnerable third-party modules and CVE references.</p>
          </div>
          <div className="space-y-3">
            <KokonutSelect
              value={scaPreset}
              onChange={(val) => {
                setScaPreset(val)
                if (val !== '__custom__') setScaPath(val)
              }}
              ariaLabel="Select Trivy SCA target"
              options={[
                { value: '.', label: 'Full Workspace Root (.)' },
                { value: './backend/requirements.txt', label: 'Python Dependencies (./backend/requirements.txt)' },
                { value: './frontend/package.json', label: 'Node Dependencies (./frontend/package.json)' },
                { value: './backend', label: 'Backend Directory (./backend)' },
                { value: './frontend', label: 'Frontend Directory (./frontend)' },
                { value: '__custom__', label: 'Custom Path...' },
              ]}
            />
            {scaPreset === '__custom__' && (
              <input 
                type="text" 
                value={scaPath}
                onChange={(e) => setScaPath(e.target.value)}
                placeholder="Enter custom package or folder path (e.g. ./package-lock.json)"
                className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
              />
            )}
            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${scanStatus.sca.state === 'Completed' ? 'bg-success-defensive/10 text-success-defensive' : scanStatus.sca.state === 'Scanning' ? 'bg-primary-container text-on-primary' : 'bg-surface-variant text-text-muted'}`}>
                {scanStatus.sca.state}
              </span>
              <button 
                onClick={startSca}
                disabled={scanStatus.sca.state === 'Scanning' || scanStatus.sca.state === 'Queued'}
                className="bg-primary text-on-primary px-4 py-1.5 rounded-lg font-label-md text-label-md hover:bg-surface-tint flex items-center gap-1.5 transition-colors"
              >
                <Play size={14} /> Scan
              </button>
            </div>
          </div>
        </div>

      </div>

      {/* 2. Vulnerability Findings Table */}
      <div className="bento-card overflow-hidden flex flex-col">
        <h3 className="font-headline-sm text-headline-sm text-on-surface mb-4">Application Security Findings</h3>
        <div className="overflow-x-auto overflow-y-auto max-h-[360px] w-full pr-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface z-10 shadow-sm">
              <tr className="border-b border-border-strong bg-surface">
                <th className="pb-3 pt-1 font-label-sm text-label-sm text-text-muted font-medium w-24 bg-surface">Severity</th>
                <th className="pb-3 pt-1 font-label-sm text-label-sm text-text-muted font-medium bg-surface">Vulnerability Title</th>
                <th className="pb-3 pt-1 font-label-sm text-label-sm text-text-muted font-medium bg-surface">Tool</th>
                <th className="pb-3 pt-1 font-label-sm text-label-sm text-text-muted font-medium bg-surface">Location</th>
                <th className="pb-3 pt-1 font-label-sm text-label-sm text-text-muted font-medium text-right bg-surface">Review</th>
              </tr>
            </thead>
            <tbody className="font-body-md text-body-md text-on-surface divide-y-[0.5px] divide-border-subtle">
              {findings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-text-muted">
                    No active scan findings loaded. Submit a scan target above to analyze vulnerabilities.
                  </td>
                </tr>
              ) : (
                findings.map((f, i) => (
                  <tr key={i} className="hover:bg-surface-hover transition-colors">
                    <td className="py-3">
                      {f.severity === 'CRITICAL' && <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-error-container text-danger-offensive">CRITICAL</span>}
                      {f.severity === 'HIGH' && <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-tertiary-fixed text-warning-mid">HIGH</span>}
                      {f.severity === 'WARNING' || f.severity === 'MEDIUM' ? <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-100 text-yellow-800">MEDIUM</span> : null}
                      {f.severity === 'LOW' || f.severity === 'INFO' ? <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-surface-variant text-text-secondary">LOW</span> : null}
                    </td>
                    <td className="py-3 pr-4 truncate max-w-[250px] font-medium">
                      {f.title}
                      <span className="block text-[10px] text-text-secondary font-mono">{f.cwe}</span>
                    </td>
                    <td className="py-3 font-label-md text-label-md text-text-secondary">{f.tool}</td>
                    <td className="py-3 font-label-md text-label-md text-text-secondary truncate max-w-[200px]">{f.location}</td>
                    <td className="py-3 text-right">
                      <button 
                        onClick={() => { setSelectedFinding(f); setDrawerOpen(true) }}
                        className="font-label-md text-label-md text-primary hover:text-primary-container flex items-center justify-end gap-1 w-full"
                      >
                        Details <ChevronRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Sliding Findings Detail Drawer */}
      {drawerOpen && selectedFinding && (
        <div className="fixed inset-y-0 right-0 w-full sm:w-[85%] md:w-[420px] max-w-full bg-surface shadow-2xl z-[100] flex flex-col border-l border-border-strong animate-slide-in">
          <div className="p-4 border-b border-border-strong flex justify-between items-center bg-surface-container-high">
            <div>
              <h4 className="font-headline-sm text-headline-sm text-on-surface">Vulnerability Details</h4>
              <span className="text-[10px] text-text-secondary font-mono bg-surface-container-low px-1.5 py-0.5 rounded">{selectedFinding.cwe}</span>
            </div>
            <button 
              onClick={() => setDrawerOpen(false)}
              className="p-1 hover:bg-surface-container rounded-full text-text-secondary"
            >
              <X size={20} />
            </button>
          </div>
          
          <div className="flex-1 p-6 space-y-6 overflow-y-auto">
            <div>
              <span className="font-label-sm text-label-sm text-text-secondary block mb-1">Title</span>
              <p className="font-body-md text-body-md text-on-surface font-semibold">{selectedFinding.title}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="font-label-sm text-label-sm text-text-secondary block mb-1">Source Scanner</span>
                <p className="font-body-sm text-body-sm text-on-surface font-medium">{selectedFinding.tool}</p>
              </div>
              <div>
                <span className="font-label-sm text-label-sm text-text-secondary block mb-1">Severity Rating</span>
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${selectedFinding.severity === 'CRITICAL' ? 'bg-error-container text-danger-offensive' : selectedFinding.severity === 'HIGH' ? 'bg-tertiary-fixed text-warning-mid' : 'bg-surface-variant text-text-secondary'}`}>
                  {selectedFinding.severity}
                </span>
              </div>
            </div>

            <div>
              <span className="font-label-sm text-label-sm text-text-secondary block mb-1">Vulnerable Location</span>
              <code className="bg-surface-container-low p-2 rounded block font-mono text-xs break-all text-on-surface border border-border-subtle">{selectedFinding.location}</code>
            </div>

            <div>
              <span className="font-label-sm text-label-sm text-text-secondary block mb-1">Analysis & Impact</span>
              <p className="font-body-sm text-body-sm text-text-secondary leading-relaxed">{selectedFinding.description}</p>
            </div>

            {selectedFinding.payload && (
              <div>
                <span className="font-label-sm text-label-sm text-text-secondary block mb-2">Vulnerable Snippet / Payload</span>
                <pre className="bg-inverse-surface text-on-secondary p-3 rounded-lg font-mono text-[11px] whitespace-pre-wrap overflow-x-auto border border-border-strong">
                  {selectedFinding.payload}
                </pre>
              </div>
            )}

            {onOpenPatch && (
              <div className="pt-2 border-t border-border-strong">
                <button
                  onClick={() => {
                    onOpenPatch(selectedFinding);
                    setDrawerOpen(false);
                  }}
                  className="w-full py-2.5 px-4 bg-primary text-on-primary rounded-xl font-label-md text-label-md font-bold hover:bg-primary-container transition-all flex items-center justify-center gap-2 shadow-md"
                >
                  <Wand2 size={16} />
                  ✨ Generate AI Remediation Patch
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
