export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#29243b',
        muted: '#77738a',
        lavender: { 50: '#f8f6ff', 100: '#eeeaff', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6' },
      },
      boxShadow: { soft: '0 12px 40px rgba(89, 70, 141, .07)' },
    },
  },
  plugins: [],
}
