/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: "#14161b",
          surface: "#1e2128",
          accent: "#dfe31d"
        }
      },
      fontFamily: {
        oswald: ["var(--font-oswald)", "Oswald", "Arial Narrow", "sans-serif"]
      }
    }
  },
  plugins: []
};
