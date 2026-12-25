import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronDown, Check } from 'lucide-react'

/**
 * Reusable Kokonut UI-styled animated dropdown replacing native <select> elements.
 * Adapts automatically to Light, Dark, and Custom themes via CSS-variable Tailwind tokens.
 */
export default function KokonutSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  className = '',
  buttonClassName = '',
  ariaLabel,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const selected = options.find((opt) => String(opt.value) === String(value))

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full bg-surface-container-low border border-outline-variant hover:border-primary/50 rounded-xl px-3 py-2 text-xs font-medium text-on-surface flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus:border-primary ${buttonClassName}`}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown
          size={15}
          className={`text-text-muted flex-shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-primary' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -5, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -5, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 mt-1.5 z-50 min-w-full w-max max-w-[min(90vw,580px)] bg-surface border border-outline-variant rounded-xl shadow-xl p-1 space-y-0.5 max-h-64 overflow-y-auto"
          >
            {options.map((opt) => {
              const isSelected = String(opt.value) === String(value)
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    onChange(opt.value)
                    setIsOpen(false)
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-accent-soft text-primary font-semibold border border-primary/25'
                      : 'text-on-surface hover:bg-surface-hover border border-transparent'
                  }`}
                >
                  <span className="whitespace-normal break-words leading-snug">{opt.label}</span>
                  {isSelected && <Check size={14} className="text-primary flex-shrink-0" />}
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
