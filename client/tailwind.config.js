/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
      },
      colors: {
        cream: {
          50: 'rgb(var(--c-surface-alt) / <alpha-value>)',
          100: 'rgb(var(--c-bg) / <alpha-value>)',
          200: 'rgb(var(--c-border) / <alpha-value>)',
          300: 'rgb(var(--c-border-strong) / <alpha-value>)',
        },
        ink: {
          900: 'rgb(var(--c-ink-900) / <alpha-value>)',
          800: 'rgb(var(--c-ink-800) / <alpha-value>)',
          700: 'rgb(var(--c-ink-700) / <alpha-value>)',
          600: 'rgb(var(--c-ink-600) / <alpha-value>)',
          500: 'rgb(var(--c-ink-500) / <alpha-value>)',
          400: 'rgb(var(--c-ink-400) / <alpha-value>)',
        },
        brand: {
          50: 'rgb(var(--c-brand-50) / <alpha-value>)',
          100: 'rgb(var(--c-brand-100) / <alpha-value>)',
          400: 'rgb(var(--c-brand-400) / <alpha-value>)',
          500: 'rgb(var(--c-brand-500) / <alpha-value>)',
          600: 'rgb(var(--c-brand-600) / <alpha-value>)',
          700: 'rgb(var(--c-brand-700) / <alpha-value>)',
        },
        kitchen: {
          bg: 'rgb(var(--c-kds-bg) / <alpha-value>)',
          surface: 'rgb(var(--c-kds-surface) / <alpha-value>)',
          elevated: 'rgb(var(--c-kds-elevated) / <alpha-value>)',
          border: 'rgb(var(--c-kds-border) / <alpha-value>)',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(22,22,26,0.04), 0 6px 20px rgba(22,22,26,0.05)',
        float: '0 12px 32px rgba(22,22,26,0.14)',
      },
      keyframes: {
        slideIn: {
          '0%': { opacity: 0, transform: 'translateY(12px) scale(0.97)' },
          '100%': { opacity: 1, transform: 'translateY(0) scale(1)' },
        },
        slideInRight: {
          '0%': { opacity: 0, transform: 'translateX(28px) scale(0.97)' },
          '100%': { opacity: 1, transform: 'translateX(0) scale(1)' },
        },
        fadeIn: {
          '0%': { opacity: 0 },
          '100%': { opacity: 1 },
        },
        pageEnter: {
          '0%': { opacity: 0, transform: 'translateY(10px)' },
          '100%': { opacity: 1, transform: 'translateY(0)' },
        },
        cardPop: {
          '0%': { opacity: 0, transform: 'translateY(14px) scale(0.97)' },
          '100%': { opacity: 1, transform: 'translateY(0) scale(1)' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(249, 115, 22, 0.5)' },
          '50%': { boxShadow: '0 0 0 9px rgba(249, 115, 22, 0)' },
        },
        pulseDanger: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(239, 68, 68, 0.5)' },
          '50%': { boxShadow: '0 0 0 8px rgba(239, 68, 68, 0)' },
        },
        ticketFlash: {
          '0%': { boxShadow: '0 0 0 0 rgba(232, 93, 42, 0.75)' },
          '70%': { boxShadow: '0 0 0 12px rgba(232, 93, 42, 0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(232, 93, 42, 0)' },
        },
        bellRing: {
          '0%, 100%': { transform: 'rotate(0deg)' },
          '10%': { transform: 'rotate(14deg)' },
          '20%': { transform: 'rotate(-12deg)' },
          '30%': { transform: 'rotate(8deg)' },
          '40%': { transform: 'rotate(-6deg)' },
          '50%': { transform: 'rotate(0deg)' },
        },
        badgePop: {
          '0%': { transform: 'scale(0.6)' },
          '70%': { transform: 'scale(1.15)' },
          '100%': { transform: 'scale(1)' },
        },
        floatSoft: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'slide-in': 'slideIn 260ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'slide-in-right': 'slideInRight 300ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fadeIn 200ms ease-out both',
        'page-enter': 'pageEnter 320ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'card-pop': 'cardPop 380ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'pulse-danger': 'pulseGlow 1.9s ease-in-out infinite',
        'pulse-sla': 'pulseDanger 1.7s ease-in-out infinite',
        'ticket-new': 'ticketFlash 1.4s ease-out 3',
        'bell-ring': 'bellRing 2.6s ease-in-out infinite',
        'badge-pop': 'badgePop 280ms cubic-bezier(0.34, 1.56, 0.64, 1) both',
        'float-soft': 'floatSoft 3.5s ease-in-out infinite',
        shimmer: 'shimmer 1.8s linear infinite',
      },
    },
  },
  plugins: [],
};
