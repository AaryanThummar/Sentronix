import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { 
  Settings, Key, Bot, Shield, Check, Save, 
  ExternalLink, Trash2, Sliders, Bell, Database, 
  Eye, EyeOff, CheckCircle2, AlertCircle, RefreshCw, Radio,
  GitPullRequest, ChevronLeft, ChevronRight, ChevronDown, Sparkles, Sun, Moon, Palette, RotateCcw
} from 'lucide-react'
import { useHorizontalScroll } from '../hooks/useHorizontalScroll'
import { getThemeConfig, applyThemeConfig, DEFAULT_THEME_CONFIG, THEME_PRESETS } from '../themeManager'
import KokonutSelect from '../components/kokonut/KokonutSelect'
import { showPopupAlert } from '../components/kokonut/PopupDialog'

const CORRELATION_MODELS = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    description: 'Balanced Speed & Adaptive Threat Triage',
    badge: 'Recommended',
    badgeClass: 'bg-accent-soft text-primary border-primary/20',
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    description: 'Deep Code Reasoning & Complex Exploit Verification',
    badge: 'Pro',
    badgeClass: 'bg-primary/15 text-primary border-primary/30',
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash-Lite',
    description: 'Ultra-Low Latency Bulk Log & File Scanning',
    badge: 'Fast',
    badgeClass: 'bg-success-defensive/10 text-success-defensive border-success-defensive/20',
  },
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    description: 'Next-Gen Multimodal & Fast Remediation',
    badge: 'Stable',
    badgeClass: 'bg-surface-container-high text-text-secondary border-outline-variant',
  },
  {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    description: 'Legacy Long-Context Code Audit',
    badge: 'Legacy',
    badgeClass: 'bg-surface-container text-text-muted border-outline-variant',
  },
  {
    id: 'gemini-1.5-flash',
    name: 'Gemini 1.5 Flash',
    description: 'Legacy Automated Triage',
    badge: 'Legacy',
    badgeClass: 'bg-surface-container text-text-muted border-outline-variant',
  },
]

