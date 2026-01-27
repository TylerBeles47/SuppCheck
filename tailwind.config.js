/** @type {import('tailwindcss').Config} */
export default {
    content: [
      "./index.html",
      "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
      extend: {
        colors: {
          'brand-green': '#A4CF2C',
          'brand-navy': '#143E71',
          'brand-navy-light': '#1a5594',
          'brand-navy-dark': '#0f2f54',
        }
      },
    },
    plugins: [],
  }