const THEME_STORAGE_KEY = 'sentronix_theme_config'

export const DEFAULT_THEME_CONFIG = {
  mode: 'light', // 'light' | 'dark' | 'custom'
  customBase: 'dark', // 'light' | 'dark'
  primary: '#372d8a',
  background: '#f9f9f8',
  surface: '#ffffff',
  text: '#1a1c1c',
}

export const THEME_PRESETS = [
  { name: 'SentroniX Indigo', primary: '#372d8a', background: '#f9f9f8', surface: '#ffffff', text: '#1a1c1c', base: 'light' },
  { name: 'Midnight Cyber', primary: '#8b80f9', background: '#0d0f14', surface: '#151821', text: '#eef0f7', base: 'dark' },
  { name: 'Emerald Ops', primary: '#10b981', background: '#0b1412', surface: '#111f1c', text: '#ecfdf5', base: 'dark' },
  { name: 'Crimson Red Team', primary: '#e11d48', background: '#160d11', surface: '#221319', text: '#fff1f2', base: 'dark' },
  { name: 'Oceanic Slate', primary: '#0284c7', background: '#f0f7ff', surface: '#ffffff', text: '#0f172a', base: 'light' },
]

function hexToRgbTuple(hex) {
  if (!hex || typeof hex !== 'string') return null
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    return [r, g, b]
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if ([r, g, b].some(Number.isNaN)) return null
    return [r, g, b]
  }
  return null
}

function mixRgb(a, b, weightA) {
  return [
    Math.round(a[0] * weightA + b[0] * (1 - weightA)),
    Math.round(a[1] * weightA + b[1] * (1 - weightA)),
    Math.round(a[2] * weightA + b[2] * (1 - weightA)),
  ]
}

const CUSTOM_CSS_KEYS = [
  '--sx-primary', '--sx-primary-container', '--sx-surface-tint', '--sx-on-primary',
  '--sx-accent-soft', '--sx-background', '--sx-surface', '--sx-surface-container-lowest',
  '--sx-surface-container-low', '--sx-surface-container', '--sx-surface-container-high',
  '--sx-surface-hover', '--sx-on-background', '--sx-on-surface',
]

export function getThemeConfig() {
  if (typeof window === 'undefined') return DEFAULT_THEME_CONFIG
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (!raw) return DEFAULT_THEME_CONFIG
    return { ...DEFAULT_THEME_CONFIG, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_THEME_CONFIG
  }
}

export function applyThemeConfig(config) {
  if (typeof document === 'undefined') return
  const merged = { ...DEFAULT_THEME_CONFIG, ...config }
  const root = document.documentElement

  // Clear previous inline custom overrides
  CUSTOM_CSS_KEYS.forEach((k) => root.style.removeProperty(k))

  const isDark = merged.mode === 'dark' || (merged.mode === 'custom' && merged.customBase === 'dark')
  root.classList.toggle('dark', isDark)
  root.setAttribute('data-theme', merged.mode)

  if (merged.mode === 'custom') {
    const pRgb = hexToRgbTuple(merged.primary) || [55, 45, 138]
    const bgRgb = hexToRgbTuple(merged.background) || (isDark ? [13, 15, 20] : [249, 249, 248])
    const surfRgb = hexToRgbTuple(merged.surface) || (isDark ? [21, 24, 33] : [255, 255, 255])
    const txtRgb = hexToRgbTuple(merged.text) || (isDark ? [238, 240, 247] : [26, 28, 28])

    const accentSoft = mixRgb(pRgb, surfRgb, isDark ? 0.24 : 0.12)
    const containerLow = mixRgb(txtRgb, surfRgb, isDark ? 0.06 : 0.04)
    const containerHigh = mixRgb(txtRgb, surfRgb, isDark ? 0.12 : 0.08)
    const primaryContainer = mixRgb(pRgb, isDark ? [255, 255, 255] : [0, 0, 0], 0.82)
    const lum = (0.299 * pRgb[0] + 0.587 * pRgb[1] + 0.114 * pRgb[2]) / 255
    const onPrimary = lum > 0.62 ? [15, 18, 25] : [255, 255, 255]

    root.style.setProperty('--sx-primary', pRgb.join(' '))
    root.style.setProperty('--sx-primary-container', primaryContainer.join(' '))
    root.style.setProperty('--sx-surface-tint', pRgb.join(' '))
    root.style.setProperty('--sx-on-primary', onPrimary.join(' '))
    root.style.setProperty('--sx-accent-soft', accentSoft.join(' '))
    root.style.setProperty('--sx-background', bgRgb.join(' '))
    root.style.setProperty('--sx-surface', surfRgb.join(' '))
    root.style.setProperty('--sx-surface-container-lowest', surfRgb.join(' '))
    root.style.setProperty('--sx-surface-container-low', containerLow.join(' '))
    root.style.setProperty('--sx-surface-container', containerLow.join(' '))
    root.style.setProperty('--sx-surface-container-high', containerHigh.join(' '))
    root.style.setProperty('--sx-surface-hover', containerLow.join(' '))
    root.style.setProperty('--sx-on-background', txtRgb.join(' '))
    root.style.setProperty('--sx-on-surface', txtRgb.join(' '))
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(merged))
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('sentronix-theme-changed', { detail: merged }))
}

export function initTheme() {
  applyThemeConfig(getThemeConfig())
}