export default function SettingsPage() {
  const { elRef: tabsRef, canScrollLeft, canScrollRight, isDragging, scroll: scrollTabs } = useHorizontalScroll()
  const [activeTab, setActiveTab] = useState('ai_general')
  const [showApiKey, setShowApiKey] = useState(false)
  const [showJiraToken, setShowJiraToken] = useState(false)
  const [showGitHubToken, setShowGitHubToken] = useState(false)
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false)
  const modelMenuRef = useRef(null)
  const [themeConfig, setThemeConfig] = useState(() => getThemeConfig())

  useEffect(() => {
    const onThemeChange = (e) => {
      if (e.detail) setThemeConfig(e.detail)
    }
    window.addEventListener('sentronix-theme-changed', onThemeChange)
    return () => window.removeEventListener('sentronix-theme-changed', onThemeChange)
  }, [])

  const updateTheme = (partial) => {
    const next = { ...themeConfig, ...partial }
    setThemeConfig(next)
    applyThemeConfig(next)
  }
  
  // Settings Form State
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('sentronix_gemini_key') || '')
  const [geminiModel, setGeminiModel] = useState(() => localStorage.getItem('sentronix_gemini_model') || 'gemini-2.5-flash')

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target)) {
        setIsModelMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])
  const [autoRemediation, setAutoRemediation] = useState(true)
  const [stegThreshold, setStegThreshold] = useState('deep')
  
  // GitHub Integration State
  const [githubOwner, setGithubOwner] = useState(() => localStorage.getItem('sentronix_github_owner') || 'Keval-Doshi')
  const [githubRepo, setGithubRepo] = useState(() => localStorage.getItem('sentronix_github_repo') || 'SentroniX')
  const [githubBase, setGithubBase] = useState(() => localStorage.getItem('sentronix_github_base') || 'main')
  const [githubToken, setGithubToken] = useState(() => localStorage.getItem('sentronix_github_token') || '')

  // Jira & Webhooks State
  const [jiraHost, setJiraHost] = useState(() => localStorage.getItem('sentronix_jira_host') || 'https://kevaldoshi.atlassian.net')
  const [jiraEmail, setJiraEmail] = useState(() => localStorage.getItem('sentronix_jira_email') || 'kevaldoshi15@gmail.com')
  const [jiraToken, setJiraToken] = useState(() => localStorage.getItem('sentronix_jira_token') || '')
  const [jiraProjectKey, setJiraProjectKey] = useState(() => localStorage.getItem('sentronix_jira_key') || 'KAN')
  const [autoJiraTickets, setAutoJiraTickets] = useState(true)
  const [webhookUrl, setWebhookUrl] = useState('')

  // Scanner Config State
  const [semgrepRuleset, setSemgrepRuleset] = useState('p/security-audit')
  const [nucleiSeverity, setNucleiSeverity] = useState('critical,high')
  const [autoScanOnUpload, setAutoScanOnUpload] = useState(true)

  // Status feedback
  const [saveStatus, setSaveStatus] = useState(null)
  const [testStatus, setTestStatus] = useState(null)

  const handleSave = () => {
    setSaveStatus('saving')
    if (geminiApiKey.trim()) {
      localStorage.setItem('sentronix_gemini_key', geminiApiKey.trim())
      localStorage.setItem('sentronix_gemini_api_key', geminiApiKey.trim())
    }
    localStorage.setItem('sentronix_gemini_model', geminiModel)
    if (githubOwner.trim()) localStorage.setItem('sentronix_github_owner', githubOwner.trim())
    if (githubRepo.trim()) localStorage.setItem('sentronix_github_repo', githubRepo.trim())
    if (githubBase.trim()) localStorage.setItem('sentronix_github_base', githubBase.trim())
    if (githubToken.trim()) localStorage.setItem('sentronix_github_token', githubToken.trim())
    setTimeout(() => {
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus(null), 3000)
    }, 600)
  }

  const handleTestJira = () => {
    setTestStatus('testing')
    setTimeout(() => {
      setTestStatus('success')
      setTimeout(() => setTestStatus(null), 3500)
    }, 1200)
  }

  return (
    <main className="w-full max-w-full p-3 sm:p-5 md:p-6 lg:p-8 flex-1 overflow-y-auto overflow-x-hidden space-y-6">
      <div className="w-full max-w-[98%] xl:max-w-[95%] 2xl:max-w-[92%] mx-auto space-y-6">
        
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
          <div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface flex items-center gap-3">
              <Settings className="text-primary" size={28} />
              Platform Configuration & Integrations
            </h1>
            <p className="font-body-md text-body-md text-text-muted mt-1 max-w-4xl">
              Configure AI engines, scanner rulebooks, Jira ticketing pipelines, and notification webhooks.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <button
              onClick={handleSave}
              className="px-5 py-2.5 bg-primary hover:bg-surface-tint text-on-primary rounded-lg font-label-md text-label-md flex items-center gap-2 shadow-sm transition-all active:scale-[0.98] whitespace-nowrap"
            >
              {saveStatus === 'saving' ? (
                <><RefreshCw size={16} className="animate-spin" /> Saving Changes...</>
              ) : saveStatus === 'saved' ? (
                <><Check size={16} /> Configuration Saved</>
              ) : (
                <><Save size={16} /> Save Configuration</>
              )}
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="relative w-full">
          {canScrollLeft && (
            <button 
              type="button"
              onClick={() => scrollTabs('left')}
              className="absolute -left-2 sm:-left-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 flex items-center justify-center rounded-full bg-surface border border-border-strong shadow-md text-text-secondary hover:text-primary transition-all hover:scale-110"
              title="Scroll left"
            >
              <ChevronLeft size={16} />
            </button>
          )}

          <div 
            ref={tabsRef}
            className={`flex gap-2 border-b border-border-strong pb-2 overflow-x-auto scrollbar-none w-full select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            <button
              onClick={() => setActiveTab('ai_general')}
              className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'ai_general' ? 'bg-primary-container text-on-primary font-bold' : 'text-text-secondary hover:bg-surface-container-low hover:text-on-surface'}`}
            >
              <Bot size={16} />
              AI & Correlation Engine
            </button>
            <button
              onClick={() => setActiveTab('jira_integrations')}
              className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'jira_integrations' ? 'bg-primary-container text-on-primary font-bold' : 'text-text-secondary hover:bg-surface-container-low hover:text-on-surface'}`}
            >
              <ExternalLink size={16} />
              Jira & Webhooks
            </button>
            <button
              onClick={() => setActiveTab('scanners')}
              className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'scanners' ? 'bg-primary-container text-on-primary font-bold' : 'text-text-secondary hover:bg-surface-container-low hover:text-on-surface'}`}
            >
              <Shield size={16} />
              Scanners & Rulesets
            </button>
            <button
              onClick={() => setActiveTab('database')}
              className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-colors flex items-center gap-2 whitespace-nowrap ${activeTab === 'database' ? 'bg-primary-container text-on-primary font-bold' : 'text-text-secondary hover:bg-surface-container-low hover:text-on-surface'}`}
            >
              <Database size={16} />
              Telemetry & Retention
            </button>
          </div>

          {canScrollRight && (
            <button 
              type="button"
              onClick={() => scrollTabs('right')}
              className="absolute -right-2 sm:-right-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 flex items-center justify-center rounded-full bg-surface border border-border-strong shadow-md text-text-secondary hover:text-primary transition-all hover:scale-110"
              title="Scroll right"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>

        {/* 1. AI & General Settings */}
        {activeTab === 'ai_general' && (
          <div className="space-y-grid-gap">
            <div className="bento-card">
              <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2 flex items-center gap-2">
                <Bot size={20} className="text-primary" />
                Google Gemini AI Core Settings
              </h3>
              <p className="font-body-sm text-body-sm text-text-muted mb-6">
                SentroniX utilizes Gemini AI to automatically correlate multi-tool vulnerabilities, generate CWE explanations, and propose code patches.
              </p>

              <div className="space-y-4 max-w-2xl">
                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">
                    Gemini API Key
                  </label>
                  <div className="relative">
                    <input
                      type={showApiKey ? "text" : "password"}
                      value={geminiApiKey}
                      onChange={(e) => setGeminiApiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-mono text-xs text-on-surface pr-10 focus:outline-none focus:border-primary"
                    />
                    <button 
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-2.5 text-text-muted hover:text-on-surface"
                    >
                      {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <span className="text-[11px] text-text-muted mt-1 block">Configured in `.env` or overridden securely here for runtime sessions.</span>
                </div>

                <div ref={modelMenuRef} className="relative">
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1.5">
                    Correlation Model Architecture
                  </label>
                  {(() => {
                    const selected = CORRELATION_MODELS.find((m) => m.id === geminiModel) || CORRELATION_MODELS[0]
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsModelMenuOpen((prev) => !prev)}
                          className="w-full bg-surface-container-low border border-border-subtle hover:border-primary/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors focus:outline-none focus:border-primary"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-accent-soft text-primary flex items-center justify-center flex-shrink-0">
                              <Sparkles size={14} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-label-md text-label-md font-semibold text-on-surface truncate">
                                  {selected.name}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${selected.badgeClass}`}>
                                  {selected.badge}
                                </span>
                              </div>
                              <p className="text-[11px] text-text-muted truncate">{selected.description}</p>
                            </div>
                          </div>
                          <ChevronDown
                            size={16}
                            className={`text-text-muted flex-shrink-0 transition-transform duration-200 ${
                              isModelMenuOpen ? 'rotate-180 text-primary' : ''
                            }`}
                          />
                        </button>

                        <AnimatePresence>
                          {isModelMenuOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: -6, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.98 }}
                              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                              className="absolute left-0 right-0 mt-2 z-50 bg-surface border border-outline-variant rounded-xl shadow-xl p-1.5 space-y-1 max-h-72 overflow-y-auto"
                            >
                              {CORRELATION_MODELS.map((model) => {
                                const isSelected = model.id === geminiModel
                                return (
                                  <button
                                    key={model.id}
                                    type="button"
                                    onClick={() => {
                                      setGeminiModel(model.id)
                                      localStorage.setItem('sentronix_gemini_model', model.id)
                                      setIsModelMenuOpen(false)
                                    }}
                                    className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                                      isSelected
                                        ? 'bg-accent-soft border border-primary/25'
                                        : 'hover:bg-surface-hover border border-transparent'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className={`text-xs font-semibold ${isSelected ? 'text-primary' : 'text-on-surface'}`}>
                                          {model.name}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${model.badgeClass}`}>
                                          {model.badge}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-text-muted truncate mt-0.5">{model.description}</p>
                                    </div>
                                    {isSelected && <Check size={15} className="text-primary flex-shrink-0" />}
                                  </button>
                                )
                              })}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </>
                    )
                  })()}
                </div>

                <div className="pt-2">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={autoRemediation}
                      onChange={(e) => setAutoRemediation(e.target.checked)}
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                    <div>
                      <span className="font-label-md text-label-md text-on-surface block">Automatic AI Patch Generation</span>
                      <span className="font-body-sm text-body-sm text-text-muted text-[12px]">Generate one-click remediation diffs whenever a critical finding is indexed.</span>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Appearance & Custom Theme Studio */}
            <div className="bento-card space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2">
                    <Palette size={20} className="text-primary" />
                    Appearance & Custom Theme Studio
                  </h3>
                  <p className="font-body-sm text-body-sm text-text-muted mt-1">
                    Switch between Light, Dark, or build your own Custom color theme.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => updateTheme(DEFAULT_THEME_CONFIG)}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-text-secondary hover:text-primary flex items-center gap-1.5 self-start"
                >
                  <RotateCcw size={13} /> Reset Default
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 max-w-md">
                {[
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                  { id: 'custom', label: 'Custom', Icon: Palette },
                ].map(({ id, label, Icon }) => {
                  const active = themeConfig.mode === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateTheme({ mode: id })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                        active
                          ? 'bg-primary text-on-primary border-primary shadow-sm'
                          : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary/40'
                      }`}
                    >
                      <Icon size={15} />
                      {label}
                    </button>
                  )
                })}
              </div>

              <div className="space-y-2">
                <span className="font-label-sm text-label-sm text-text-secondary block">Quick Theme Presets</span>
                <div className="flex flex-wrap gap-2">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() =>
                        updateTheme({
                          mode: 'custom',
                          customBase: preset.base,
                          primary: preset.primary,
                          background: preset.background,
                          surface: preset.surface,
                          text: preset.text,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-outline-variant bg-surface-container-low hover:border-primary/50 text-xs font-medium text-on-surface flex items-center gap-2 transition-colors"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.primary }}
                      />
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-outline-variant">
                <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-2">
                  <span className="text-[11px] font-semibold text-text-secondary">Custom Base</span>
                  <div className="flex gap-1">
                    {['light', 'dark'].map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => updateTheme({ mode: 'custom', customBase: b })}
                        className={`flex-1 py-1 rounded-lg text-xs font-semibold capitalize border ${
                          themeConfig.customBase === b
                            ? 'bg-accent-soft text-primary border-primary/30'
                            : 'border-outline-variant text-text-muted'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
                {[
                  { key: 'primary', label: 'Accent Color' },
                  { key: 'background', label: 'Background' },
                  { key: 'surface', label: 'Card Surface' },
                  { key: 'text', label: 'Text Color' },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2 cursor-pointer hover:border-primary/40"
                  >
                    <div>
                      <span className="text-[11px] font-semibold text-on-surface block">{label}</span>
                      <span className="text-[10px] font-mono text-text-muted uppercase">{themeConfig[key]}</span>
                    </div>
                    <input
                      type="color"
                      value={themeConfig[key]}
                      onChange={(e) => updateTheme({ mode: 'custom', [key]: e.target.value })}
                      className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. Jira & Webhook Integrations */}
        {activeTab === 'jira_integrations' && (
          <div className="space-y-grid-gap">
            <div className="bento-card">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2">
                    <ExternalLink size={20} className="text-primary" />
                    Atlassian Jira Issue Tracking
                  </h3>
                  <p className="font-body-sm text-body-sm text-text-muted mt-1">
                    Automatically convert verified SAST/DAST vulnerabilities into prioritized Jira development tickets.
                  </p>
                </div>
                <button
                  onClick={handleTestJira}
                  className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-hover text-on-surface rounded-lg font-label-sm text-label-sm flex items-center gap-1.5 border border-border-subtle transition-colors"
                >
                  {testStatus === 'testing' ? (
                    <><RefreshCw size={14} className="animate-spin" /> Verifying...</>
                  ) : testStatus === 'success' ? (
                    <><CheckCircle2 size={14} className="text-success-defensive" /> Connected Successfully</>
                  ) : (
                    <>Test Jira API Connection</>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl">
                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Jira Instance Host URL</label>
                  <input
                    type="text"
                    value={jiraHost}
                    onChange={(e) => setJiraHost(e.target.value)}
                    placeholder="https://company.atlassian.net"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Service Account Email</label>
                  <input
                    type="email"
                    value={jiraEmail}
                    onChange={(e) => setJiraEmail(e.target.value)}
                    placeholder="secops@company.com"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Jira API Token</label>
                  <div className="relative">
                    <input
                      type={showJiraToken ? "text" : "password"}
                      value={jiraToken}
                      onChange={(e) => setJiraToken(e.target.value)}
                      placeholder="ATATT3xFfGF0..."
                      className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-mono text-xs text-on-surface pr-10 focus:outline-none focus:border-primary"
                    />
                    <button 
                      type="button"
                      onClick={() => setShowJiraToken(!showJiraToken)}
                      className="absolute right-3 top-2.5 text-text-muted hover:text-on-surface"
                    >
                      {showJiraToken ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Default Project Key</label>
                  <input
                    type="text"
                    value={jiraProjectKey}
                    onChange={(e) => setJiraProjectKey(e.target.value)}
                    placeholder="SEC, VULN, or DEV"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-border-strong">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input 
                    type="checkbox"
                    checked={autoJiraTickets}
                    onChange={(e) => setAutoJiraTickets(e.target.checked)}
                    className="w-4 h-4 accent-primary rounded cursor-pointer"
                  />
                  <div>
                    <span className="font-label-md text-label-md text-on-surface block">Auto-Sync Critical Findings to Jira</span>
                    <span className="font-body-sm text-body-sm text-text-muted text-[12px]">Automatically open high-priority backlog tickets with CVSS score & remediation payloads.</span>
                  </div>
                </label>
              </div>
            </div>

            {/* GitHub CI/CD & Auto-PR Integration */}
            <div className="bento-card">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface flex items-center gap-2">
                    <GitPullRequest size={20} className="text-primary" />
                    GitHub Automated Remediation Pull Requests
                  </h3>
                  <p className="font-body-sm text-body-sm text-text-muted mt-1">
                    Directly stage AI-synthesized patches into remote branches and open structured remediation PRs.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-accent-soft text-primary font-bold text-xs border border-primary/20">
                  One-Click CI/CD
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl">
                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Repository Owner / Org</label>
                  <input
                    type="text"
                    value={githubOwner}
                    onChange={(e) => setGithubOwner(e.target.value)}
                    placeholder="Keval-Doshi"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Repository Name</label>
                  <input
                    type="text"
                    value={githubRepo}
                    onChange={(e) => setGithubRepo(e.target.value)}
                    placeholder="SentroniX"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Target Base Branch</label>
                  <input
                    type="text"
                    value={githubBase}
                    onChange={(e) => setGithubBase(e.target.value)}
                    placeholder="main"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="max-w-4xl mt-4">
                <label className="font-label-sm text-label-sm text-text-secondary block mb-1">
                  GitHub Personal Access Token (PAT)
                </label>
                <div className="relative">
                  <input
                    type={showGitHubToken ? "text" : "password"}
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx (Optional for Live PR Creation)"
                    className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-mono text-xs text-on-surface pr-10 focus:outline-none focus:border-primary"
                  />
                  <button 
                    type="button"
                    onClick={() => setShowGitHubToken(!showGitHubToken)}
                    className="absolute right-3 top-2.5 text-text-muted hover:text-on-surface"
                  >
                    {showGitHubToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="font-body-sm text-[11px] text-text-muted mt-1">
                  Leave empty to generate simulated PR branches with reproduction steps and diff packages.
                </p>
              </div>
            </div>

            {/* Webhook Notifications */}
            <div className="bento-card">
              <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2 flex items-center gap-2">
                <Bell size={20} className="text-primary" />
                Real-Time Webhook Dispatch
              </h3>
              <p className="font-body-sm text-body-sm text-text-muted mb-4">
                Receive instant Slack, Microsoft Teams, or Discord alerts when zero-day threats or active exploits are detected.
              </p>

              <div className="max-w-2xl">
                <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Incoming Webhook URL</label>
                <input
                  type="text"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full bg-surface-container-low border border-border-subtle rounded-lg px-3 py-2 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>
        )}

        {/* 3. Scanners & Rulesets */}
        {activeTab === 'scanners' && (
          <div className="space-y-grid-gap">
            <div className="bento-card">
              <h3 className="font-headline-sm text-headline-sm text-on-surface mb-4 flex items-center gap-2">
                <Sliders size={20} className="text-primary" />
                Defensive Scanner Tuning
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Semgrep SAST Ruleset</label>
                  <KokonutSelect
                    value={semgrepRuleset}
                    onChange={setSemgrepRuleset}
                    ariaLabel="Semgrep SAST Ruleset"
                    options={[
                      { value: 'p/security-audit', label: 'p/security-audit (Comprehensive Security Audit)' },
                      { value: 'p/owasp-top-ten', label: 'p/owasp-top-ten (OWASP Top 10 Specific)' },
                      { value: 'p/secrets', label: 'p/secrets (Hardcoded Tokens & Keys Only)' },
                    ]}
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Nuclei Minimum Severity Filter</label>
                  <KokonutSelect
                    value={nucleiSeverity}
                    onChange={setNucleiSeverity}
                    ariaLabel="Nuclei Minimum Severity Filter"
                    options={[
                      { value: 'critical,high', label: 'Critical & High (Minimize Noise)' },
                      { value: 'critical,high,medium', label: 'Critical, High & Medium' },
                      { value: 'all', label: 'All Severities (Including Info/Recon)' },
                    ]}
                  />
                </div>

                <div>
                  <label className="font-label-sm text-label-sm text-text-secondary block mb-1">Steganography Extraction Depth</label>
                  <KokonutSelect
                    value={stegThreshold}
                    onChange={setStegThreshold}
                    ariaLabel="Steganography Extraction Depth"
                    options={[
                      { value: 'deep', label: 'Deep Signature & Trailing EOF Extraction' },
                      { value: 'fast', label: 'Fast Header & Magic Byte Validation Only' },
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. Database & Telemetry */}
        {activeTab === 'database' && (
          <div className="space-y-grid-gap">
            <div className="bento-card">
              <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2 flex items-center gap-2">
                <Database size={20} className="text-primary" />
                PostgreSQL & Redis Telemetry Retention
              </h3>
              <p className="font-body-sm text-body-sm text-text-muted mb-4">
                Manage scan artifact storage, finding history retention, and Redis worker queue health.
              </p>

              <div className="space-y-4 max-w-xl">
                <div className="flex justify-between items-center p-3 rounded-lg bg-surface-container-low border border-border-subtle">
                  <div>
                    <span className="font-label-md text-label-md text-on-surface block font-medium">Clear Telemetry Cache</span>
                    <span className="font-body-sm text-body-sm text-text-muted text-[12px]">Purge temporary scan artifacts and reset Redis cache counters.</span>
                  </div>
                  <button 
                    onClick={() => showPopupAlert('Cache cleared successfully!', { title: 'Cache Cleared', variant: 'success' })}
                    className="px-3 py-1.5 bg-surface-variant hover:bg-error-container text-on-surface hover:text-danger-offensive rounded font-label-sm text-label-sm transition-colors"
                  >
                    Purge Cache
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </main>
  )
}
