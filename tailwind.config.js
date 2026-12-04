/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#563517", // coffee brown
          dark: "#3d2510",
          light: "#86613f",
          soft: "#f3ebe2",
        },
        mist: {
          DEFAULT: "#e9e4de", // warm light grey
          dark: "#d4ccc2",
          light: "#f6f3ef",
        },
      },
    },
  },
  plugins: [],
};