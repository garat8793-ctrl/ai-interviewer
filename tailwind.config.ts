import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172026",
        muted: "#69757f",
        line: "#dce3e8",
        panel: "#f6f9fa",
        teal: {
          50: "#eefafa",
          100: "#d4f1ef",
          600: "#087c7c",
          700: "#056767"
        },
        amber: {
          500: "#e69a00",
          600: "#c77f00"
        }
      },
      boxShadow: {
        soft: "0 12px 30px rgba(23, 32, 38, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
