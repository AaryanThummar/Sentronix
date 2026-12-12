import React, { useState, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { 
  Plus, LayoutDashboard, FileText, Settings, 
  PanelLeftClose, PanelLeftOpen, FolderOpen, ShieldCheck, ScanSearch, Sparkles, ExternalLink 
} from 'lucide-react'
import DashboardPage from './pages/DashboardPage'
import LandingPage from './pages/LandingPage'
import ProjectsPage from './pages/ProjectsPage'
import BlueTeamPage from './pages/BlueTeamPage'
import ScansPage from './pages/ScansPage'
import ReportsPage from './pages/ReportsPage'
import SettingsPage from './pages/SettingsPage'

import NotificationCenter from './components/NotificationCenter'
import UserProfileDropdown from './components/UserProfileDropdown'
import GlobalSearchBar from './components/GlobalSearchBar'
import ThemeSwitcher from './components/ThemeSwitcher'
import { KokonutPageTransition } from './components/kokonut/MotionPrimitives'
import { PopupDialogHost } from './components/kokonut/PopupDialog'

// Kokonut UI-style animated nav link with shared layoutId active pill
function NavLink({ to, icon: Icon, label, collapsed = false }) {
  const location = useLocation()
  const isActive = location.pathname === to

  return (
    <Link
      to={to}
      title={collapsed ? label : undefined}
      aria-label={label}
      className={`relative flex items-center ${collapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-lg transition-colors duration-200 group`}
    >
      {isActive && (
        <motion.span
          layoutId="kokonut-sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="absolute inset-0 rounded-lg bg-accent-soft border-r-2 border-primary"
        />
      )}
      <Icon
        size={20}
        className={`relative z-10 flex-shrink-0 transition-transform duration-200 group-hover:scale-110 ${
          isActive ? 'text-primary' : 'text-on-surface-variant group-hover:text-primary'
        }`}
      />
      {!collapsed && (
        <motion.span
          initial={{ opacity: 0, x: -4 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -4 }}
          transition={{ duration: 0.18 }}
          className={`relative z-10 font-label-md text-label-md whitespace-nowrap ${
            isActive ? 'text-primary font-bold' : 'text-on-surface-variant group-hover:text-primary'
          }`}
        >
          {label}
        </motion.span>
      )}
    </Link>
  )
}

// Mobile Bottom Navigation Bar for touchscreens & mobile viewports
function MobileNavBar() {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface/95 backdrop-blur-lg border-t border-outline-variant flex items-center justify-around py-2 px-1 shadow-xl">
      <MobileNavLink to="/dashboard" icon={LayoutDashboard} label="Dashboard" />
      <MobileNavLink to="/projects" icon={FolderOpen} label="Projects" />
      <MobileNavLink to="/defense" icon={ShieldCheck} label="Blue Team" />
      <MobileNavLink to="/scans" icon={ScanSearch} label="Scans" />
      <MobileNavLink to="/reports" icon={FileText} label="Reports" />
      <MobileNavLink to="/settings" icon={Settings} label="Settings" />
    </nav>
  )
}

function MobileNavLink({ to, icon: Icon, label }) {
  const location = useLocation()
  const isActive = location.pathname === to

  return (
    <Link 
      to={to} 
      className={`relative flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-xs transition-colors duration-150 active:scale-95 ${
        isActive 
          ? 'text-primary font-bold' 
          : 'text-on-surface-variant hover:text-primary'
      }`}
    >
      {isActive && (
        <motion.span
          layoutId="kokonut-mobile-active-pill"
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className="absolute inset-0 rounded-lg bg-accent-soft"
        />
      )}
      <Icon size={18} className="relative z-10" />
      <span className="relative z-10 text-[10px] tracking-tight">{label}</span>
    </Link>
  )
}

