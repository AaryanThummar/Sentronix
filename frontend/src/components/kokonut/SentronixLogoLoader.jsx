import React from 'react'
import { motion } from 'motion/react'

/**
 * Custom animated SentroniX pixel-emblem loader resembling the website logo.
 * Supports both small inline button sizes (14-18px) and large modal/page loaders (40-56px).
 */
export default function SentronixLogoLoader({ size = 44, className = '' }) {
  const showOrbit = size >= 24

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center flex-shrink-0 ${className}`}
      role="status"
      aria-label="Loading"
    >
      {showOrbit && (
        <motion.svg
          viewBox="0 0 48 48"
          className="absolute inset-0 w-full h-full"
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 2.2, ease: 'linear' }}
        >
          <circle
            cx="24"
            cy="24"
            r="21"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="18 10 6 10"
            strokeLinecap="round"
            className="text-primary opacity-75"
          />
        </motion.svg>
      )}

      <motion.svg
        viewBox="0 0 16 16"
        style={{ width: showOrbit ? '68%' : '100%', height: showOrbit ? '68%' : '100%' }}
        shapeRendering="crispEdges"
        animate={
          showOrbit
            ? { scale: [0.95, 1.07, 0.95], rotate: [-4, 4, -4] }
            : { rotate: [0, 360] }
        }
        transition={
          showOrbit
            ? { repeat: Infinity, duration: 1.5, ease: 'easeInOut' }
            : { repeat: Infinity, duration: 1.4, ease: 'linear' }
        }
      >
        {/* Pixelated Outer Border */}
        <path
          fill="#2e1065"
          d="M5 1h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2V1z"
        />
        {/* Pixelated Purple Face Fill */}
        <path
          fill="#7c3aed"
          d="M5 2h6v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2H2V5h1V3h2V2z"
        />
        {/* Left X Eye & Right X Eye */}
        <motion.g
          fill="#1e0538"
          animate={{ opacity: [1, 0.45, 1] }}
          transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
        >
          <rect x="4" y="5" width="1" height="1" />
          <rect x="6" y="5" width="1" height="1" />
          <rect x="5" y="6" width="1" height="1" />
          <rect x="4" y="7" width="1" height="1" />
          <rect x="6" y="7" width="1" height="1" />

          <rect x="9" y="5" width="1" height="1" />
          <rect x="11" y="5" width="1" height="1" />
          <rect x="10" y="6" width="1" height="1" />
          <rect x="9" y="7" width="1" height="1" />
          <rect x="11" y="7" width="1" height="1" />
        </motion.g>
        {/* Pixel O Mouth */}
        <motion.path
          fill="#1e0538"
          d="M7 9h2v1h1v2H9v1H7v-1H6v-2h1V9z"
          animate={{ opacity: [0.85, 1, 0.85] }}
          transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
        />
        <rect x="7" y="10" width="2" height="2" fill="#7c3aed" />
      </motion.svg>
    </div>
  )
}
