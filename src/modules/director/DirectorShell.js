import { logoColegio, textoColegio } from "../../escuela/contexto.js";
import { icon } from "../../ui/dom.js";
import { themeToggle } from "../../ui/theme.js";

export const directorNav = [
  ["Panel", "#/director", "layout-dashboard"],
  ["Estudiantes", "#/director/estudiantes", "users"],
  ["Docentes", "#/director/docentes", "graduation-cap"],
  ["Cursos y horarios", "#/director/cursos-horarios", "school"],
  ["Asistencia", "#/director/asistencia", "clipboard-check"],
  ["Notas", "#/director/notas", "notebook-tabs"],
  ["Inicial y Preinicial", "#/director/inicial", "clipboard-list"],
  ["Reportes", "#/director/reportes", "chart-no-axes-combined"],
  ["Configuración", "#/director/configuracion", "settings"]
];

function todayHeader() {
  const date = new Date();
  return {
    full: date.toLocaleDateString("es-BO", { day: "2-digit", month: "long", year: "numeric" }),
    day: date.toLocaleDateString("es-BO", { weekday: "long" })
  };
}

function directorNavLink([label, href, iconName], activeRoute) {
  const active = href === `#${activeRoute}` || (activeRoute === "/director/asistencias" && href === "#/director/asistencia");
  return `
    <a href="${href}" ${active ? 'aria-current="page"' : ""} class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition">
      ${icon(iconName, "h-4 w-4")}
      <span>${label}</span>
    </a>
  `;
}

function directorSidebar(activeRoute, mobile = false) {
  return `
    <div class="flex h-full min-h-0 flex-col overflow-hidden">
      <div class="flex shrink-0 items-center gap-3">
        <div class="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white">
          <img data-escudo-colegio src="${logoColegio()}" alt="Escudo del colegio" class="h-full w-full object-contain p-0.5" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="academic-caption text-xs">Unidad educativa</p>
          <p class="truncate text-sm font-semibold" data-nombre-colegio>${textoColegio()}</p>
        </div>
        ${mobile ? `<button type="button" data-action="close-menu" class="grid h-11 w-11 shrink-0 place-items-center rounded-lg academic-close" aria-label="Cerrar menú">${icon("x", "h-4 w-4")}</button>` : ""}
      </div>
      <div class="academic-rule"></div>
      <nav data-sidebar-scroll aria-label="Navegación de dirección" class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
        <p class="mb-1 px-3 text-xs font-semibold">Gestión académica</p>
        <div class="grid gap-1">
          ${directorNav.slice(0, 4).map((item) => directorNavLink(item, activeRoute)).join("")}
        </div>
        <p class="mb-1 mt-4 px-3 text-xs font-semibold">Seguimiento</p>
        <div class="grid gap-1">
          ${directorNav.slice(4, 8).map((item) => directorNavLink(item, activeRoute)).join("")}
        </div>
        <p class="mb-1 mt-4 px-3 text-xs font-semibold">Administración</p>
        <div class="grid gap-1">
          ${directorNav.slice(8).map((item) => directorNavLink(item, activeRoute)).join("")}
        </div>
      </nav>
      <div class="academic-user">
        <div class="flex items-center gap-2 px-2 mb-3">
          ${icon("user-round", "h-4 w-4")} <span class="text-xs font-semibold">Director</span>
        </div>
        <div class="sidebar-toolbar">
        ${themeToggle()}
        <button class="sidebar-session-button" data-action="logout">
          ${icon("log-out", "h-4 w-4")} Cerrar sesión
        </button>
        </div>
      </div>
    </div>
  `;
}

