/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './app/**/*.{js,jsx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace']
      },
      colors: {
        brand: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          900: '#0c4a6e'
        },
        surface: {
          950: '#020617',
          900: '#0a0f1e',
          850: '#0d1424',
          800: '#111827',
          700: '#1e293b',
          600: '#334155'
        }
      },
      boxShadow: {
        panel: '0 0 0 1px rgba(148,163,184,0.06), 0 20px 45px rgba(2,6,23,0.6)',
        glow: '0 0 20px rgba(14,165,233,0.35), 0 0 60px rgba(14,165,233,0.15)',
        'glow-sm': '0 0 10px rgba(14,165,233,0.25)',
        'glow-green': '0 0 20px rgba(16,185,129,0.35), 0 0 60px rgba(16,185,129,0.15)',
        'glow-rose': '0 0 20px rgba(244,63,94,0.35)',
        'glow-amber': '0 0 20px rgba(245,158,11,0.35)',
        inner: 'inset 0 1px 0 rgba(255,255,255,0.05)'
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'mesh-gradient': 'radial-gradient(ellipse at top, rgba(14,165,233,0.18) 0%, transparent 60%), radial-gradient(ellipse at bottom right, rgba(99,102,241,0.12) 0%, transparent 50%), radial-gradient(ellipse at bottom left, rgba(16,185,129,0.08) 0%, transparent 50%)'
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow-pulse': 'glow-pulse 2s ease-in-out infinite',
        'slide-in': 'slide-in 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
        'flow': 'flow 1.5s ease-in-out infinite',
        'shimmer': 'shimmer 2.5s linear infinite',
        'count-up': 'count-up 0.5s ease-out',
        'fade-in': 'fade-in 0.3s ease-out',
        'bounce-in': 'bounce-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)',
        'spin-slow': 'spin 4s linear infinite',
        'particle': 'particle 1.4s ease-out forwards',
        'stage-active': 'stage-active 0.6s ease-in-out'
      },
      keyframes: {
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 15px rgba(14,165,233,0.2), 0 0 40px rgba(14,165,233,0.05)' },
          '50%': { boxShadow: '0 0 30px rgba(14,165,233,0.5), 0 0 80px rgba(14,165,233,0.25)' }
        },
        'slide-in': {
          '0%': { opacity: '0', transform: 'translateY(-12px) scale(0.96)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' }
        },
        'flow': {
          '0%': { transform: 'translateX(-100%)', opacity: '0' },
          '50%': { opacity: '1' },
          '100%': { transform: 'translateX(100%)', opacity: '0' }
        },
        'shimmer': {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        'bounce-in': {
          '0%': { opacity: '0', transform: 'scale(0.5)' },
          '100%': { opacity: '1', transform: 'scale(1)' }
        },
        'particle': {
          '0%': { opacity: '1', transform: 'translateX(0) scale(1)' },
          '60%': { opacity: '0.8', transform: 'translateX(80px) scale(0.8)' },
          '100%': { opacity: '0', transform: 'translateX(140px) scale(0.3)' }
        },
        'stage-active': {
          '0%': { boxShadow: '0 0 0 rgba(14,165,233,0)', transform: 'scale(1)' },
          '40%': { boxShadow: '0 0 35px rgba(14,165,233,0.6)', transform: 'scale(1.02)' },
          '100%': { boxShadow: '0 0 20px rgba(14,165,233,0.3)', transform: 'scale(1)' }
        }
      }
    }
  },
  plugins: []
};
