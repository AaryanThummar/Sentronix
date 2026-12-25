import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

let openDialogFn = null

export function showPopupAlert(message, { title = 'Notification', variant = 'info', confirmText = 'OK' } = {}) {
  if (!openDialogFn) return Promise.resolve(true)
  return new Promise((resolve) => {
    openDialogFn({
      type: 'alert',
      title,
      message,
      variant,
      confirmText,
      resolve,
    })
  })
}

export function showPopupConfirm(
  message,
  { title = 'Confirm Action', variant = 'warning', confirmText = 'Confirm', cancelText = 'Cancel' } = {}
) {
  if (!openDialogFn) return Promise.resolve(false)
  return new Promise((resolve) => {
    openDialogFn({
      type: 'confirm',
      title,
      message,
      variant,
      confirmText,
      cancelText,
      resolve,
    })
  })
}

export function PopupDialogHost() {
  const [dialog, setDialog] = useState(null)

  useEffect(() => {
    openDialogFn = (cfg) => setDialog(cfg)
    return () => {
      openDialogFn = null
    }
  }, [])

  useEffect(() => {
    if (!dialog) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        dialog.resolve(false)
        setDialog(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialog])

  const closeWith = (result) => {
    if (dialog?.resolve) dialog.resolve(result)
    setDialog(null)
  }

  const VariantIcon =
    dialog?.variant === 'success'
      ? CheckCircle2
      : dialog?.variant === 'warning' || dialog?.variant === 'danger'
      ? AlertTriangle
      : Info

  const iconColor =
    dialog?.variant === 'success'
      ? 'text-success-defensive bg-success-defensive/10 border-success-defensive/25'
      : dialog?.variant === 'warning' || dialog?.variant === 'danger'
      ? 'text-danger-offensive bg-error-container/40 border-danger-offensive/25'
      : 'text-primary bg-accent-soft border-primary/25'

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {dialog && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => closeWith(dialog.type === 'alert')}
          className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface border border-outline-variant rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-5 flex items-start gap-3.5">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${iconColor}`}>
                <VariantIcon size={20} />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-on-surface">{dialog.title}</h3>
                  <button
                    type="button"
                    onClick={() => closeWith(false)}
                    className="p-1 rounded-lg text-text-muted hover:text-on-surface hover:bg-surface-hover transition-colors"
                  >
                    <X size={15} />
                  </button>
                </div>
                <p className="text-xs text-text-secondary leading-relaxed">{dialog.message}</p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-surface-container-low border-t border-outline-variant flex items-center justify-end gap-2">
              {dialog.type === 'confirm' && (
                <button
                  type="button"
                  onClick={() => closeWith(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-hover transition-colors"
                >
                  {dialog.cancelText || 'Cancel'}
                </button>
              )}
              <button
                type="button"
                onClick={() => closeWith(true)}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors shadow-xs"
              >
                {dialog.confirmText || 'OK'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