export function DirectorShell(activeRoute, content, options = {}) {
  const date = todayHeader();
  const title = options.title || "Panel de dirección";
  const subtitle = options.subtitle || "Resumen general de " + textoColegio();
  return `
    <div class="director-shell min-h-screen bg-slate-50 text-slate-900 lg:pl-72">
      <aside class="fixed inset-y-0 left-0 z-40 hidden h-dvh max-h-dvh w-72 overflow-hidden p-4 lg:block" data-desktop-sidebar>
        ${directorSidebar(activeRoute)}
      </aside>
      <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/90 shadow-sm backdrop-blur">
        <div class="flex items-center gap-2 px-3 py-3 sm:gap-4 sm:px-4 lg:px-8">
          <button type="button" class="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 lg:hidden" data-action="open-menu" aria-label="Abrir menú" aria-controls="menu-lateral-movil" aria-expanded="false" aria-haspopup="dialog">${icon("menu", "h-5 w-5")}</button>
          <img data-escudo-colegio src="${logoColegio()}" alt="Escudo del colegio" class="h-8 w-8 shrink-0 rounded-md bg-white object-contain lg:hidden">
          <div class="min-w-0 flex-1">
            <h1 class="academic-page-title truncate text-lg font-semibold text-slate-950 sm:text-xl">${title}</h1>
            <p class="truncate text-xs text-slate-500 sm:text-sm">${activeRoute === "/director"
              ? `<span class="lg:hidden" data-nombre-colegio>${textoColegio()}</span><span class="hidden lg:inline">${subtitle}</span>`
              : subtitle}</p>
          </div>
          <div class="relative" data-director-alerts>
            <button type="button" data-director-alert-toggle class="relative grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-800 transition hover:border-green-300 hover:bg-green-50" aria-label="Abrir alertas" aria-expanded="false" aria-controls="director-alert-panel">
              ${icon("bell", "h-5 w-5")}
              <span data-director-alert-badge class="absolute -right-1 -top-1 hidden min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-5 text-white"></span>
            </button>
            <section id="director-alert-panel" data-director-alert-panel class="absolute right-0 top-12 z-50 hidden w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl" aria-label="Alertas del director">
              <header class="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-slate-950">Alertas de estudiantes</p>
                  <p data-director-alert-term class="mt-0.5 text-[11px] text-slate-500">Preparando resumen...</p>
                </div>
                <button type="button" data-director-alert-refresh class="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-school-green" aria-label="Actualizar alertas" title="Actualizar alertas">${icon("refresh-cw", "h-4 w-4")}</button>
              </header>
              <div data-director-alert-content class="max-h-[min(28rem,65dvh)] overflow-y-auto">
                <div class="grid min-h-40 place-items-center p-5 text-center"><p class="text-xs text-slate-500">Abre la campana para consultar las alertas.</p></div>
              </div>
              <footer class="grid grid-cols-2 gap-2 border-t border-slate-100 p-3">
                <a href="#/director/asistencia" class="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-50 px-2 py-2 text-[11px] font-semibold text-blue-700">${icon("clipboard-check", "h-3.5 w-3.5")} Asistencia</a>
                <a href="#/director/notas" class="inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-50 px-2 py-2 text-[11px] font-semibold text-amber-700">${icon("notebook-tabs", "h-3.5 w-3.5")} Notas</a>
              </footer>
            </section>
          </div>
          <div class="hidden items-center gap-2 pl-2 md:flex">
            ${icon("calendar-days", "h-5 w-5 text-school-green")}
            <div class="text-right">
              <p class="text-xs font-semibold text-slate-900">${date.full}</p>
              <p class="text-[11px] capitalize text-slate-500">${date.day}</p>
            </div>
          </div>
        </div>
      </header>
      <aside class="fixed inset-y-0 left-0 z-50 h-dvh max-h-dvh w-72 max-w-[86vw] -translate-x-full overflow-hidden p-4 shadow-2xl transition-transform duration-300 lg:hidden" data-sidebar id="menu-lateral-movil" role="dialog" aria-label="Menú de navegación" aria-modal="true" aria-hidden="true">
        ${directorSidebar(activeRoute, true)}
      </aside>
      <div class="fixed inset-0 z-40 hidden bg-slate-950/40 lg:hidden" data-sidebar-backdrop></div>
      <main class="px-4 py-5 lg:px-8">${content}</main>
      <div data-director-alert-modal class="fixed inset-0 z-[70] hidden items-center justify-center bg-slate-950/60 p-3 sm:p-5" role="dialog" aria-modal="true" aria-labelledby="director-alert-modal-title">
        <div data-director-alert-modal-content class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-2xl"></div>
      </div>
    </div>
  `;
}

export function directorCard(title, content, extra = "") {
  return `
    <article class="academic-card min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm ${extra}">
      <h2 class="text-xs font-semibold uppercase text-slate-900 sm:text-sm">${title}</h2>
      <div class="mt-3">${content}</div>
    </article>
  `;
}

export function directorStat(label, value, detail, iconName, tone = "bg-school-green text-white") {
  return `
    <article class="academic-stat min-w-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div class="flex items-center gap-2 sm:gap-3">
        <div class="academic-symbol grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tone}">${icon(iconName, "h-4 w-4 sm:h-5 sm:w-5")}</div>
        <div class="min-w-0">
          <p class="truncate text-xs font-semibold text-slate-500">${label}</p>
          <p class="text-xl font-semibold text-slate-950 sm:mt-0.5 sm:text-2xl">${value}</p>
          <p class="truncate text-xs text-slate-500">${detail}</p>
        </div>
      </div>
    </article>
  `;
}


