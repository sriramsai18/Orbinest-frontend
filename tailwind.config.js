/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx}", "./components/**/*.{js,jsx}", "./hooks/**/*.{js,jsx}", "./lib/**/*.{js,jsx}"],
  theme: {
    // These two replace Tailwind's own lists: one accent colour, one type scale.
    colors: {
      transparent: "transparent",
      current: "currentColor",
      accent: { DEFAULT: "#F97316", down: "#EA580C" },
      obsidian: "#09090B",
      carbon: "#0E0E11",
      alabaster: "#F4F4F5",
      slate: "#A1A1AA",
    },
    fontSize: {
      xs: ["var(--text-xs)", "1.5"],
      sm: ["var(--text-sm)", "1.5"],
      base: ["var(--text-base)", "1.6"],
      lg: ["var(--text-lg)", "1.45"],
      xl: ["var(--text-xl)", "1.3"],
      "2xl": ["var(--text-2xl)", "1.2"],
      "3xl": ["var(--text-3xl)", "1.12"],
      display: ["var(--text-display)", "1.06"],
    },
    extend: {
      fontFamily: { sans: ["var(--font-body)"], mono: ["var(--font-mono)"] },
    },
  },
  plugins: [],
};
