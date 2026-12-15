export default {
  content: ["./index.html", "./src/**/*.{js,ts,tsx,html}"],
  theme: {
    extend: {
      colors: {
        school: {
          navy: "rgb(var(--school-rgb, 15 118 110) / <alpha-value>)",
          sky: "#f1f5f9",
          green: "rgb(var(--school-rgb, 15 118 110) / <alpha-value>)",
          gold: "#F7B51B",
          leaf: "#12756b",
          bark: "#192d41",
          cream: "#ffffff",
          red: "#d92d20"
        }
      },
      boxShadow: {
        soft: "0 18px 50px rgba(8, 123, 43, .10)"
      }
    }
  }
};
