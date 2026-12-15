import { alLimpiarCachePrivada } from "../../services/cachePrivada.js";
import { icon } from "../../ui/dom.js";
import { DirectorShell } from "./DirectorShell.js";

function reportLink(title, href, iconName) {
  return `
    <a href="${href}" class="flex min-h-16 items-center gap-3 py-4 text-sm font-medium text-slate-900 hover:text-school-green">${icon(iconName, "h-5 w-5 text-school-green")}<span class="flex-1">${title}</span>${icon("arrow-right", "h-4 w-4")}</a>
  `;
}

export function DirectorReports() {
  const content = `
    <div data-resumen-direccion aria-live="polite">Preparando el informe…</div>
    <h2 class="mt-6 text-base font-semibold text-slate-900">Consultas relacionadas</h2>
    <nav class="divide-y divide-slate-200" aria-label="Consultas para informes">
      ${reportLink("Notas por curso y materia", "#/director/notas", "notebook-tabs")}
      ${reportLink("Asistencia y seguimiento", "#/director/asistencia", "clipboard-check")}
      ${reportLink("Resumen individual del estudiante", "#/director/estudiantes", "users")}
    </nav>
  `;
  return DirectorShell("/director/reportes", content, {
    title: "Reportes",
    subtitle: "Resumen de asistencia y rendimiento por trimestre."
  });
}


let desmontar;
function limpiarResumen() {
  desmontar?.();
  desmontar = undefined;
}
alLimpiarCachePrivada(limpiarResumen);

export async function bindDirectorReports(route) {
  limpiarResumen();
  if (route !== "/director/reportes") return;
  const contenedor = document.querySelector("[data-resumen-direccion]");
  if (!contenedor) return;
  try {
    const { montarResumen } = await import("./ResumenDireccion");
    if (contenedor.isConnected) desmontar = montarResumen(contenedor);
  } catch {
    contenedor.textContent = "No se pudo abrir el informe. Revisa la conexión y vuelve a cargar la página.";
  }
}
