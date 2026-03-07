/** @type {import('tailwindcss').Config} */
export default {
    content: [
      "./index.html",
      "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
      extend: {
        colors: {
          'brand-green': '#E00846',
          'brand-navy': '#131C32',
          'brand-navy-light': '#26A7DA',
          'brand-navy-dark': '#365270',
        }
      },
    },
    plugins: [],
  }