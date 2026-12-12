/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-ui)'],
        body:    ['var(--font-ui)'],
        mono:    ['ui-monospace', 'monospace'],
      },
      colors: {
        // Theme-aware via CSS vars
        surface:  'var(--surface)',
        surface2: 'var(--surface2)',
        border:   'var(--border)',
        text:     'var(--text)',
        muted:    'var(--muted)',
        subtle:   'var(--subtle)',
        blue: {
          300: 'var(--transfer-ink)',
          500: 'rgb(var(--transfer-rgb) / <alpha-value>)',
        },
        violet: {
          300: 'var(--shared-ink)',
          400: 'var(--shared-ink)',
          500: 'rgb(var(--shared-rgb) / <alpha-value>)',
        },
        emerald: {
          400: 'var(--income)',
          500: 'rgb(var(--positive-rgb) / <alpha-value>)',
        },
        gold: {
          DEFAULT: 'rgb(var(--accent-rgb) / <alpha-value>)',
          light:   'var(--gold)',
          dark:    'var(--primary-hover)',
          pale:    'var(--gold-pale)',
        },
        income:  'var(--income)',
        expense: 'var(--expense)',
        // Dark theme palette (kept for explicit use)
        dark: {
          900: '#080c14',
          800: '#0d1220',
          700: '#111827',
          600: '#1a2336',
          500: '#243044',
          400: '#2e3d57',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-rgb) / <alpha-value>)',
          light:   'rgb(var(--accent-rgb) / <alpha-value>)',
          glow:    'rgb(var(--accent-rgb) / .15)',
        },
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '24px',
      },
      boxShadow: {
        'card':   '0 2px 12px 0 rgba(0,0,0,0.06)',
        'card-md':'0 4px 24px 0 rgba(0,0,0,0.10)',
        'gold':   '0 4px 20px 0 rgb(var(--accent-rgb) / .16)',
      },
    },
  },
  plugins: [],
}
