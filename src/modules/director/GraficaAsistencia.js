// El SVG de reserva se conserva si falla el módulo o no hay conexión.
const urlEcharts = "https://cdn.jsdelivr.net/npm/echarts@6.0.0/dist/echarts.esm.min.js";
let revision = 0;
let desmontar;

export function retirarGrafica() {
  revision++;
  desmontar?.();
  desmontar = null;
}

export function opcionesAsistencia(puntos, color, compacto, oscuro, movimiento) {
  const texto = oscuro ? "#cbd5e1" : "#475569";
  const linea = oscuro ? "#334155" : "#e2e8f0";
  return {
    animation: movimiento, animationDuration: 280,
    grid: { left: 40, right: 18, top: 24, bottom: 42 },
    color: [color],
    tooltip: {
      trigger: "axis", confine: true, renderMode: "richText",
      formatter: ([{ dataIndex }]) => {
        const punto = puntos[dataIndex];
        return punto.label + " " + punto.dateLabel + "\n" +
          (punto.percent == null ? "Sin registros" : punto.percent + "% de asistencia\n" + punto.total + " registros");
      }
    },
    xAxis: {
      type: "category", data: puntos.map(p => p.label + "\n" + p.dateLabel),
      boundaryGap: false, axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: texto, interval: compacto && puntos.length > 4 ? 1 : 0, fontSize: 11, lineHeight: 15 }
    },
    yAxis: {
      type: "value", min: 0, max: 100, interval: 25, axisLabel: { color: texto, formatter: "{value}%", fontSize: 11 },
      splitLine: { lineStyle: { color: linea, type: "dashed" } }
    },
    series: [{
      name: "Asistencia", type: "line", symbol: "circle", symbolSize: 7,
      lineStyle: { width: 3 }, areaStyle: { opacity: 0.09 },
      label: { show: !compacto || puntos.length < 5, color: texto, formatter: "{c}%", fontWeight: 600, fontSize: 11 },
      data: puntos.map(p => p.percent)
    }]
  };
}

export async function mostrarGrafica(contenedor, puntos) {
  retirarGrafica();
  if (!puntos.some(p => p.percent != null)) return;
  const solicitud = revision;
  let chart;
  let panel;
  let observador;
  let tema;
  try {
    const echarts = await import(/* @vite-ignore */ urlEcharts);
    if (solicitud !== revision || !contenedor.isConnected) return;
    const reserva = contenedor.firstElementChild;
    panel = document.createElement("div");
    panel.style.height = "218px";
    panel.setAttribute("role", "img");
    panel.setAttribute("aria-label", "Asistencia. " + puntos.map(p =>
      p.dateLabel + " " + (p.percent == null ? "sin registros" : p.percent + "%")).join(", "));
    contenedor.append(panel);
    chart = echarts.init(panel, null, { renderer: "svg" });
    const pintar = () => {
      const estilo = getComputedStyle(panel);
      const oscuro = document.documentElement.classList.contains("dark") ||
        document.documentElement.dataset.theme === "dark";
      const marca = estilo.getPropertyValue(oscuro ? "--school-light-ink" : "--school-primary").trim() || (oscuro ? "#c3d4ff" : "#2855d9");
      const animar = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      chart.setOption(opcionesAsistencia(puntos, marca, panel.clientWidth < 365, oscuro, animar));
    };
    pintar();
    tema = new MutationObserver(() => {
      if (panel.isConnected) pintar();
    });
    tema.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
    observador = new ResizeObserver(() => {
      if (!panel.isConnected) { tema.disconnect(); observador.disconnect(); chart.dispose(); return; }
      chart.resize();
      pintar();
    });
    observador.observe(panel);
    reserva?.remove();
    desmontar = () => { tema.disconnect(); observador.disconnect(); chart.dispose(); panel.remove(); };
  } catch {
    tema?.disconnect();
    observador?.disconnect();
    chart?.dispose();
    panel?.remove();
  }
}
