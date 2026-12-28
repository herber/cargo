/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/index.html', './src/view/**/*.js'],
  darkMode: 'class',
  theme: {
    // The system's own fonts, and nothing else.
    fontFamily: {
      sans: ['-apple-system', 'system-ui', 'sans-serif'],
      mono: ['ui-monospace', '"SF Mono"', 'Menlo', 'monospace']
    }
  },
  plugins: []
};