function AppLayout() {
  const location = useLocation()
  const isLandingPage = location.pathname === '/'
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sentronix_sidebar_collapsed') === 'true'
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('sentronix_sidebar_collapsed', String(isSidebarCollapsed))
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [isSidebarCollapsed])

  if (isLandingPage) {
    return (
      <Routes location={location}>
        <Route path="/" element={<LandingPage />} />
      </Routes>
    )
  }

  return (
    <div className="bg-background text-on-background font-body-md min-h-screen flex antialiased w-full max-w-full overflow-x-hidden">
      {/* SideNavBar (Desktop & Large Tablets) with Kokonut UI spring width animation */}
      <motion.nav
        animate={{ width: isSidebarCollapsed ? 80 : 256 }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
        className={`hidden md:flex flex-col py-6 bg-surface fixed left-0 top-0 h-screen border-r-[0.5px] border-outline-variant z-50 overflow-hidden ${
          isSidebarCollapsed ? 'px-3 items-center' : 'px-4'
        }`}
      >
        <div className={`mb-6 flex items-center w-full ${isSidebarCollapsed ? 'flex-col gap-3' : 'justify-between px-1 gap-1.5'}`}>
          <Link to="/" title="SentroniX Landing Page" className="flex items-center gap-2.5 min-w-0 cursor-pointer">
            <motion.img
              whileHover={{ rotate: [0, -6, 6, 0] }}
              transition={{ duration: 0.4 }}
              alt="Sentronix Shield Logo"
              className="w-9 h-9 rounded-lg object-contain flex-shrink-0"
              src="/loooogo2.png"
            />
            {!isSidebarCollapsed && (
              <motion.div
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="text-lg leading-tight font-bold text-primary tracking-tight whitespace-nowrap">SENTRONIX</h1>
                <p className="font-label-md text-[11px] text-text-muted whitespace-nowrap">Purple Team AI</p>
              </motion.div>
            )}
          </Link>
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-hover transition-colors flex-shrink-0"
          >
            {isSidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </motion.button>
        </div>
        
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }} className="w-full mb-8">
          <Link 
            to="/scans"
            title={isSidebarCollapsed ? 'New Scan' : undefined}
            aria-label="New Scan"
            className={`w-full bg-primary text-on-primary py-2 rounded-lg font-label-md text-label-md flex items-center justify-center gap-2 hover:bg-primary-container transition-colors shadow-sm ${
              isSidebarCollapsed ? 'px-2' : 'px-4'
            }`}
          >
            <Plus size={18} className="flex-shrink-0" />
            {!isSidebarCollapsed && <span className="whitespace-nowrap">New Scan</span>}
          </Link>
        </motion.div>
        
        <ul className="flex flex-col gap-1 w-full flex-grow">
          {!isSidebarCollapsed && (
            <li className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">Workspace</li>
          )}
          <li><NavLink to="/dashboard" icon={LayoutDashboard} label="Dashboard" collapsed={isSidebarCollapsed} /></li>
          <li><NavLink to="/projects" icon={FolderOpen} label="Projects" collapsed={isSidebarCollapsed} /></li>
          {!isSidebarCollapsed && (
            <li className="px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">Defense &amp; Recon</li>
          )}
          <li><NavLink to="/defense" icon={ShieldCheck} label="Blue Team Defense" collapsed={isSidebarCollapsed} /></li>
          <li><NavLink to="/scans" icon={ScanSearch} label="Scans & Workers" collapsed={isSidebarCollapsed} /></li>
          {!isSidebarCollapsed && (
            <li className="px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">Governance</li>
          )}
          <li><NavLink to="/reports" icon={FileText} label="Reports" collapsed={isSidebarCollapsed} /></li>
          <li><NavLink to="/settings" icon={Settings} label="Settings" collapsed={isSidebarCollapsed} /></li>
        </ul>

        <div className="pt-3 mt-3 border-t border-outline-variant/70 w-full">
          <Link
            to="/"
            title="Product Landing Page"
            className={`w-full py-2 rounded-lg text-xs font-medium text-text-secondary hover:text-primary hover:bg-surface-hover transition-colors flex items-center ${
              isSidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
            }`}
          >
            <span className="flex items-center gap-2">
              <Sparkles size={15} className="text-primary flex-shrink-0" />
              {!isSidebarCollapsed && <span>Product Home</span>}
            </span>
            {!isSidebarCollapsed && (
              <span className="px-1.5 py-0.5 rounded bg-accent-soft text-primary font-mono text-[9px] font-bold">v2.4</span>
            )}
          </Link>
        </div>
      </motion.nav>

      {/* Main Content Area: Fluid percentage width on all screen sizes */}
      <div
        className={`flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden pb-16 md:pb-0 transition-all duration-300 ease-in-out ${
          isSidebarCollapsed ? 'md:ml-20 md:w-[calc(100%-5rem)]' : 'md:ml-64 md:w-[calc(100%-16rem)]'
        }`}
      >
        {/* TopAppBar */}
        <header className="sticky top-0 z-40 w-full bg-surface/80 backdrop-blur-md border-b-[0.5px] border-outline-variant flex items-center justify-between px-3 sm:px-6 md:px-8 h-16 gap-3 sm:gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0 max-w-md">
            <h2 className="font-headline-sm text-headline-sm font-bold text-primary md:hidden flex-shrink-0">Sentronix</h2>
            <GlobalSearchBar />
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            <Link
              to="/"
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-hover border border-outline-variant text-[11px] font-semibold text-text-secondary hover:text-primary transition-colors"
              title="Open SaaS Landing Page"
            >
              <ExternalLink size={12} />
              Product Site
            </Link>
            <ThemeSwitcher />
            <NotificationCenter />
            <UserProfileDropdown />
          </div>
        </header>

        <AnimatePresence mode="wait">
          <KokonutPageTransition key={location.pathname} className="flex-1 flex flex-col min-w-0">
            <Routes location={location}>
              <Route path="/" element={<LandingPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/defense" element={<BlueTeamPage />} />
              <Route path="/scans" element={<ScansPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </KokonutPageTransition>
        </AnimatePresence>
      </div>

      {/* Mobile Bottom Navigation for screens < 768px */}
      <MobileNavBar />
    </div>
  )
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Router>
        <AppLayout />
        <PopupDialogHost />
      </Router>
    </MotionConfig>
  )
}

export default App
