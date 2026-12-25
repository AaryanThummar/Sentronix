import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Sun, Moon, Palette, Check, RotateCcw } from 'lucide-react'
import {
  getThemeConfig,
  applyThemeConfig,
  DEFAULT_THEME_CONFIG,
  THEME_PRESETS,
} from '../themeManager'

export default function ThemeSwitcher() {
  const [config, setConfig] = useState(() => getThemeConfig())
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    const onThemeChange = (e) => {
      if (e.detail) setConfig(e.detail)
    }
    window.addEventListener('sentronix-theme-changed', onThemeChange)
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('sentronix-theme-changed', onThemeChange)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const updateTheme = (partial) => {
    const next = { ...config, ...partial }
    setConfig(next)
    applyThemeConfig(next)
  }

  const ActiveIcon = config.mode === 'dark' ? Moon : config.mode === 'custom' ? Palette : Sun

  return (
    <div ref={menuRef} className="relative">
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setIsOpen((p) => !p)}
        title={`Theme: ${config.mode}`}
        aria-label="Theme settings"
        className="p-2 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary/40 text-on-surface-variant hover:text-primary transition-colors flex items-center justify-center"
      >
        <ActiveIcon size={17} className="text-primary" />
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 mt-2 w-80 z-50 bg-surface border border-outline-variant rounded-2xl shadow-2xl p-4 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                <Palette size={14} className="text-primary" />
                Appearance & Theme
              </span>
              <button
                type="button"
                onClick={() => updateTheme(DEFAULT_THEME_CONFIG)}
                title="Reset to default Light theme"
                className="text-[11px] text-text-muted hover:text-primary flex items-center gap-1"
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>

            {/* Mode Segmented Control */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant">
              {[
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'custom', label: 'Custom', Icon: Palette },
              ].map(({ id, label, Icon }) => {
                const active = config.mode === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateTheme({ mode: id })}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      active
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-text-secondary hover:text-on-surface'
                    }`}
                  >
                    <Icon size={13} />
                    {label}
                  </button>
                )
              })}
            </div>

            {/* Preset Swatches */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-text-muted">
                Quick Custom Presets
              </span>
              <div className="flex flex-wrap gap-1.5">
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
                    title={preset.name}
                    className="px-2 py-1 rounded-lg border border-outline-variant bg-surface-container-low hover:border-primary/50 text-[11px] text-on-surface flex items-center gap-1.5 transition-colors"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 flex-shrink-0"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <span className="truncate max-w-[96px]">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Color Pickers */}
            <div className="space-y-2.5 pt-2 border-t border-outline-variant">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-on-surface">Custom Colors</span>
                <div className="flex items-center gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => updateTheme({ mode: 'custom', customBase: 'light' })}
                    className={`px-2 py-0.5 rounded border ${
                      config.customBase === 'light'
                        ? 'bg-accent-soft text-primary border-primary/30 font-bold'
                        : 'border-outline-variant text-text-muted'
                    }`}
                  >
                    Light Base
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTheme({ mode: 'custom', customBase: 'dark' })}
                    className={`px-2 py-0.5 rounded border ${
                      config.customBase === 'dark'
                        ? 'bg-accent-soft text-primary border-primary/30 font-bold'
                        : 'border-outline-variant text-text-muted'
                    }`}
                  >
                    Dark Base
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'primary', label: 'Accent' },
                  { key: 'background', label: 'Background' },
                  { key: 'surface', label: 'Card Surface' },
                  { key: 'text', label: 'Text' },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-surface-container-low border border-outline-variant cursor-pointer hover:border-primary/40"
                  >
                    <span className="text-[11px] text-on-surface font-medium">{label}</span>
                    <input
                      type="color"
                      value={config[key]}
                      onChange={(e) => updateTheme({ mode: 'custom', [key]: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
