module.exports = {
  content: ["./src/**/*.{jsx,js}", "./index.html"],
  theme: {
    extend: {
      colors: {
        bg: {
          primary:   "#0d0d0d",
          secondary: "#141414",
          tertiary:  "#1c1c1c",
          elevated:  "#222222",
        },
        border: {
          subtle:    "#1f1f1f",
          default:   "#2a2a2a",
          strong:    "#3a3a3a",
        },
        text: {
          primary:   "#e8e8e8",
          secondary: "#a0a0a0",
          muted:     "#5a5a5a",
        },
        accent: {
          blue:      "#3b82f6",
          blueHover: "#2563eb",
          green:     "#22c55e",
          amber:     "#f59e0b",
          red:       "#ef4444",
          purple:    "#a78bfa",
        },
      },
      fontFamily: {
        sans: ["'DM Sans'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      borderRadius: {
        DEFAULT: "8px",
        lg: "12px",
        xl: "16px",
      },
    },
  },
  plugins: [],
}
