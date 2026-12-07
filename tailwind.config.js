/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        ink: { DEFAULT: '#1c1917', muted: '#57534e', faint: '#a8a29e' },
        line: '#e7e5e4',
        canvas: '#fafaf9',
        brand: { DEFAULT: '#1f3a5f', soft: '#e8eef5' },
        good: { DEFAULT: '#2f6b4f', soft: '#e6f1eb' },
        warn: { DEFAULT: '#9a6a12', soft: '#fbf1dc' },
        bad: { DEFAULT: '#a33a2f', soft: '#f8e6e3' },
      },
    },
  },
  plugins: [],
}
