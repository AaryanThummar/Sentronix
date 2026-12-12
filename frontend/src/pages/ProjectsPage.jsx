import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  FolderOpen, FolderPlus, FolderCheck, Trash2, Send, Sparkles,
  Terminal, ShieldAlert, MessageSquare, Clock, RefreshCw,
  FileCode, CheckCircle2, Layers, Bot, User as UserIcon,
  FolderTree, ChevronRight, ChevronDown, FileText, Play,
  Plus, ShieldCheck, Code2, Cpu, AlertTriangle, PanelLeftClose, PanelLeftOpen, Globe, Lock,
  GitBranch, FilePlus
} from 'lucide-react'
import { apiFetch } from '../apiConfig'
import { getActiveProject, setActiveProject } from '../tenantSession'
import { KokonutSpringButton } from '../components/kokonut/MotionPrimitives'
import KokonutSelect from '../components/kokonut/KokonutSelect'
import AIPatchModal from '../components/AIPatchModal'

const IGNORE_DIRS = new Set(['node_modules', '.git', 'venv', '.venv', '__pycache__', 'dist', 'build', '.next'])
const SCAN_EXTS = new Set(['.py', '.js', '.jsx', '.ts', '.tsx', '.env', '.json', '.yml', '.yaml', '.sql', '.sh', '.bat', '.html'])

async function collectDirectoryFiles(dirHandle, prefix = '', out = [], limit = 150) {
  for await (const entry of dirHandle.values()) {
    if (out.length >= limit) break
    if (entry.kind === 'directory') {
      if (!IGNORE_DIRS.has(entry.name)) {
        await collectDirectoryFiles(entry, `${prefix}${entry.name}/`, out, limit)
      }
    } else if (entry.kind === 'file') {
      const relPath = `${prefix}${entry.name}`
      const extIdx = entry.name.lastIndexOf('.')
      const ext = extIdx >= 0 ? entry.name.slice(extIdx).toLowerCase() : ''
      let content = null
      if (SCAN_EXTS.has(ext) || entry.name === '.env') {
        try {
          const file = await entry.getFile()
          if (file.size <= 150000) {
            content = await file.text()
          }
        } catch {
          // ignore unreadable file
        }
      }
      out.push({ path: relPath, content })
    }
  }
  return out
}

