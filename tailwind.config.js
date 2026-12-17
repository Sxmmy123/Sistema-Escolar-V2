import colors from "tailwindcss/colors.js";

// Las utilidades históricas de la interfaz siguen el colegio. Los estados de
// asistencia y las confirmaciones tienen una paleta independiente (positive).
const base = "rgb(var(--school-rgb, 40 85 217) / <alpha-value>)";
const matiz = (peso, fondo = "var(--theme-surface, white)") =>
  `color-mix(in srgb, color-mix(in srgb, var(--school-primary, #2855d9) ${peso}%, ${fondo}) calc(<alpha-value> * 100%), transparent)`;
const institucional = {
  50: matiz(7), 100: matiz(13), 200: matiz(25), 300: matiz(38), 400: matiz(65),
  500: matiz(92), 600: base, 700: base, 800: matiz(84, "#10192a"),
  900: matiz(65, "#10192a"), 950: matiz(42, "#10192a")
};

export default {
  content: ["./index.html", "./src/**/*.{js,ts,tsx,html}"],
  theme: {
    extend: {
      colors: {
        green: institucional, emerald: institucional, teal: institucional,
        positive: colors.green,
        school: {
          navy: base,
          sky: "#f1f5f9",
          green: base,
          gold: "#F7B51B",
          leaf: base,
          bark: "#192d41",
          cream: "#ffffff",
          red: "#d92d20"
        }
      },
      boxShadow: {
        soft: "0 2px 8px rgb(var(--school-rgb, 40 85 217) / .06)"
      }
    }
  }
};
