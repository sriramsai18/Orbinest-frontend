/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./hooks/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        gold: {
          50:  "#FFF7E6",
          100: "#FBE8C1",
          200: "#F2D391",
          300: "#E8BE66",
          400: "#D9A94A",
          500: "#B9975B",
          600: "#9A7A3D",
          700: "#6E5521",
        },
        "amber-glow": "#FF9500",
        ink: "#0A0A0A",
      },
      fontFamily: {
        display: ["var(--font-display)"],
      },
      keyframes: {
        "spin-slow":    { from: { transform: "rotate(0deg)" },   to: { transform: "rotate(360deg)" } },
        "spin-reverse": { from: { transform: "rotate(360deg)" }, to: { transform: "rotate(0deg)" } },
        twinkle: {
          "0%,100%": { opacity: "0.2", transform: "scale(1)" },
          "50%":     { opacity: "0.9", transform: "scale(1.4)" },
        },
        "pulse-glow": {
          "0%,100%": { opacity: "0.55", transform: "scale(1)" },
          "50%":     { opacity: "0.85", transform: "scale(1.06)" },
        },
      },
      animation: {
        "spin-slow":    "spin-slow 18s linear infinite",
        "spin-reverse": "spin-reverse 26s linear infinite",
        twinkle:        "twinkle 3.6s ease-in-out infinite",
        "pulse-glow":   "pulse-glow 4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
}