function FileTreeNode({ node, depth = 0, selectedFile, onSelectFile, flaggedFiles = {} }) {
  const [expanded, setExpanded] = useState(depth < 1)
  const isDir = node.type === 'dir'
  const fileFlag = !isDir ? flaggedFiles[node.path] : null
  const dirFlagCount = isDir
    ? Object.keys(flaggedFiles).filter((p) => p.startsWith(`${node.path}/`)).length
    : 0

  return (
    <div>
      <button
        type="button"
        onClick={() => (isDir ? setExpanded((p) => !p) : onSelectFile(node))}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
        className={`w-full py-1.5 pr-2 rounded-md text-left flex items-center gap-1.5 text-xs transition-colors ${
          !isDir && selectedFile === node.path
            ? 'bg-accent-soft text-primary font-semibold'
            : fileFlag
            ? 'bg-error-container/15 text-on-surface hover:bg-error-container/25'
            : 'text-on-surface hover:bg-surface-hover'
        }`}
      >
        {isDir ? (
          expanded ? <ChevronDown size={13} className="text-text-muted flex-shrink-0" /> : <ChevronRight size={13} className="text-text-muted flex-shrink-0" />
        ) : (
          <span className="w-[13px] flex-shrink-0" />
        )}
        {isDir ? (
          <FolderOpen size={14} className={`${dirFlagCount > 0 ? 'text-danger-offensive' : 'text-primary'} flex-shrink-0`} />
        ) : (
          <FileText size={13} className={`${fileFlag ? 'text-danger-offensive' : 'text-text-secondary'} flex-shrink-0`} />
        )}
        <span className={`truncate font-mono text-[11px] flex-1 ${fileFlag ? 'font-semibold text-danger-offensive' : ''}`}>
          {node.name}
        </span>
        {fileFlag && (
          <span
            className="ml-auto px-1.5 py-0.5 rounded bg-error-container text-danger-offensive text-[9px] font-bold flex-shrink-0"
            title={`${fileFlag.count} issue(s) — Needs Patch`}
          >
            Patch ({fileFlag.count})
          </span>
        )}
        {isDir && dirFlagCount > 0 && (
          <span
            className="ml-auto px-1.5 py-0.5 rounded-full bg-error-container/60 text-danger-offensive text-[9px] font-bold flex-shrink-0"
            title={`${dirFlagCount} file(s) need patch`}
          >
            {dirFlagCount}
          </span>
        )}
      </button>
      {isDir && expanded && node.children && (
        <div>
          {node.children.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedFile={selectedFile}
              onSelectFile={onSelectFile}
              flaggedFiles={flaggedFiles}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState([])
  const [selectedProject, setSelectedProject] = useState(() => getActiveProject())
  const [isPanelCollapsed, setIsPanelCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sentronix_projects_panel_collapsed') === 'true'
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('sentronix_projects_panel_collapsed', String(isPanelCollapsed))
    } catch {
      // ignore
    }
  }, [isPanelCollapsed])
  const [workspaceTab, setWorkspaceTab] = useState('history') // 'history' | 'files' | 'scan_env' | 'scripts'
  const [logs, setLogs] = useState([])
  const [logFilter, setLogFilter] = useState('all')
  const [manualPath, setManualPath] = useState('')
  const [manualName, setManualName] = useState('')
  const [sourceMode, setSourceMode] = useState('local') // 'local' | 'git' | 'live'
  const [gitUrl, setGitUrl] = useState('')
  const [gitName, setGitName] = useState('')
  const [isCloningGit, setIsCloningGit] = useState(false)
  const [gitError, setGitError] = useState(null)
  const [liveLinkUrl, setLiveLinkUrl] = useState('')
  const [liveLinkName, setLiveLinkName] = useState('')
  const [isAddingLiveLink, setIsAddingLiveLink] = useState(false)
  const [liveLinkError, setLiveLinkError] = useState(null)
  const filePickerRef = useRef(null)
  const [chatInput, setChatInput] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isScanning, setIsScanning] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [openedFilesBuffer, setOpenedFilesBuffer] = useState([])

  // File Tree State + Resizable Split Pane
  const [treeData, setTreeData] = useState(null)
  const [selectedFilePath, setSelectedFilePath] = useState(null)
  const [selectedFileContent, setSelectedFileContent] = useState('')
  const [isLoadingFile, setIsLoadingFile] = useState(false)
  const [treeWidthPct, setTreeWidthPct] = useState(() => {
    try {
      const saved = parseFloat(localStorage.getItem('sentronix_file_tree_width'))
      return !isNaN(saved) && saved >= 20 && saved <= 70 ? saved : 38
    } catch {
      return 38
    }
  })
  const [isResizingSplit, setIsResizingSplit] = useState(false)
  const splitContainerRef = useRef(null)

  useEffect(() => {
    if (!isResizingSplit) return
    const handleMouseMove = (e) => {
      if (!splitContainerRef.current) return
      const rect = splitContainerRef.current.getBoundingClientRect()
      if (rect.width <= 0) return
      const nextPct = Math.min(70, Math.max(20, ((e.clientX - rect.left) / rect.width) * 100))
      setTreeWidthPct(nextPct)
    }
    const handleMouseUp = () => {
      setIsResizingSplit(false)
      try {
        localStorage.setItem('sentronix_file_tree_width', String(treeWidthPct))
      } catch {
        // ignore
      }
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isResizingSplit, treeWidthPct])

  // Scan Environment State
  const [envReport, setEnvReport] = useState(null)
  const [patchFinding, setPatchFinding] = useState(null)

  // Network & URL Audit + Broken Links & Phishing State
  const [networkUrl, setNetworkUrl] = useState('')
  const [isAuditingNetwork, setIsAuditingNetwork] = useState(false)
  const [networkReport, setNetworkReport] = useState(null)
  const [networkError, setNetworkError] = useState(null)
  const [isAuditingLinks, setIsAuditingLinks] = useState(false)
  const [linksAuditReport, setLinksAuditReport] = useState(null)
  const [linksError, setLinksError] = useState(null)

  // Security Scripts & Patch Lab State
  const [scripts, setScripts] = useState([])
  const [runningScriptId, setRunningScriptId] = useState(null)
  const [expandedScriptCodeId, setExpandedScriptCodeId] = useState(null)
  const [scriptResult, setScriptResult] = useState(null)
  const [showNewScriptForm, setShowNewScriptForm] = useState(false)
  const [newScript, setNewScript] = useState({
    name: '',
    category: 'Custom',
    severity: 'HIGH',
    cwe_id: 'CWE-20',
    pattern_regex: '',
    description: '',
    script_code: `# Custom SentroniX Security Validation Script\nimport re\n\nPATTERN = r"DEBUG\\s*=\\s*True"\n\ndef validate(file_text, file_path):\n    return re.findall(PATTERN, file_text)`,
  })

  const folderInputRef = useRef(null)
  const chatEndRef = useRef(null)

  const fetchProjects = async () => {
    try {
      const res = await apiFetch('/api/v1/projects')
      if (res.ok) {
        const data = await res.json()
        setProjects(data)
        const current = getActiveProject()
        if (current) {
          const matched = data.find((p) => p.id === current.id)
          if (matched) {
            setSelectedProject(matched)
            setActiveProject(matched)
          } else if (data.length > 0) {
            setSelectedProject(data[0])
            setActiveProject(data[0])
          }
        } else if (data.length > 0) {
          setSelectedProject(data[0])
          setActiveProject(data[0])
        }
      }
    } catch (e) {
      console.error('Failed to load projects:', e)
    } finally {
      setIsLoading(false)
    }
  }

  const fetchLogs = async (projectId) => {
    if (!projectId) {
      setLogs([])
      return
    }
    try {
      const res = await apiFetch(`/api/v1/projects/${projectId}/logs`)
      if (res.ok) setLogs(await res.json())
    } catch (e) {
      console.error('Failed to load project logs:', e)
    }
  }

  const fetchTree = async (projectId) => {
    if (!projectId) return
    try {
      const res = await apiFetch(`/api/v1/projects/${projectId}/tree`)
      if (res.ok) setTreeData(await res.json())
    } catch (e) {
      console.error('Failed to load tree:', e)
    }
  }

  const fetchScripts = async (projectId) => {
    if (!projectId) return
    try {
      const res = await apiFetch(`/api/v1/projects/${projectId}/scripts`)
      if (res.ok) setScripts(await res.json())
    } catch (e) {
      console.error('Failed to load scripts:', e)
    }
  }

  useEffect(() => {
    fetchProjects()
  }, [])

  useEffect(() => {
    if (selectedProject?.id) {
      setSelectedFilePath(null)
      setSelectedFileContent('')
      setEnvReport(null)
      setScriptResult(null)
      setNetworkReport(null)
      setLinksAuditReport(null)
      setNetworkError(null)
      setLinksError(null)
      if (selectedProject.folder_path?.startsWith('http')) {
        setNetworkUrl(selectedProject.folder_path)
        setWorkspaceTab('broken_links')
      }
      fetchLogs(selectedProject.id)
      fetchTree(selectedProject.id)
      fetchScripts(selectedProject.id)
    }
  }, [selectedProject?.id])

  useEffect(() => {
    if (workspaceTab === 'history') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [logs, workspaceTab])

  const openOrRegisterProject = async ({ name, folder_path, file_count = 0, files = [] }) => {
    try {
      const res = await apiFetch('/api/v1/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          folder_path,
          file_count,
          sample_files: files.slice(0, 20).map((f) => f.path),
        }),
      })
      if (res.ok) {
        const proj = await res.json()
        setOpenedFilesBuffer(files)
        setSelectedProject(proj)
        setActiveProject(proj)
        await fetchProjects()
      }
    } catch (e) {
      console.error('Failed to open project:', e)
    }
  }

  const handlePickFolder = async () => {
    if (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker()
        const files = await collectDirectoryFiles(dirHandle)
        await openOrRegisterProject({
          name: dirHandle.name,
          folder_path: dirHandle.name,
          file_count: files.length,
          files,
        })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
      }
    }
    folderInputRef.current?.click()
  }

  const handleFallbackFolderInput = async (e) => {
    const fileList = Array.from(e.target.files || [])
    if (fileList.length === 0) return
    const firstRel = fileList[0].webkitRelativePath || fileList[0].name
    const rootName = firstRel.split('/')[0] || 'Opened Project'

    const buffered = []
    for (const f of fileList.slice(0, 150)) {
      const rel = f.webkitRelativePath || f.name
      const extIdx = f.name.lastIndexOf('.')
      const ext = extIdx >= 0 ? f.name.slice(extIdx).toLowerCase() : ''
      let content = null
      if ((SCAN_EXTS.has(ext) || f.name === '.env') && f.size <= 150000) {
        try {
          content = await f.text()
        } catch {
          // ignore
        }
      }
      buffered.push({ path: rel, content })
    }

    await openOrRegisterProject({
      name: rootName,
      folder_path: rootName,
      file_count: fileList.length,
      files: buffered,
    })
    e.target.value = ''
  }

  const handleOpenManualPath = async (e) => {
    e.preventDefault()
    if (!manualPath.trim()) return
    const trimmed = manualPath.trim()
    const inferredName = manualName.trim() || trimmed.split(/[\\/]/).filter(Boolean).pop() || 'Local Project'
    await openOrRegisterProject({
      name: inferredName,
      folder_path: trimmed,
      file_count: 0,
      files: [],
    })
    setManualPath('')
    setManualName('')
  }

  const handleDirectFilesInput = async (e) => {
    const fileList = Array.from(e.target.files || [])
    if (fileList.length === 0) return
    const buffered = []
    for (const f of fileList.slice(0, 100)) {
      let content = null
      if (f.size <= 150000) {
        try {
          content = await f.text()
        } catch {
          // ignore binary
        }
      }
      buffered.push({ path: f.name, content })
    }
    const label = fileList.length === 1 ? fileList[0].name : `${fileList[0].name} (+${fileList.length - 1} files)`
    await openOrRegisterProject({
      name: label,
      folder_path: `files://${label}`,
      file_count: fileList.length,
      files: buffered,
    })
    e.target.value = ''
  }

  const handleCloneGitRepo = async (e) => {
    e.preventDefault()
    if (!gitUrl.trim() || isCloningGit) return
    setIsCloningGit(true)
    setGitError(null)
    try {
      const res = await apiFetch('/api/v1/projects/clone-git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_url: gitUrl.trim(),
          name: gitName.trim() || null,
        }),
      })
      if (res.ok) {
        const proj = await res.json()
        setGitUrl('')
        setGitName('')
        setOpenedFilesBuffer([])
        setSelectedProject(proj)
        setActiveProject(proj)
        await fetchProjects()
        await fetchLogs(proj.id)
        await fetchTree(proj.id)
      } else {
        const err = await res.json().catch(() => ({}))
        setGitError(err.detail || `Clone failed (${res.status})`)
      }
    } catch {
      setGitError('Failed to clone Git repository.')
    } finally {
      setIsCloningGit(false)
    }
  }

  const handleAddLiveLinkProject = async (e) => {
    e.preventDefault()
    if (!liveLinkUrl.trim() || isAddingLiveLink) return
    setIsAddingLiveLink(true)
    setLiveLinkError(null)
    try {
      const userKey = localStorage.getItem('sentronix_gemini_api_key') || localStorage.getItem('sentronix_gemini_key') || ''
      const res = await apiFetch('/api/v1/projects/live-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userKey ? { 'X-Gemini-API-Key': userKey } : {}),
        },
        body: JSON.stringify({
          url: liveLinkUrl.trim(),
          name: liveLinkName.trim() || null,
          api_key: userKey || null,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        const proj = data.project
        setLiveLinkUrl('')
        setLiveLinkName('')
        setOpenedFilesBuffer([])
        setSelectedProject(proj)
        setActiveProject(proj)
        if (data.audit) {
          setNetworkReport(data.audit)
          setNetworkUrl(proj.folder_path)
          setWorkspaceTab('network')
        }
        await fetchProjects()
        await fetchLogs(proj.id)
      } else {
        const err = await res.json().catch(() => ({}))
        setLiveLinkError(err.detail || `Failed to add live link (${res.status})`)
      }
    } catch {
      setLiveLinkError('Failed to connect to live link endpoint.')
    } finally {
      setIsAddingLiveLink(false)
    }
  }

  const handleSelectProject = (proj) => {
    setSelectedProject(proj)
    setActiveProject(proj)
    setOpenedFilesBuffer([])
  }

  const handleDeleteProject = async (e, projId) => {
    e.stopPropagation()
    try {
      const res = await apiFetch(`/api/v1/projects/${projId}`, { method: 'DELETE' })
      if (res.ok) {
        const remaining = projects.filter((p) => p.id !== projId)
        setProjects(remaining)
        if (selectedProject?.id === projId) {
          const next = remaining[0] || null
          setSelectedProject(next)
          setActiveProject(next)
        }
      }
    } catch (err) {
      console.error('Failed to delete project:', err)
    }
  }

  const handleSelectFile = async (node) => {
    if (!selectedProject) return
    setSelectedFilePath(node.path)
    setIsLoadingFile(true)
    try {
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/file?path=${encodeURIComponent(node.path)}`)
      if (res.ok) {
        const data = await res.json()
        setSelectedFileContent(data.content || '')
      } else {
        setSelectedFileContent('// Unable to preview binary or restricted file.')
      }
    } catch {
      setSelectedFileContent('// Error loading file preview.')
    } finally {
      setIsLoadingFile(false)
    }
  }

  const handleRunEnvScan = async () => {
    if (!selectedProject) return
    setIsScanning(true)
    setWorkspaceTab('scan_env')
    try {
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/run-env-checks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: openedFilesBuffer.length > 0 ? openedFilesBuffer : null }),
      })
      if (res.ok) {
        const data = await res.json()
        setEnvReport(data)
        if (data.project) {
          setSelectedProject(data.project)
          setActiveProject(data.project)
          setProjects((prev) => prev.map((p) => (p.id === data.project.id ? data.project : p)))
        }
        await fetchLogs(selectedProject.id)
      }
    } catch (err) {
      console.error('Scan Environment failed:', err)
    } finally {
      setIsScanning(false)
    }
  }

  const handleRunScript = async (scriptId) => {
    if (!selectedProject) return
    setRunningScriptId(scriptId)
    setScriptResult(null)
    try {
      const userKey = localStorage.getItem('sentronix_gemini_api_key') || localStorage.getItem('sentronix_gemini_key') || ''
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/scripts/${scriptId}/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userKey ? { 'X-Gemini-API-Key': userKey } : {}),
        },
        body: JSON.stringify({ api_key: userKey || null }),
      })
      if (res.ok) {
        const data = await res.json()
        setScriptResult(data)
        await fetchLogs(selectedProject.id)
        await fetchProjects()
      }
    } catch (err) {
      console.error('Failed to run script:', err)
    } finally {
      setRunningScriptId(null)
    }
  }

  const handleCreateScript = async (e) => {
    e.preventDefault()
    if (!selectedProject || !newScript.name.trim()) return
    if (!newScript.pattern_regex.trim() && !newScript.script_code.trim()) return
    try {
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/scripts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newScript),
      })
      if (res.ok) {
        setShowNewScriptForm(false)
        setNewScript({
          name: '',
          category: 'Custom',
          severity: 'HIGH',
          cwe_id: 'CWE-20',
          pattern_regex: '',
          description: '',
          script_code: `# Custom SentroniX Security Validation Script\nimport re\n\nPATTERN = r"DEBUG\\s*=\\s*True"\n\ndef validate(file_text, file_path):\n    return re.findall(PATTERN, file_text)`,
        })
        await fetchScripts(selectedProject.id)
      }
    } catch (err) {
      console.error('Failed to save custom script:', err)
    }
  }

  const handleRunNetworkAudit = async (e) => {
    e.preventDefault()
    if (!selectedProject || !networkUrl.trim() || isAuditingNetwork) return
    setIsAuditingNetwork(true)
    setNetworkError(null)
    try {
      const userKey = localStorage.getItem('sentronix_gemini_api_key') || localStorage.getItem('sentronix_gemini_key') || ''
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/network-audit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userKey ? { 'X-Gemini-API-Key': userKey } : {}),
        },
        body: JSON.stringify({ url: networkUrl.trim(), api_key: userKey || null }),
      })
      if (res.ok) {
        const data = await res.json()
        setNetworkReport(data)
        await fetchLogs(selectedProject.id)
        await fetchProjects()
      } else {
        const err = await res.json().catch(() => ({}))
        setNetworkError(err.detail || `Network audit failed (${res.status})`)
      }
    } catch (err) {
      setNetworkError('Failed to run network audit.')
    } finally {
      setIsAuditingNetwork(false)
    }
  }

  const handleRunLinksPhishingAudit = async (e) => {
    if (e) e.preventDefault()
    const target = networkUrl.trim() || (selectedProject?.folder_path?.startsWith('http') ? selectedProject.folder_path : '')
    if (!selectedProject || !target || isAuditingLinks) return
    setIsAuditingLinks(true)
    setLinksError(null)
    try {
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/links-phishing-audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      })
      if (res.ok) {
        setLinksAuditReport(await res.json())
        await fetchLogs(selectedProject.id)
        await fetchProjects()
      } else {
        const err = await res.json().catch(() => ({}))
        setLinksError(err.detail || `Broken links & phishing scan failed (${res.status})`)
      }
    } catch {
      setLinksError('Failed to scan connected URLs, broken links, and phishing risks.')
    } finally {
      setIsAuditingLinks(false)
    }
  }

  const handleSendChat = async (e) => {
    e.preventDefault()
    if (!selectedProject || !chatInput.trim() || isSending) return
    const msg = chatInput.trim()
    setChatInput('')
    setIsSending(true)
    try {
      const userKey = localStorage.getItem('sentronix_gemini_api_key') || localStorage.getItem('sentronix_gemini_key') || ''
      const res = await apiFetch(`/api/v1/projects/${selectedProject.id}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userKey ? { 'X-Gemini-API-Key': userKey } : {}),
        },
        body: JSON.stringify({ message: msg, api_key: userKey || null }),
      })
      if (res.ok) {
        await fetchLogs(selectedProject.id)
        await fetchProjects()
      }
    } catch (err) {
      console.error('Project chat failed:', err)
    } finally {
      setIsSending(false)
    }
  }

  const filteredLogs = logs.filter((l) => {
    if (logFilter === 'chat') return l.event_type === 'chat'
    if (logFilter === 'scan') return l.event_type === 'scan' || l.event_type === 'folder_open' || l.event_type === 'remediation'
    return true
  })

  return (
    <main className="p-4 md:p-8 flex-1 w-full max-w-[1600px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant pb-4">
        <div>
          <h1 className="font-headline-md text-headline-md text-on-surface flex items-center gap-2.5">
            <FolderOpen className="text-primary" size={26} />
            Project Workspaces, Scan Environment & Security Lab
          </h1>
          <p className="font-body-sm text-body-sm text-text-muted mt-1">
            Open a project folder to browse its file structure, run environment security checks, execute validation scripts with auto-patching, and keep isolated AI history.
          </p>
        </div>

        <input
          ref={folderInputRef}
          type="file"
          webkitdirectory=""
          directory=""
          multiple
          className="hidden"
          onChange={handleFallbackFolderInput}
        />
        <input
          ref={filePickerRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleDirectFilesInput}
        />
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Local Path Opener & Saved Projects (Collapsible) */}
        <AnimatePresence initial={false}>
          {!isPanelCollapsed && (
            <motion.div
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-4 space-y-4"
            >
              <div className="bento-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-surface-container-low border border-outline-variant">
                    <button
                      type="button"
                      onClick={() => setSourceMode('local')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                        sourceMode === 'local' ? 'bg-primary text-on-primary' : 'text-text-secondary hover:text-on-surface'
                      }`}
                    >
                      <Layers size={12} /> Local
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMode('git')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                        sourceMode === 'git' ? 'bg-primary text-on-primary' : 'text-text-secondary hover:text-on-surface'
                      }`}
                    >
                      <GitBranch size={12} /> Git
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMode('live')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                        sourceMode === 'live' ? 'bg-primary text-on-primary' : 'text-text-secondary hover:text-on-surface'
                      }`}
                    >
                      <Globe size={12} /> Live Link
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPanelCollapsed(true)}
                    title="Collapse projects panel"
                    aria-label="Collapse projects panel"
                    className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-hover transition-colors"
                  >
                    <PanelLeftClose size={16} />
                  </button>
                </div>

                {sourceMode === 'local' ? (
                  <form onSubmit={handleOpenManualPath} className="space-y-2.5">
                    <input
                      type="text"
                      value={manualPath}
                      onChange={(e) => setManualPath(e.target.value)}
                      placeholder="e.g. C:\Users\Dev\my-web-app"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Project name (optional)"
                        className="flex-1 px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                      <KokonutSpringButton
                        type="submit"
                        className="px-3.5 py-2 rounded-lg bg-accent-soft text-primary border border-primary/20 text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        Open
                      </KokonutSpringButton>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handlePickFolder}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary/40 text-[11px] font-medium text-on-surface flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <FolderPlus size={13} className="text-primary" /> Browse Folder
                      </button>
                      <button
                        type="button"
                        onClick={() => filePickerRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary/40 text-[11px] font-medium text-on-surface flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <FilePlus size={13} className="text-primary" /> Choose Files
                      </button>
                    </div>
                  </form>
                ) : sourceMode === 'git' ? (
                  <form onSubmit={handleCloneGitRepo} className="space-y-2.5">
                    <input
                      type="url"
                      required
                      value={gitUrl}
                      onChange={(e) => setGitUrl(e.target.value)}
                      placeholder="https://github.com/user/repo.git"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={gitName}
                        onChange={(e) => setGitName(e.target.value)}
                        placeholder="Project name (optional)"
                        className="flex-1 px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                      <KokonutSpringButton
                        type="submit"
                        disabled={isCloningGit || !gitUrl.trim()}
                        className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {isCloningGit ? <RefreshCw size={12} className="animate-spin" /> : <GitBranch size={12} />}
                        {isCloningGit ? 'Cloning...' : 'Clone'}
                      </KokonutSpringButton>
                    </div>
                    {gitError && <p className="text-[11px] text-danger-offensive font-medium">{gitError}</p>}
                  </form>
                ) : (
                  <form onSubmit={handleAddLiveLinkProject} className="space-y-2.5">
                    <input
                      type="text"
                      required
                      value={liveLinkUrl}
                      onChange={(e) => setLiveLinkUrl(e.target.value)}
                      placeholder="https://example.com or http://127.0.0.1:3000"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={liveLinkName}
                        onChange={(e) => setLiveLinkName(e.target.value)}
                        placeholder="Project name (optional)"
                        className="flex-1 px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                      <KokonutSpringButton
                        type="submit"
                        disabled={isAddingLiveLink || !liveLinkUrl.trim()}
                        className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {isAddingLiveLink ? <RefreshCw size={12} className="animate-spin" /> : <Globe size={12} />}
                        {isAddingLiveLink ? 'Auditing...' : 'Add & Audit'}
                      </KokonutSpringButton>
                    </div>
                    {liveLinkError && <p className="text-[11px] text-danger-offensive font-medium">{liveLinkError}</p>}
                  </form>
                )}
              </div>

          <div className="bento-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-label-md text-label-md text-on-surface font-semibold">
                Saved Project Folders ({projects.length})
              </h2>
              <span className="text-[11px] text-text-muted">Isolated DB scope</span>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-xs text-text-muted">Loading projects...</div>
            ) : projects.length === 0 ? (
              <div className="py-8 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl px-4">
                No project folders opened yet. Click <strong>Open Project Folder</strong> or enter a local path above.
              </div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {projects.map((proj) => {
                  const isActive = selectedProject?.id === proj.id
                  return (
                    <motion.div
                      key={proj.id}
                      whileHover={{ x: 2 }}
                      onClick={() => handleSelectProject(proj)}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-2 ${
                        isActive
                          ? 'bg-accent-soft border-primary/40 shadow-xs'
                          : 'bg-surface-container-low border-outline-variant hover:border-primary/30'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          {isActive ? (
                            <FolderCheck size={16} className="text-primary flex-shrink-0" />
                          ) : (
                            <FolderOpen size={16} className="text-text-secondary flex-shrink-0" />
                          )}
                          <span className={`text-xs font-bold truncate ${isActive ? 'text-primary' : 'text-on-surface'}`}>
                            {proj.name}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-text-muted truncate" title={proj.folder_path}>
                          {proj.folder_path}
                        </p>
                        <div className="flex items-center gap-3 text-[10px] text-text-secondary pt-0.5">
                          <span>{proj.file_count || 0} files</span>
                          <span>{proj.findings_count || 0} findings</span>
                          <span>{proj.logs_count || 0} logs</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteProject(e, proj.id)}
                        title="Delete project workspace"
                        className="p-1.5 rounded-lg text-text-muted hover:text-danger-offensive hover:bg-error-container/30 transition-colors flex-shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </motion.div>
                  )
                })}
              </div>
            )}
          </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Column: Active Project Multi-Tab Workspace */}
        <div className={`${isPanelCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'} bento-card flex flex-col min-h-[640px] transition-all duration-200`}>
          {selectedProject ? (
            <>
              {/* Active Project Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant pb-4 mb-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isPanelCollapsed && (
                    <button
                      type="button"
                      onClick={() => setIsPanelCollapsed(false)}
                      title="Expand projects panel"
                      aria-label="Expand projects panel"
                      className="p-2 rounded-lg bg-accent-soft text-primary border border-primary/20 hover:bg-primary/15 transition-colors flex-shrink-0 flex items-center gap-1.5 text-xs font-semibold"
                    >
                      <PanelLeftOpen size={15} />
                      <span className="hidden sm:inline">Projects</span>
                    </button>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-on-surface truncate">{selectedProject.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-accent-soft text-primary font-mono text-[10px] font-semibold border border-primary/20">
                        {selectedProject.workspace_id}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-text-muted truncate mt-0.5">{selectedProject.folder_path}</p>
                  </div>
                </div>

                <KokonutSpringButton
                  onClick={handleRunEnvScan}
                  disabled={isScanning}
                  className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:bg-primary-container transition-colors disabled:opacity-60 flex-shrink-0"
                >
                  {isScanning ? <RefreshCw size={14} className="animate-spin" /> : <Cpu size={14} />}
                  {isScanning ? 'Running Checks...' : 'Run Scan Environment'}
                </KokonutSpringButton>
              </div>

              {/* Workspace Mode Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-outline-variant pb-2.5 mb-4">
                {[
                  { id: 'history', label: 'AI Chat & History', Icon: MessageSquare },
                  { id: 'files', label: 'File Structure', Icon: FolderTree },
                  { id: 'scan_env', label: 'Scan Environment', Icon: Cpu },
                  { id: 'network', label: 'Network & URL Audit', Icon: Globe },
                  { id: 'broken_links', label: 'Broken Links & Phishing', Icon: AlertTriangle },
                  { id: 'scripts', label: 'Security Test & Patch Lab', Icon: Code2 },
                ].map(({ id, label, Icon }) => {
                  const isActive = workspaceTab === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setWorkspaceTab(id)}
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

              {/* TAB 1: AI CHAT & HISTORY */}
              {workspaceTab === 'history' && (
                <div className="flex-1 flex flex-col min-h-[460px] max-h-[560px]">
                  <div className="flex items-center gap-2 mb-3">
                    {[
                      { id: 'all', label: 'All History', Icon: Clock },
                      { id: 'chat', label: 'AI Chat', Icon: MessageSquare },
                      { id: 'scan', label: 'Scan & Patch Logs', Icon: Terminal },
                    ].map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLogFilter(id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                          logFilter === id
                            ? 'bg-accent-soft text-primary font-bold border border-primary/20'
                            : 'text-text-secondary hover:bg-surface-hover'
                        }`}
                      >
                        <Icon size={12} />
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-3 pr-2 mb-4">
                    <AnimatePresence initial={false}>
                      {filteredLogs.length === 0 ? (
                        <div className="py-12 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
                          No logs in this filter yet. Run Scan Environment or ask SentroniX AI below.
                        </div>
                      ) : (
                        filteredLogs.map((item) => {
                          const isUser = item.role === 'user'
                          const isAssistant = item.role === 'assistant'
                          return (
                            <motion.div
                              key={item.id}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2 }}
                              className={`p-3.5 rounded-xl border ${
                                isUser
                                  ? 'bg-primary/5 border-primary/20 ml-8'
                                  : isAssistant
                                  ? 'bg-surface-container-low border-outline-variant mr-8'
                                  : 'bg-surface-container-lowest border-outline-variant/70'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <div className="flex items-center gap-2 text-xs font-semibold">
                                  {isUser ? (
                                    <UserIcon size={14} className="text-primary" />
                                  ) : isAssistant ? (
                                    <Bot size={14} className="text-primary" />
                                  ) : item.event_type === 'scan' || item.event_type === 'remediation' ? (
                                    <CheckCircle2 size={14} className="text-success-defensive" />
                                  ) : (
                                    <FileCode size={14} className="text-text-secondary" />
                                  )}
                                  <span className="text-on-surface">
                                    {item.title || (isUser ? 'You' : isAssistant ? 'SentroniX AI' : 'System Log')}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-text-muted">
                                  {item.created_at ? new Date(item.created_at).toLocaleTimeString() : ''}
                                </span>
                              </div>
                              <p className="text-xs text-on-surface whitespace-pre-wrap leading-relaxed">
                                {item.content}
                              </p>
                            </motion.div>
                          )
                        })
                      )}
                    </AnimatePresence>
                    <div ref={chatEndRef} />
                  </div>

                  <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-3 border-t border-outline-variant">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Ask SentroniX AI about ${selectedProject.name} findings or code...`}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                    <KokonutSpringButton
                      type="submit"
                      disabled={isSending || !chatInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 hover:bg-primary-container transition-colors disabled:opacity-50"
                    >
                      {isSending ? <Sparkles size={14} className="animate-pulse" /> : <Send size={14} />}
                      Send
                    </KokonutSpringButton>
                  </form>
                </div>
              )}

              {/* TAB 2: FILE STRUCTURE EXPLORER (Resizable Split Pane) */}
              {workspaceTab === 'files' && (
                <div
                  ref={splitContainerRef}
                  className={`flex flex-col md:flex-row gap-2 md:gap-0 flex-1 min-h-[480px] h-[540px] resize-y overflow-hidden ${
                    isResizingSplit ? 'select-none cursor-col-resize' : ''
                  }`}
                >
                  <div
                    style={{ '--tree-w': `${treeWidthPct}%` }}
                    className="w-full md:w-[var(--tree-w)] flex-shrink-0 bg-surface-container-low border border-outline-variant rounded-xl p-3 overflow-y-auto h-full"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-text-muted mb-2 px-1">
                      <span>Folder Tree ({selectedProject.name})</span>
                      <span className="font-mono text-[10px]">
                        {Object.keys(treeData?.flagged_files || {}).length > 0
                          ? `${Object.keys(treeData.flagged_files).length} need patch`
                          : `${Math.round(treeWidthPct)}%`}
                      </span>
                    </div>
                    {treeData?.is_local_disk && treeData.tree?.length > 0 ? (
                      treeData.tree.map((node) => (
                        <FileTreeNode
                          key={node.path}
                          node={node}
                          selectedFile={selectedFilePath}
                          onSelectFile={handleSelectFile}
                          flaggedFiles={treeData?.flagged_files || {}}
                        />
                      ))
                    ) : (
                      <div className="p-4 text-xs text-text-muted text-center">
                        {treeData?.message || 'Open a local disk path (e.g. C:\\Users\\...\\Sentronx) to browse the live folder tree.'}
                      </div>
                    )}
                  </div>

                  {/* Draggable Resize Handle */}
                  <div
                    onMouseDown={() => setIsResizingSplit(true)}
                    onDoubleClick={() => {
                      setTreeWidthPct(38)
                      try {
                        localStorage.setItem('sentronix_file_tree_width', '38')
                      } catch {
                        // ignore
                      }
                    }}
                    title="Drag to resize panes (double-click to reset)"
                    className="hidden md:flex items-center justify-center w-3 cursor-col-resize group flex-shrink-0"
                  >
                    <div
                      className={`w-1 h-12 rounded-full transition-colors ${
                        isResizingSplit ? 'bg-primary' : 'bg-outline-variant group-hover:bg-primary/70'
                      }`}
                    />
                  </div>

                  <div className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant rounded-xl p-3 flex flex-col h-full">
                    <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-2 mb-2">
                      <span className="text-xs font-mono text-primary font-semibold truncate">
                        {selectedFilePath || 'Select a file to preview'}
                      </span>
                      {selectedFilePath && treeData?.flagged_files?.[selectedFilePath]?.top_finding && (
                        <KokonutSpringButton
                          onClick={() => setPatchFinding(treeData.flagged_files[selectedFilePath].top_finding)}
                          className="px-2.5 py-1 rounded-md bg-primary text-on-primary text-[11px] font-semibold flex items-center gap-1 flex-shrink-0"
                        >
                          <Sparkles size={11} />
                          AI Patch ({treeData.flagged_files[selectedFilePath].count})
                        </KokonutSpringButton>
                      )}
                    </div>
                    <pre className="flex-1 overflow-auto text-[11px] font-mono text-on-surface leading-relaxed whitespace-pre-wrap">
                      {isLoadingFile
                        ? 'Loading file...'
                        : selectedFileContent || '// Click any file in the folder tree on the left to inspect its source.'}
                    </pre>
                  </div>
                </div>
              )}

              {/* TAB 3: SCAN ENVIRONMENT */}
              {workspaceTab === 'scan_env' && (
                <div className="space-y-4 flex-1">
                  <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <Cpu size={15} className="text-primary" />
                        Isolated Project Scan Environment
                      </h3>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        Detects project runtime stack, runs SAST + secrets + config checks, and saves findings strictly to `{selectedProject.workspace_id}`.
                      </p>
                    </div>
                    <KokonutSpringButton
                      onClick={handleRunEnvScan}
                      disabled={isScanning}
                      className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5"
                    >
                      {isScanning ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
                      {isScanning ? 'Auditing...' : 'Execute Full Audit'}
                    </KokonutSpringButton>
                  </div>

                  {envReport ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {envReport.checks.map((chk, idx) => (
                          <div key={idx} className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-on-surface">{chk.name}</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  chk.status === 'PASS'
                                    ? 'bg-success-defensive/10 text-success-defensive'
                                    : 'bg-error-container text-danger-offensive'
                                }`}
                              >
                                {chk.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-text-muted">{chk.details}</p>
                          </div>
                        ))}
                      </div>

                      <div className="border border-outline-variant rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                          <span>Discovered Findings ({envReport.findings.length})</span>
                          <span className="text-[11px] font-mono text-text-muted">{envReport.scanned_files} files scanned</span>
                        </div>
                        <div className="max-h-72 overflow-y-auto divide-y divide-outline-variant">
                          {envReport.findings.length === 0 ? (
                            <div className="p-6 text-center text-xs text-success-defensive">
                              No security issues detected in this scan.
                            </div>
                          ) : (
                            envReport.findings.map((f, i) => (
                              <div key={i} className="p-3 text-xs space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-on-surface">{f.title}</span>
                                  <div className="flex items-center gap-2 flex-shrink-0">
                                    <span className="px-2 py-0.5 rounded bg-error-container/60 text-danger-offensive text-[10px] font-bold">
                                      {f.severity} ({f.cwe})
                                    </span>
                                    <KokonutSpringButton
                                      onClick={() =>
                                        setPatchFinding({
                                          id: `env-${i}`,
                                          title: f.title,
                                          severity: f.severity,
                                          location: f.location,
                                          description: f.description,
                                          tool: 'SentroniX Scan Environment',
                                        })
                                      }
                                      className="px-2.5 py-1 rounded-md bg-primary text-on-primary hover:bg-primary-container font-semibold text-[11px] inline-flex items-center gap-1 shadow-xs"
                                    >
                                      <Sparkles size={11} /> AI Patch
                                    </KokonutSpringButton>
                                  </div>
                                </div>
                                <p className="font-mono text-[11px] text-primary">{f.location}</p>
                                <p className="text-[11px] text-text-muted">{f.description}</p>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="py-16 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
                      Click <strong>Execute Full Audit</strong> to run security checks on `{selectedProject.name}`.
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: SECURITY TEST & PATCH LAB (PRE-BUILT + CUSTOM SCRIPTS + AUTO PATCH) */}
              {workspaceTab === 'scripts' && (
                <div className="space-y-4 flex-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-on-surface">
                        Pre-Made Security Suites & Custom Validation Scripts
                      </h3>
                      <p className="text-[11px] text-text-muted">
                        Run pre-built or custom validation scripts against `{selectedProject.name}`. Any detected weakness automatically generates an AI Remediation Patch.
                      </p>
                    </div>
                    <KokonutSpringButton
                      onClick={() => setShowNewScriptForm((p) => !p)}
                      className="px-3 py-1.5 rounded-lg bg-accent-soft text-primary border border-primary/20 text-xs font-bold flex items-center gap-1.5 flex-shrink-0"
                    >
                      <Plus size={14} />
                      {showNewScriptForm ? 'Close Builder' : 'New Custom Script'}
                    </KokonutSpringButton>
                  </div>

                  {/* Custom Script Builder */}
                  <AnimatePresence>
                    {showNewScriptForm && (
                      <motion.form
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        onSubmit={handleCreateScript}
                        className="p-4 rounded-xl bg-surface-container-low border border-primary/25 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            required
                            value={newScript.name}
                            onChange={(e) => setNewScript({ ...newScript, name: e.target.value })}
                            placeholder="Script Name (e.g. Debug Mode Check)"
                            className="sm:col-span-2 px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs text-on-surface"
                          />
                          <KokonutSelect
                            value={newScript.severity}
                            onChange={(val) => setNewScript({ ...newScript, severity: val })}
                            ariaLabel="Script severity"
                            options={[
                              { value: 'CRITICAL', label: 'CRITICAL' },
                              { value: 'HIGH', label: 'HIGH' },
                              { value: 'MEDIUM', label: 'MEDIUM' },
                              { value: 'LOW', label: 'LOW' },
                            ]}
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={newScript.pattern_regex}
                            onChange={(e) => setNewScript({ ...newScript, pattern_regex: e.target.value })}
                            placeholder="Detection Regex (optional if PATTERN is in script)"
                            className="px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs font-mono text-on-surface"
                          />
                          <input
                            type="text"
                            value={newScript.cwe_id}
                            onChange={(e) => setNewScript({ ...newScript, cwe_id: e.target.value })}
                            placeholder="CWE ID (e.g. CWE-489)"
                            className="px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs font-mono text-on-surface"
                          />
                        </div>
                        <input
                          type="text"
                          value={newScript.description}
                          onChange={(e) => setNewScript({ ...newScript, description: e.target.value })}
                          placeholder="What this validation script checks and how to remediate it..."
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs text-on-surface"
                        />
                        <div>
                          <label className="block text-[11px] font-semibold text-text-secondary mb-1">
                            Custom Script Code (Python / Validation Rule)
                          </label>
                          <textarea
                            rows={6}
                            value={newScript.script_code}
                            onChange={(e) => setNewScript({ ...newScript, script_code: e.target.value })}
                            placeholder={'import re\nPATTERN = r"DEBUG\\s*=\\s*True"\ndef validate(file_text, file_path):\n    return re.findall(PATTERN, file_text)'}
                            className="w-full px-3 py-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary leading-relaxed"
                          />
                        </div>
                        <div className="flex justify-end">
                          <KokonutSpringButton
                            type="submit"
                            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
                          >
                            Save Custom Script
                          </KokonutSpringButton>
                        </div>
                      </motion.form>
                    )}
                  </AnimatePresence>

                  {/* Scripts List */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {scripts.map((s) => {
                      const isCodeOpen = expandedScriptCodeId === s.id
                      return (
                        <div
                          key={s.id}
                          className="p-3.5 rounded-xl border border-outline-variant bg-surface-container-low flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-on-surface">{s.name}</span>
                              <span className="px-2 py-0.5 rounded bg-accent-soft text-primary text-[10px] font-bold flex-shrink-0">
                                {s.is_prebuilt ? 'Pre-Made' : 'Custom'} • {s.cwe_id}
                              </span>
                            </div>
                            <p className="text-[11px] text-text-muted">{s.description}</p>
                            {isCodeOpen && s.script_code && (
                              <pre className="mt-2 p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-[10px] font-mono text-on-surface overflow-x-auto leading-relaxed">
                                {s.script_code}
                              </pre>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-mono text-text-secondary">{s.severity}</span>
                              <button
                                type="button"
                                onClick={() => setExpandedScriptCodeId(isCodeOpen ? null : s.id)}
                                className="text-[10px] font-semibold text-primary hover:underline"
                              >
                                {isCodeOpen ? 'Hide Code' : 'View Code'}
                              </button>
                            </div>
                            <KokonutSpringButton
                              onClick={() => handleRunScript(s.id)}
                              disabled={runningScriptId === s.id}
                              className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-[11px] font-semibold flex items-center gap-1.5"
                            >
                              {runningScriptId === s.id ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                              {runningScriptId === s.id ? 'Running...' : 'Run Check'}
                            </KokonutSpringButton>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Script Execution + Auto Patch Result */}
                  {scriptResult && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 rounded-xl border border-outline-variant bg-surface-container-lowest space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-bold">
                          {scriptResult.status === 'WEAKNESS_DETECTED' ? (
                            <AlertTriangle size={16} className="text-danger-offensive" />
                          ) : (
                            <ShieldCheck size={16} className="text-success-defensive" />
                          )}
                          <span>
                            {scriptResult.script.name}:{' '}
                            {scriptResult.status === 'WEAKNESS_DETECTED'
                              ? `${scriptResult.matches.length} Weakness Match(es) Found`
                              : 'Passed — No Weaknesses Detected'}
                          </span>
                        </div>
                      </div>

                      {scriptResult.matches.length > 0 && (
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {scriptResult.matches.map((m, idx) => (
                            <div key={idx} className="text-[11px] font-mono bg-surface-container-low px-2.5 py-1.5 rounded border border-outline-variant">
                              <span className="text-primary font-semibold">{m.file}</span>: <span className="text-danger-offensive">{m.snippet}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {scriptResult.patch && (
                        <div className="p-3.5 rounded-xl bg-success-defensive/5 border border-success-defensive/25 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-success-defensive">
                            <Sparkles size={14} />
                            Auto-Generated AI Remediation Patch ({scriptResult.patch.cwe || scriptResult.script.cwe_id})
                          </div>
                          <p className="text-xs text-on-surface">{scriptResult.patch.explanation}</p>
                          {scriptResult.patch.diff && (
                            <pre className="p-2.5 rounded-lg bg-surface text-[11px] font-mono text-on-surface overflow-x-auto border border-outline-variant">
                              {scriptResult.patch.diff}
                            </pre>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </div>
              )}

              {/* TAB 5: NETWORK & URL SECURITY AUDIT */}
              {workspaceTab === 'network' && (
                <div className="space-y-4 flex-1">
                  <form
                    onSubmit={handleRunNetworkAudit}
                    className="p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-3"
                  >
                    <div>
                      <h3 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <Globe size={15} className="text-primary" />
                        Website & URL Network Security Auditor
                      </h3>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        Inspect DNS resolution, TLS/SSL certificate validity, OWASP HTTP security headers, CORS policy, and server banner exposure.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={networkUrl}
                        onChange={(e) => setNetworkUrl(e.target.value)}
                        placeholder="https://example.com or http://127.0.0.1:8000"
                        className="flex-1 px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                      />
                      <KokonutSpringButton
                        type="submit"
                        disabled={isAuditingNetwork || !networkUrl.trim()}
                        className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                      >
                        {isAuditingNetwork ? <RefreshCw size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                        {isAuditingNetwork ? 'Auditing...' : 'Run Network Audit'}
                      </KokonutSpringButton>
                    </div>
                    {networkError && (
                      <p className="text-xs text-danger-offensive font-medium">{networkError}</p>
                    )}
                  </form>

                  {networkReport ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest space-y-1">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">DNS & Endpoint</span>
                          <div className="text-xs font-mono font-bold text-on-surface truncate">{networkReport.resolved_ip}</div>
                          <p className="text-[11px] text-text-muted">HTTP Status: {networkReport.http_status}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest space-y-1">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold flex items-center gap-1">
                            <Lock size={11} /> TLS / SSL Status
                          </span>
                          <div className={`text-xs font-bold ${networkReport.tls?.status === 'VALID_TLS' ? 'text-success-defensive' : 'text-danger-offensive'}`}>
                            {networkReport.tls?.status}
                          </div>
                          <p className="text-[11px] text-text-muted truncate" title={networkReport.tls?.details}>{networkReport.tls?.details}</p>
                        </div>
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest space-y-1">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold">CORS & Banner</span>
                          <div className="text-xs font-mono text-on-surface truncate">
                            CORS: {networkReport.cors_origin || 'Restricted'}
                          </div>
                          <p className="text-[11px] text-text-muted truncate">
                            Server: {networkReport.server_banner || 'Hidden'}
                          </p>
                        </div>
                      </div>

                      <div className="border border-outline-variant rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface">
                          OWASP Security Headers Checklist
                        </div>
                        <div className="divide-y divide-outline-variant">
                          {networkReport.header_checks.map((hc, idx) => (
                            <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-mono font-bold text-on-surface">{hc.header}</div>
                                <div className="text-[11px] text-text-muted">{hc.description}</div>
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 ${
                                  hc.present
                                    ? 'bg-success-defensive/10 text-success-defensive'
                                    : 'bg-error-container text-danger-offensive'
                                }`}
                              >
                                {hc.present ? 'PASS' : 'MISSING'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {networkReport.patch && (
                        <div className="p-3.5 rounded-xl bg-success-defensive/5 border border-success-defensive/25 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-success-defensive">
                            <Sparkles size={14} />
                            Auto-Generated Hardening Patch ({networkReport.patch.cwe || 'Security Headers'})
                          </div>
                          <p className="text-xs text-on-surface">{networkReport.patch.explanation}</p>
                          {networkReport.patch.diff && (
                            <pre className="p-2.5 rounded-lg bg-surface text-[11px] font-mono text-on-surface overflow-x-auto border border-outline-variant">
                              {networkReport.patch.diff}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-14 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
                      Enter a target URL above and click <strong>Run Network Audit</strong> to inspect TLS, DNS, and HTTP security headers. (For Nmap, OSINT & Footprinting, open <strong>Scans & Workers</strong> in the sidebar.)
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: BROKEN LINKS, CONNECTED URLS & PHISHING DETECTOR */}
              {workspaceTab === 'broken_links' && (
                <div className="space-y-4 flex-1">
                  <form
                    onSubmit={handleRunLinksPhishingAudit}
                    className="p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-3"
                  >
                    <div>
                      <h3 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <AlertTriangle size={15} className="text-warning-mid" />
                        Broken Link Checker, Connected URLs & Phishing Link Detector
                      </h3>
                      <p className="text-[11px] text-text-muted mt-0.5">
                        Tracks every internal and external URL connected to this target, finds broken links with remediation steps, and flags phishing or suspicious links.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={networkUrl}
                        onChange={(e) => setNetworkUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="flex-1 px-3 py-2 rounded-lg bg-surface border border-outline-variant text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
                      />
                      <KokonutSpringButton
                        type="submit"
                        disabled={isAuditingLinks || (!networkUrl.trim() && !selectedProject?.folder_path?.startsWith('http'))}
                        className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                      >
                        {isAuditingLinks ? <RefreshCw size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                        {isAuditingLinks ? 'Crawling URLs...' : 'Scan Broken Links & Phishing'}
                      </KokonutSpringButton>
                    </div>
                    {linksError && <p className="text-xs text-danger-offensive font-medium">{linksError}</p>}
                  </form>

                  {linksAuditReport ? (
                    <div className="space-y-4">
                      {/* KPI Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold block">Connected URLs</span>
                          <span className="text-lg font-black text-primary font-mono">{linksAuditReport.total_connected || 0}</span>
                          <span className="text-[10px] text-text-muted block">{linksAuditReport.internal_count} internal • {linksAuditReport.external_count} external</span>
                        </div>
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold block">Broken Links</span>
                          <span className={`text-lg font-black font-mono ${(linksAuditReport.broken_count || 0) > 0 ? 'text-danger-offensive' : 'text-success-defensive'}`}>
                            {linksAuditReport.broken_count || 0}
                          </span>
                          <span className="text-[10px] text-text-muted block">4xx / 5xx / Mixed / Dead</span>
                        </div>
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold block">Phishing / Suspicious</span>
                          <span className={`text-lg font-black font-mono ${(linksAuditReport.phishing_count || 0) > 0 ? 'text-danger-offensive' : 'text-success-defensive'}`}>
                            {linksAuditReport.phishing_count || 0}
                          </span>
                          <span className="text-[10px] text-text-muted block">Threat heuristic check</span>
                        </div>
                        <div className="p-3 rounded-xl border border-outline-variant bg-surface-container-lowest">
                          <span className="text-[10px] uppercase tracking-wider text-text-muted font-semibold block">Target Domain</span>
                          <span className="text-xs font-mono font-bold text-on-surface truncate block mt-1">{linksAuditReport.hostname}</span>
                        </div>
                      </div>

                      {/* Phishing & Suspicious Links */}
                      <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                        <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                          <span>Phishing & Suspicious Link Alerts</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${(linksAuditReport.phishing_count || 0) > 0 ? 'bg-error-container text-danger-offensive' : 'bg-success-defensive/10 text-success-defensive'}`}>
                            {linksAuditReport.phishing_count || 0} Flagged
                          </span>
                        </div>
                        {(linksAuditReport.phishing_links || []).length === 0 ? (
                          <div className="p-4 text-xs text-success-defensive font-medium">No phishing or suspicious URLs detected among connected links.</div>
                        ) : (
                          <div className="divide-y divide-outline-variant">
                            {linksAuditReport.phishing_links.map((pl, idx) => (
                              <div key={idx} className="p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-on-surface break-all">[{pl.tag}] {pl.url}</span>
                                  <span className="px-2 py-0.5 rounded bg-error-container text-danger-offensive text-[10px] font-bold shrink-0">
                                    {pl.phishing_status.replace('_', ' ')}
                                  </span>
                                </div>
                                <div className="text-[11px] text-text-secondary">{(pl.phishing_reasons || []).join(' • ')}</div>
                                <div className="text-[11px] text-success-defensive font-mono">Fix: {pl.phishing_fix}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Broken Links & Fix Guide */}
                      <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                        <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface flex items-center justify-between">
                          <span>Broken Links & Remediation Guide</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${(linksAuditReport.broken_count || 0) > 0 ? 'bg-error-container text-danger-offensive' : 'bg-success-defensive/10 text-success-defensive'}`}>
                            {linksAuditReport.broken_count || 0} Broken
                          </span>
                        </div>
                        {(linksAuditReport.broken_links || []).length === 0 ? (
                          <div className="p-4 text-xs text-success-defensive font-medium">All crawled links returned healthy HTTP responses.</div>
                        ) : (
                          <div className="divide-y divide-outline-variant">
                            {linksAuditReport.broken_links.map((bl, idx) => (
                              <div key={idx} className="p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-on-surface break-all">[{bl.tag}] {bl.url}</span>
                                  <span className="px-2 py-0.5 rounded bg-error-container text-danger-offensive text-[10px] font-bold shrink-0">
                                    {bl.mixed_content ? 'MIXED HTTP' : `HTTP ${bl.status || 'ERR'}`}
                                  </span>
                                </div>
                                <div className="text-[11px] text-success-defensive bg-success-defensive/5 border border-success-defensive/20 rounded px-2.5 py-1.5 font-mono">
                                  Fix: {bl.broken_fix}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* All Connected URLs Tracker */}
                      <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface-container-lowest">
                        <div className="px-3.5 py-2.5 bg-surface-container-low border-b border-outline-variant text-xs font-bold text-on-surface">
                          All Connected URLs Tracked ({linksAuditReport.total_connected || 0})
                        </div>
                        <div className="overflow-x-auto max-h-72 overflow-y-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-surface-container-low border-b border-outline-variant text-[10px] text-text-muted">
                              <tr>
                                <th className="p-2">Tag</th>
                                <th className="p-2">Connected URL</th>
                                <th className="p-2">Scope</th>
                                <th className="p-2">HTTP</th>
                                <th className="p-2">Phishing Check</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-outline-variant text-[11px]">
                              {(linksAuditReport.connected_urls || []).map((cu, idx) => (
                                <tr key={idx}>
                                  <td className="p-2 font-mono font-bold text-primary">{cu.tag}</td>
                                  <td className="p-2 font-mono text-on-surface break-all max-w-md">{cu.url}</td>
                                  <td className="p-2">{cu.is_external ? 'External' : 'Internal'}</td>
                                  <td className="p-2 font-mono">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${cu.ok ? 'bg-success-defensive/10 text-success-defensive' : 'bg-error-container text-danger-offensive'}`}>
                                      {cu.status || 'ERR'}
                                    </span>
                                  </td>
                                  <td className="p-2">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      cu.phishing_status === 'PHISHING_RISK' ? 'bg-red-500/15 text-red-500' :
                                      cu.phishing_status === 'SUSPICIOUS' ? 'bg-amber-500/15 text-amber-500' :
                                      'bg-emerald-500/15 text-emerald-500'
                                    }`}>
                                      {cu.phishing_status.replace('_', ' ')}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="py-14 text-center text-xs text-text-muted border border-dashed border-outline-variant rounded-xl">
                      Click <strong>Scan Broken Links & Phishing</strong> above to crawl connected URLs, detect broken links with fix guides, and flag phishing links.
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
              <FolderOpen size={40} className="text-primary opacity-70" />
              <h3 className="font-headline-sm text-headline-sm text-on-surface">No Project Selected</h3>
              <p className="text-xs text-text-muted max-w-md">
                Open a project folder on the left to browse its file tree, run the scan environment, execute security validation scripts, and view AI chat history.
              </p>
            </div>
          )}
        </div>
      </div>

      <AIPatchModal
        isOpen={!!patchFinding}
        onClose={() => setPatchFinding(null)}
        finding={patchFinding}
      />
    </main>
  )
}
