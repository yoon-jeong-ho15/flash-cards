/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        border: token("border"),
        input: token("input"),
        ring: token("ring"),
        background: token("background"),
        foreground: token("foreground"),
        overlay: token("overlay"),
        study: token("study"),
        track: token("track"),
        icon: token("icon"),
        tint: token("tint"),
        primary: {
          DEFAULT: token("primary"),
          foreground: token("primary-foreground"),
          pressed: token("primary-pressed"),
        },
        secondary: {
          DEFAULT: token("secondary"),
          foreground: token("secondary-foreground"),
        },
        destructive: {
          DEFAULT: token("destructive"),
          foreground: token("destructive-foreground"),
          soft: token("danger-soft"),
        },
        success: {
          DEFAULT: token("success"),
          foreground: token("success-foreground"),
          soft: token("success-soft"),
          border: token("success-border"),
        },
        warm: {
          DEFAULT: token("warm"),
          soft: token("warm-soft"),
        },
        caution: {
          DEFAULT: token("caution"),
          soft: token("caution-soft"),
        },
        highlight: {
          DEFAULT: token("highlight"),
          foreground: token("highlight-foreground"),
        },
        muted: {
          DEFAULT: token("muted"),
          foreground: token("muted-foreground"),
        },
        accent: {
          DEFAULT: token("accent"),
          foreground: token("accent-foreground"),
          border: token("accent-border"),
        },
        popover: {
          DEFAULT: token("popover"),
          foreground: token("popover-foreground"),
        },
        card: {
          DEFAULT: token("card"),
          foreground: token("card-foreground"),
        },
        // The folder color set by the closest `data-tone`, see index.css.
        tone: {
          DEFAULT: token("tone"),
          foreground: token("tone-foreground"),
          tint: token("tone-tint"),
          track: token("tone-track"),
        },
      },
      borderColor: {
        DEFAULT: token("border"),
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 6px)",
        control: "14px",
        card: "18px",
        sheet: "28px",
      },
      boxShadow: {
        low: "var(--shadow-low)",
        card: "var(--shadow-card)",
        raised: "var(--shadow-raised)",
      },
      fontFamily: {
        sans: [
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
}
