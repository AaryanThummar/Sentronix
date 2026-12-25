import React, { useState, useEffect } from 'react'
import { Upload, FileSearch, ShieldAlert, CheckCircle2, AlertTriangle, Globe, Cpu, RefreshCw, Server, Search } from 'lucide-react'
import { API_BASE_URL, apiFetch } from '../apiConfig'
import KokonutSelect from '../components/kokonut/KokonutSelect'
import { getActiveProject } from '../tenantSession'

export default function ScansPage() {
  // Sub-navigation tab state: 'nmap' | 'osint' | 'footprinting' | 'files'
  const [activeTab, setActiveTab] = useState('nmap')

  // Separate Nmap, OSINT & Footprinting States
  const [projectsList, setProjectsList] = useState([])
  const [reconProjectId, setReconProjectId] = useState('')
  const [reconUrl, setReconUrl] = useState('http://127.0.0.1:8000')
  const [runningMode, setRunningMode] = useState(null) // 'nmap' | 'osint' | 'footprinting' | null
  const [nmapResult, setNmapResult] = useState(null)
  const [nmapFilter, setNmapFilter] = useState('all') // 'all' | 'open'
  const [osintResult, setOsintResult] = useState(null)
  const [footprintResult, setFootprintResult] = useState(null)
  const [reconError, setReconError] = useState(null)

  useEffect(() => {
    apiFetch('/api/v1/projects')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setProjectsList(list)
          const active = getActiveProject()
          const matched = active ? list.find((p) => p.id === active.id) : list[0]
          if (matched) {
            setReconProjectId(String(matched.id))
            if (matched.folder_path?.startsWith('http')) {
              setReconUrl(matched.folder_path)
            }
          }
        }
      })
      .catch(() => {})
  }, [])

  const handleRunMode = async (mode) => {
    if (!reconUrl.trim() || runningMode) return
    setRunningMode(mode)
    setReconError(null)
    try {
      const proj = projectsList.find((p) => String(p.id) === String(reconProjectId))
      const headers = {
        'Content-Type': 'application/json',
        ...(proj?.workspace_id ? { 'X-Tenant-ID': proj.workspace_id } : {}),
      }
      const res = await apiFetch('/api/v1/projects/recon-scan', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: reconUrl.trim(), mode }),
      })
      if (res.ok) {
        const data = await res.json()
        if (mode === 'nmap') setNmapResult(data)
        else if (mode === 'osint') setOsintResult(data)
        else if (mode === 'footprinting') setFootprintResult(data)
      } else {
        const err = await res.json().catch(() => ({}))
        setReconError(err.detail || `${mode.toUpperCase()} scan failed (${res.status})`)
      }
    } catch {
      setReconError(`Failed to run ${mode.toUpperCase()} scan.`)
    } finally {
      setRunningMode(null)
    }
  }

  // Steganography States
  const [stegFile, setStegFile] = useState(null)
  const [isStegUploading, setIsStegUploading] = useState(false)
  const [stegResult, setStegResult] = useState(null)
  const [stegError, setStegError] = useState(null)

  // Malware Scanner States
  const [threatFile, setThreatFile] = useState(null)
  const [isThreatUploading, setIsThreatUploading] = useState(false)
  const [threatResult, setThreatResult] = useState(null)
  const [threatError, setThreatError] = useState(null)

  // Steganography Handlers
  const handleStegChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setStegFile(e.target.files[0])
      setStegResult(null)
      setStegError(null)
    }
  }

  const handleStegUpload = async () => {
    if (!stegFile) return
    setIsStegUploading(true)
    setStegError(null)

    const formData = new FormData()
    formData.append('file', stegFile)

    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/steg/analyze`, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error("Upload failed")
      const data = await response.json()
      setStegResult(data)
    } catch (err) {
      setStegError("Failed to connect to steganography analyzer.")
    } finally {
      setIsStegUploading(false)
    }
  }

  // Malware Scanner Handlers
  const handleThreatChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setThreatFile(e.target.files[0])
      setThreatResult(null)
      setThreatError(null)
    }
  }

  const handleThreatUpload = async () => {
    if (!threatFile) return
    setIsThreatUploading(true)
    setThreatError(null)
    setThreatResult(null)

    const formData = new FormData()
    formData.append('file', threatFile)

    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/defense/scan`, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error("Upload failed")
      const data = await response.json()
      setThreatResult(data)
    } catch (err) {
      setThreatError("Failed to connect to malware scanner.")
    } finally {
      setIsThreatUploading(false)
    }
  }

  return (
    <main className="w-full max-w-full p-3 sm:p-5 md:p-6 lg:p-8 flex-1 overflow-y-auto overflow-x-hidden space-y-6">
      <div className="w-full max-w-[98%] xl:max-w-[95%] 2xl:max-w-[92%] mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface">Scans & Workers</h1>
            <p className="font-body-md text-body-md text-text-muted mt-1">
              Dedicated scanners for Nmap, OSINT (WHOIS & site:), High-Level Footprinting, Steganography, and Malware.
            </p>
          </div>
        </div>

        {/* Sub-Navigation Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant pb-3">
          {[
            { id: 'nmap', label: 'Nmap Scanner', Icon: Server },
            { id: 'osint', label: 'OSINT (WHOIS & site:)', Icon: Search },
            { id: 'footprinting', label: 'Footprinting & Wire', Icon: Cpu },
            { id: 'files', label: 'Steg & Malware', Icon: ShieldAlert },
          ].map(({ id, label, Icon }) => {
            const isActive = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                  isActive
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container-low text-text-secondary hover:text-on-surface hover:bg-surface-hover border border-outline-variant'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            )
          })}
        </div>

        {/* Target Bar & Individual Pages for Nmap / OSINT / Footprinting */}
        {activeTab !== 'files' && (
          <div className="bento-card space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2">
                    <Globe className="text-primary" size={20} />
                    {activeTab === 'nmap' && 'Nmap Network & Vulnerable Port Scanner'}
                    {activeTab === 'osint' && 'OSINT Intelligence (WHOIS, site: Search & Leaks)'}
                    {activeTab === 'footprinting' && 'High-Level Footprinting & Wireshark Inspection'}
                  </h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    {activeTab === 'nmap' && 'Scan open, filtered, and closed ports and identify vulnerable exposed services with fixes.'}
                    {activeTab === 'osint' && 'Query WHOIS registration, site: indexed URLs, and OSINT vulnerable data leaks.'}
                    {activeTab === 'footprinting' && 'Inspect ASN, PTR, TLS SANs, crt.sh subdomains, full DNS zone, HTTP headers, probes, and wire frames.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[240px_1fr_auto] gap-2.5 items-center">
                <KokonutSelect
                  value={reconProjectId}
                  onChange={(val) => {
                    setReconProjectId(val)
                    const p = projectsList.find((item) => String(item.id) === String(val))
                    if (p?.folder_path?.startsWith('http')) {
                      setReconUrl(p.folder_path)
                    }
                  }}
                  ariaLabel="Associate scan with project"
                  placeholder="Default Workspace"
                  options={projectsList.map((p) => ({
                    value: String(p.id),
                    label: `${p.folder_path?.startsWith('http') ? '[Live] ' : ''}${p.name}`,
                  }))}
                />
                <input
                  type="text"
                  required
                  value={reconUrl}
                  onChange={(e) => setReconUrl(e.target.value)}
                  placeholder="https://example.com or 127.0.0.1:8000"
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                />

                {activeTab === 'nmap' && (
                  <button
                    type="button"
                    onClick={() => handleRunMode('nmap')}
                    disabled={!!runningMode || !reconUrl.trim()}
                    className="px-5 py-2 rounded-xl bg-primary hover:bg-surface-tint text-on-primary text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {runningMode === 'nmap' ? <RefreshCw size={14} className="animate-spin" /> : <Server size={14} />}
                    {runningMode === 'nmap' ? 'Scanning Ports...' : 'Run Nmap Scan'}
                  </button>
                )}

                {activeTab === 'osint' && (
                  <button
                    type="button"
                    onClick={() => handleRunMode('osint')}
                    disabled={!!runningMode || !reconUrl.trim()}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {runningMode === 'osint' ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                    {runningMode === 'osint' ? 'Running OSINT...' : 'Run OSINT Scan'}
                  </button>
                )}

                {activeTab === 'footprinting' && (
                  <button
                    type="button"
                    onClick={() => handleRunMode('footprinting')}
                    disabled={!!runningMode || !reconUrl.trim()}
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {runningMode === 'footprinting' ? <RefreshCw size={14} className="animate-spin" /> : <Cpu size={14} />}
                    {runningMode === 'footprinting' ? 'Footprinting...' : 'Run Footprinting'}
                  </button>
                )}
              </div>
              {reconError && <p className="text-xs text-danger-offensive font-medium">{reconError}</p>}
            </div>

          {/* 1. NMAP PAGE */}
          {activeTab === 'nmap' && (nmapResult ? (
            <div className="space-y-3 pt-3 border-t border-outline-variant">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Server size={14} className="text-primary" />
                  Nmap Network Scan — {nmapResult.hostname} ({nmapResult.resolved_ip})
                </h4>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-[10px]">
                    <button
                      type="button"
                      onClick={() => setNmapFilter('all')}
                      className={`px-2 py-0.5 rounded font-semibold ${nmapFilter === 'all' ? 'bg-primary text-on-primary' : 'text-text-secondary'}`}
                    >
                      All Ports ({nmapResult.nmap?.ports?.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNmapFilter('open')}
                      className={`px-2 py-0.5 rounded font-semibold ${nmapFilter === 'open' ? 'bg-primary text-on-primary' : 'text-text-secondary'}`}
                    >
                      Open ({(nmapResult.nmap?.ports || []).filter(p => p.state === 'OPEN').length})
                    </button>
                  </div>
                  <span className="text-[11px] font-mono text-danger-offensive font-bold">
                    {nmapResult.nmap?.vulnerable_ports?.length || 0} Vulnerable
                  </span>
                </div>
              </div>
              <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-surface-container-low border-b border-outline-variant text-[10px] text-text-muted">
                      <tr>
                        <th className="p-2">Port</th>
                        <th className="p-2">State</th>
                        <th className="p-2">Service / Version</th>
                        <th className="p-2">Severity</th>
                        <th className="p-2">Vulnerability & Fix</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-[11px]">
                      {(() => {
                        const visiblePorts = (nmapResult.nmap?.ports || []).filter(
                          (p) => nmapFilter === 'all' || p.state === 'OPEN'
                        )
                        if (visiblePorts.length === 0) {
                          return <tr><td colSpan={5} className="p-4 text-center text-text-muted">No matching ports detected.</td></tr>
                        }
                        return visiblePorts.map((p, idx) => (
                          <tr key={idx} className={p.vulnerable ? 'bg-error-container/10' : ''}>
                            <td className="p-2 font-mono font-bold text-on-surface whitespace-nowrap">{p.port}/{p.protocol}</td>
                            <td className="p-2 font-mono text-[10px]">
                              <span className={`px-1.5 py-0.5 rounded font-bold ${
                                p.state === 'OPEN' ? 'bg-accent-soft text-primary' :
                                p.state === 'FILTERED' ? 'bg-amber-500/10 text-amber-500' :
                                'bg-surface-container-high text-text-muted'
                              }`}>
                                {p.state}
                              </span>
                            </td>
                            <td className="p-2 font-mono text-on-surface">{p.service} {p.version && p.version !== '-' ? `(${p.version})` : ''}</td>
                            <td className="p-2">
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                p.severity === 'CRITICAL' ? 'bg-red-500/15 text-red-500' :
                                p.severity === 'HIGH' ? 'bg-orange-500/15 text-orange-500' :
                                p.severity === 'MEDIUM' ? 'bg-amber-500/15 text-amber-500' :
                                p.severity === 'LOW' ? 'bg-emerald-500/15 text-emerald-500' :
                                'bg-surface-container-high text-text-muted'
                              }`}>
                                {p.severity}
                              </span>
                            </td>
                            <td className="p-2 text-[10px]">
                              <div className="font-semibold text-on-surface">{p.risk_reason}</div>
                              {p.vulnerable && <div className="text-success-defensive mt-0.5">Fix: {p.remediation}</div>}
                            </td>
                          </tr>
                        ))
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
              Enter a target above and click <strong>Run Nmap Scan</strong> to inspect open, filtered, and closed ports.
            </div>
          ))}

          {/* 2. OSINT PAGE */}
          {activeTab === 'osint' && (osintResult ? (
            <div className="space-y-3 pt-3 border-t border-outline-variant">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Search size={14} className="text-emerald-500" />
                  OSINT Intelligence (WHOIS, site: Search & Vulnerable Data) — {osintResult.hostname}
                </h4>
                <span className="text-[11px] font-mono text-danger-offensive font-bold">
                  {osintResult.osint?.vulnerable_data?.length || 0} Vulnerable Data Item(s)
                </span>
              </div>

              <div className="flex flex-col gap-4">
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                  <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                    <span>WHOIS Metadata</span>
                    <span className="font-mono text-[10px] text-text-muted">{osintResult.whois?.source}</span>
                  </div>
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                    <div><span className="text-text-muted block text-[10px]">Domain</span><span className="font-mono font-bold text-on-surface">{osintResult.whois?.domain}</span></div>
                    <div><span className="text-text-muted block text-[10px]">Registrar</span><span className="font-semibold text-on-surface">{osintResult.whois?.registrar}</span></div>
                    <div><span className="text-text-muted block text-[10px]">Created</span><span className="font-mono text-on-surface">{osintResult.whois?.created}</span></div>
                    <div><span className="text-text-muted block text-[10px]">Expires</span><span className="font-mono text-on-surface">{osintResult.whois?.expires}</span></div>
                  </div>
                </div>

                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                  <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                    <span>site: Search Results</span>
                    <span className="font-mono text-[10px] text-primary">{osintResult.osint?.site_search_urls?.length || 0} URLs</span>
                  </div>
                  <div className="divide-y divide-outline-variant max-h-72 overflow-y-auto text-[11px]">
                    {(osintResult.osint?.site_search_urls || []).length === 0 ? (
                      <div className="p-3 text-text-muted">No public site: indexed URLs returned.</div>
                    ) : (
                      osintResult.osint.site_search_urls.map((item, idx) => (
                        <div key={idx} className="p-2.5 space-y-0.5">
                          <div className="font-semibold text-on-surface">{item.title}</div>
                          <div className="font-mono text-[10px] text-primary break-all">{item.url}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                  <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                    <span>OSINT Vulnerable Data</span>
                    <span className="font-mono text-[10px] text-danger-offensive">{osintResult.osint?.vulnerable_data?.length || 0} Found</span>
                  </div>
                  <div className="divide-y divide-outline-variant max-h-80 overflow-y-auto">
                    {(osintResult.osint?.vulnerable_data || []).length === 0 ? (
                      <div className="p-3 text-xs text-success-defensive">No OSINT leaks or DNS/email gaps found.</div>
                    ) : (
                      osintResult.osint.vulnerable_data.map((vd, idx) => (
                        <div key={idx} className="p-3 text-[11px] space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-on-surface">{vd.type}</span>
                            <span className="text-[9px] font-bold text-danger-offensive shrink-0">{vd.severity}</span>
                          </div>
                          <div className="text-text-secondary text-[11px] break-all">{vd.detail}</div>
                          <div className="text-success-defensive text-[11px] font-mono">Fix: {vd.fix}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
              Enter a target above and click <strong>Run OSINT Scan</strong> to gather WHOIS metadata, <code>site:</code> indexed URLs, and vulnerable data leaks.
            </div>
          ))}

          {/* 3. FOOTPRINTING PAGE */}
          {activeTab === 'footprinting' && (footprintResult ? (
            <div className="space-y-4 pt-3 border-t border-outline-variant">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Cpu size={14} className="text-amber-500" />
                  High-Level Footprinting & Wireshark Frames — {footprintResult.hostname}
                </h4>
                <span className="text-[11px] font-mono text-text-muted">{footprintResult.resolved_ip}</span>
              </div>

              <div className="flex flex-col gap-4">
                {/* Zero-Hour First-Seen Timeline */}
                {footprintResult.footprint?.first_seen && (
                  <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest p-3.5 space-y-2.5 text-[11px]">
                    <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                      <span className="font-bold text-xs text-on-surface">Zero-Hour First-Seen Timeline (RDAP, CT Logs, Passive DNS &amp; URLhaus)</span>
                      {footprintResult.footprint.first_seen.domain_age_hours !== null && footprintResult.footprint.first_seen.domain_age_hours < 24 && (
                        <span className="px-2 py-0.5 rounded bg-error-container text-danger-offensive text-[10px] font-bold">
                          NEW DOMAIN ({footprintResult.footprint.first_seen.domain_age_hours}h old)
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div>
                        <span className="text-[10px] text-text-muted block">Registered On</span>
                        <span className="font-mono font-semibold text-on-surface">{footprintResult.footprint.first_seen.registered_on?.slice(0, 10) || 'Redacted / N/A'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-text-muted block">Domain Age</span>
                        <span className="font-mono font-semibold text-on-surface">
                          {footprintResult.footprint.first_seen.domain_age_hours !== null && footprintResult.footprint.first_seen.domain_age_hours !== undefined
                            ? (footprintResult.footprint.first_seen.domain_age_hours < 48
                                ? `${footprintResult.footprint.first_seen.domain_age_hours} hrs`
                                : `${Math.round(footprintResult.footprint.first_seen.domain_age_hours / 24)} days`)
                            : 'Unknown'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-text-muted block">Earliest CT Cert</span>
                        <span className="font-mono font-semibold text-on-surface">{footprintResult.footprint.first_seen.first_cert_on?.slice(0, 10) || 'None'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-text-muted block">Passive DNS First-Seen</span>
                        <span className="font-mono font-semibold text-on-surface">{footprintResult.footprint.first_seen.last_passive_dns_on?.slice(0, 10) || 'None'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-text-muted block">URLhaus Feed</span>
                        <span className={`font-bold ${footprintResult.footprint.first_seen.in_urlhaus ? 'text-danger-offensive' : 'text-success-defensive'}`}>
                          {footprintResult.footprint.first_seen.in_urlhaus ? 'FLAGGED' : 'Clean'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Network Infrastructure, ASN & Tech Stack */}
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest p-3.5 space-y-3 text-[11px]">
                  <div className="font-bold text-xs text-on-surface border-b border-outline-variant pb-2">
                    Infrastructure, ASN, Geolocation & Tech Stack
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div><span className="text-[10px] text-text-muted block">Reverse DNS (PTR)</span><span className="font-mono font-semibold text-on-surface break-all">{footprintResult.footprint?.ptr_hostname || '-'}</span></div>
                    <div><span className="text-[10px] text-text-muted block">ASN / ISP</span><span className="font-semibold text-on-surface">{footprintResult.footprint?.asn || '-'} • {footprintResult.footprint?.isp || '-'}</span></div>
                    <div><span className="text-[10px] text-text-muted block">Location</span><span className="font-semibold text-on-surface">{footprintResult.footprint?.city || '-'}, {footprintResult.footprint?.country || '-'}</span></div>
                    <div><span className="text-[10px] text-text-muted block">security.txt</span><span className="font-semibold text-on-surface">{footprintResult.footprint?.security_txt?.found ? 'Present' : 'Not Found'}</span></div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold block mb-1">Fingerprinted Tech Stack</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(footprintResult.osint?.technologies || []).length > 0 ? (
                        footprintResult.osint.technologies.map((tech) => (
                          <span key={tech} className="px-2 py-0.5 rounded bg-accent-soft text-primary text-[10px] font-semibold">{tech}</span>
                        ))
                      ) : (
                        <span className="text-text-muted">No explicit framework banners exposed</span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2 rounded bg-surface-container-low border border-outline-variant">
                      <span className="text-[10px] text-text-muted block">robots.txt</span>
                      <span className="font-bold text-on-surface">{footprintResult.osint?.robots_txt?.found ? `Found (${footprintResult.osint.robots_txt.disallow_count} Disallow)` : 'Not Found'}</span>
                      {footprintResult.osint?.robots_txt?.preview && (
                        <pre className="mt-1 text-[10px] font-mono text-text-secondary whitespace-pre-wrap max-h-20 overflow-y-auto">{footprintResult.osint.robots_txt.preview}</pre>
                      )}
                    </div>
                    <div className="p-2 rounded bg-surface-container-low border border-outline-variant">
                      <span className="text-[10px] text-text-muted block">sitemap.xml</span>
                      <span className="font-bold text-on-surface">{footprintResult.osint?.sitemap_xml?.found ? `Found (${footprintResult.osint.sitemap_xml.urls?.length || 0} URLs sampled)` : 'Not Found'}</span>
                    </div>
                  </div>
                </div>

                {/* SSL/TLS Certificate & Subdomains (crt.sh) */}
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest p-3.5 space-y-3 text-[11px]">
                  <div className="font-bold text-xs text-on-surface border-b border-outline-variant pb-2">
                    SSL / TLS Certificate & Subdomain Enumeration (crt.sh)
                  </div>
                  {footprintResult.footprint?.tls_cert?.enabled ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><span className="text-[10px] text-text-muted block">Subject CN</span><span className="font-mono font-bold text-on-surface">{footprintResult.footprint.tls_cert.subject}</span></div>
                      <div><span className="text-[10px] text-text-muted block">Issuer CA</span><span className="font-semibold text-on-surface">{footprintResult.footprint.tls_cert.issuer}</span></div>
                      <div><span className="text-[10px] text-text-muted block">Protocol / Cipher</span><span className="font-mono text-on-surface">{footprintResult.footprint.tls_cert.protocol} • {footprintResult.footprint.tls_cert.cipher}</span></div>
                      <div><span className="text-[10px] text-text-muted block">Expires</span><span className="font-mono text-on-surface">{footprintResult.footprint.tls_cert.valid_to}</span></div>
                    </div>
                  ) : (
                    <div className="text-text-muted">Target is plaintext HTTP (no TLS certificate).</div>
                  )}
                  {(footprintResult.footprint?.tls_cert?.sans || []).length > 0 && (
                    <div>
                      <span className="text-[10px] text-text-muted block mb-1">Certificate SANs ({footprintResult.footprint.tls_cert.sans.length})</span>
                      <div className="flex flex-wrap gap-1.5">
                        {footprintResult.footprint.tls_cert.sans.map((san) => (
                          <span key={san} className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant font-mono text-[10px] text-on-surface">{san}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] text-text-muted block mb-1">Discovered Subdomains ({footprintResult.footprint?.subdomains?.length || 0})</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(footprintResult.footprint?.subdomains || []).length > 0 ? (
                        footprintResult.footprint.subdomains.map((sub) => (
                          <span key={sub} className="px-2 py-0.5 rounded bg-accent-soft text-primary font-mono text-[10px]">{sub}</span>
                        ))
                      ) : (
                        <span className="text-text-muted">No CT log subdomains found (or local target).</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Full DNS Records */}
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest p-3.5 space-y-2 text-[11px]">
                  <div className="font-bold text-xs text-on-surface border-b border-outline-variant pb-2">
                    Full DNS Zone Footprint (A, AAAA, MX, NS, TXT, SOA, CAA, DMARC)
                  </div>
                  <div className="font-mono text-[10px] text-text-secondary break-all space-y-1">
                    {['A', 'AAAA', 'NS', 'MX', 'SOA', 'CAA', 'TXT', 'DMARC'].map((rtype) => (
                      <div key={rtype}>
                        <strong className="text-on-surface inline-block w-14">{rtype}:</strong>
                        {(footprintResult.dns_records?.[rtype] || []).join(' | ') || 'None'}
                      </div>
                    ))}
                  </div>
                </div>

                {/* HTTP Response Headers & Sensitive Endpoint Probes */}
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest p-3.5 space-y-3 text-[11px]">
                  <div className="font-bold text-xs text-on-surface border-b border-outline-variant pb-2">
                    HTTP Headers & Sensitive Path Probes
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(footprintResult.footprint?.probe_statuses || []).map((pr) => (
                      <span key={pr.path} className={`px-2 py-1 rounded border font-mono text-[10px] ${
                        pr.status === 200 ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 font-bold' :
                        'bg-surface-container-low border-outline-variant text-text-muted'
                      }`}>
                        {pr.path}: HTTP {pr.status || 'ERR'}
                      </span>
                    ))}
                  </div>
                  {Object.keys(footprintResult.footprint?.http_headers || {}).length > 0 && (
                    <div className="font-mono text-[10px] text-text-secondary break-all space-y-0.5 pt-2 border-t border-outline-variant">
                      {Object.entries(footprintResult.footprint.http_headers).map(([hk, hv]) => (
                        <div key={hk}><strong className="text-on-surface">{hk}:</strong> {hv}</div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Wireshark Frames */}
                <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                  <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                    <span>Wireshark / Protocol Handshake Frames</span>
                    <span className="font-mono text-[10px] text-text-muted">{footprintResult.wireshark?.engine}</span>
                  </div>
                  <div className="divide-y divide-outline-variant max-h-60 overflow-y-auto text-[11px]">
                    {(footprintResult.wireshark?.frames || []).map((fr) => (
                      <div key={fr.no} className="p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-primary mr-1.5">[{fr.protocol}]</span>
                          <span className="text-on-surface break-all">{fr.info}</span>
                        </div>
                        <span className="font-mono text-[10px] text-text-muted shrink-0">{fr.time_ms}ms</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
              Enter a target above and click <strong>Run Footprinting</strong> to inspect ASN, geolocation, TLS SANs, <code>crt.sh</code> subdomains, DNS zone, headers, and Wireshark frames.
            </div>
          ))}
        </div>
        )}

        {/* 4. STEGANOGRAPHY & MALWARE PAGE */}
        {activeTab === 'files' && (<>

        {/* 1. Steganography Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 mb-8 w-full">
          {/* Steg Scanner widget */}
          <div className="bento-card flex flex-col justify-between">
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-4">
                <FileSearch className="text-primary" size={24} />
                Steganography Analysis
              </h3>
              <p className="font-body-sm text-body-sm text-text-muted mb-6">
                Upload an image (JPG, PNG, GIF) to extract hidden payloads or appended binary data.
              </p>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-border-strong rounded-xl p-8 bg-surface-container-low hover:bg-surface-hover transition-colors">
              <Upload className="text-text-muted mb-4" size={32} />
              <input 
                type="file" 
                id="steg-upload" 
                className="hidden" 
                accept="image/png, image/jpeg, image/gif"
                onChange={handleStegChange}
              />
              <label 
                htmlFor="steg-upload"
                className="cursor-pointer bg-primary-container text-on-primary py-2 px-6 rounded-lg font-label-md text-label-md hover:bg-surface-tint transition-colors"
              >
                Select Image
              </label>
              {stegFile && <p className="mt-4 font-body-sm text-body-sm text-on-surface font-medium">{stegFile.name}</p>}
            </div>

            <button 
              onClick={handleStegUpload}
              disabled={!stegFile || isStegUploading}
              className="mt-6 w-full bg-primary text-on-primary py-2.5 rounded-lg font-label-md text-label-md hover:bg-surface-tint transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isStegUploading ? 'Extracting Payloads...' : 'Analyze Image for Payloads'}
            </button>
          </div>

          {/* Steg Results widget */}
          <div className="bento-card flex flex-col">
            <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-4">
              {stegResult ? <CheckCircle2 className="text-success-defensive" size={24} /> : <FileSearch className="text-text-muted" size={24} />}
              Steg Results
            </h3>

            <div className="flex-1 bg-surface-container-low rounded-xl border border-border-subtle p-4 overflow-y-auto max-h-[300px]">
              {stegError && <div className="text-danger-offensive font-body-sm text-body-sm">{stegError}</div>}
              {!stegResult && !stegError && (
                <div className="h-full flex items-center justify-center text-text-muted font-body-sm text-body-sm">
                  Waiting for image submission...
                </div>
              )}
              {stegResult && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b-[0.5px] border-border-strong">
                    <span className="font-label-md text-label-md text-text-secondary">File:</span>
                    <span className="font-body-sm text-body-sm text-on-surface font-medium truncate max-w-[200px]">{stegResult.filename}</span>
                  </div>
                  <div className="flex justify-between items-center pb-2 border-b-[0.5px] border-border-strong">
                    <span className="font-label-md text-label-md text-text-secondary">Findings:</span>
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${stegResult.findings && stegResult.findings.includes("[!] ALERT") ? 'bg-error-container text-danger-offensive' : 'bg-success-defensive/10 text-success-defensive'}`}>
                      {stegResult.findings && stegResult.findings.includes("[!] ALERT") ? 'ALERT TRIGGERED' : 'CLEAN'}
                    </span>
                  </div>
                  <div className="pt-2">
                    <pre className="bg-inverse-surface text-on-secondary p-3 rounded-lg font-mono text-[11px] whitespace-pre-wrap overflow-x-auto">
                      {stegResult.findings}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2. Malware Scanner Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 w-full">
          {/* Malware Scanner Card */}
          <div className="bento-card flex flex-col justify-between">
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-4">
                <ShieldAlert className="text-danger-offensive" size={24} />
                File Malware Scanner
              </h3>
              <p className="font-body-sm text-body-sm text-text-muted mb-6">
                Upload files (scripts, code files, texts) to scan for reverse shells, command injection vectors, and backdoors.
              </p>
            </div>

            <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-border-strong rounded-xl p-8 bg-surface-container-low hover:bg-surface-hover transition-colors">
              <Upload className="text-text-muted mb-4" size={32} />
              <input 
                type="file" 
                id="threat-upload" 
                className="hidden" 
                onChange={handleThreatChange}
              />
              <label 
                htmlFor="threat-upload"
                className="cursor-pointer bg-primary-container text-on-primary py-2 px-6 rounded-lg font-label-md text-label-md hover:bg-surface-tint transition-colors"
              >
                Select Code File
              </label>
              {threatFile && <p className="mt-4 font-body-sm text-body-sm text-on-surface font-medium">{threatFile.name}</p>}
            </div>

            <button 
              onClick={handleThreatUpload}
              disabled={!threatFile || isThreatUploading}
              className={`mt-4 w-full py-3 rounded-lg font-label-md text-label-md text-on-primary flex items-center justify-center gap-2 transition-colors ${!threatFile || isThreatUploading ? 'bg-surface-variant text-text-muted cursor-not-allowed' : 'bg-danger-offensive hover:opacity-90'}`}
            >
              {isThreatUploading ? 'Scanning...' : 'Run Malware Scan'}
            </button>
          </div>

          {/* Malware Scan Results */}
          <div className="bento-card flex flex-col">
            <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2 mb-4">
              {threatResult ? <CheckCircle2 className="text-success-defensive" size={24} /> : <ShieldAlert className="text-text-muted" size={24} />}
              Malware Scan Results
            </h3>

            <div className="flex-1 bg-surface-container-low rounded-xl border border-border-subtle p-4 overflow-y-auto max-h-[300px]">
              {threatError && <div className="text-danger-offensive font-body-sm text-body-sm">{threatError}</div>}
              {!threatResult && !threatError && (
                <div className="h-full flex items-center justify-center text-text-muted font-body-sm text-body-sm">
                  Waiting for threat scan submission...
                </div>
              )}
              {threatResult && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b-[0.5px] border-border-strong">
                    <span className="font-label-md text-label-md text-text-secondary">File Name:</span>
                    <span className="font-body-sm text-body-sm text-on-surface font-medium truncate max-w-[200px]">{threatResult.filename}</span>
                  </div>
                  <div className="flex justify-between items-center pb-2 border-b-[0.5px] border-border-strong">
                    <span className="font-label-md text-label-md text-text-secondary">Scan Status:</span>
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${threatResult.status === 'malicious' ? 'bg-error-container text-danger-offensive' : 'bg-success-defensive/10 text-success-defensive'}`}>
                      {threatResult.status === 'malicious' ? 'SUSPICIOUS' : 'CLEAN'}
                    </span>
                  </div>

                  {threatResult.status === 'clean' ? (
                    <div className="flex items-center gap-2 p-3 bg-success-defensive/10 text-success-defensive rounded-lg font-body-sm text-body-sm">
                      <CheckCircle2 size={18} /> No malicious signatures or reverse shell hooks found.
                    </div>
                  ) : (
                    <div className="space-y-3 pt-2">
                      <span className="font-label-md text-label-md text-text-secondary block">Detections ({threatResult.findings_count}):</span>
                      {threatResult.findings.map((f, i) => (
                        <div key={i} className="p-3 bg-error-container/20 border border-error-container rounded-lg space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="font-label-md text-label-md text-danger-offensive font-semibold flex items-center gap-1">
                              <AlertTriangle size={14} /> {f.title}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-error-container text-danger-offensive uppercase">{f.severity}</span>
                          </div>
                          <p className="font-body-sm text-body-sm text-on-surface text-[12px]">{f.description}</p>
                          <span className="text-[10px] text-text-secondary bg-surface-container-high px-1 rounded">{f.cwe}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        </>)}

      </div>
    </main>
  )
}
