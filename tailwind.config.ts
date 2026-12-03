import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#FAF9F7",
        ink: "#111214",
        body: "#3A3D42",
        muted: "#6B6F76",
        line: "#E7E5E0",
        lineHover: "#D4D0C8",
        paper: "#FFFFFF",
        tint: "#F3F1EC",
        accent: "#0F6E4F",
        accentHover: "#0B563D",
        accentSoft: "#ECF6F2",
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "Cambria", "Times New Roman", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(17, 18, 20, 0.04)",
        float: "0 8px 24px rgba(17, 18, 20, 0.08)",
      },
      borderRadius: {
        card: "14px",
      },
    },
  },
  plugins: [],
};

export default config;