import { logoColegio, textoColegio } from "../../escuela/contexto.js";
import { icon } from "../../ui/dom.js";
import { themeToggle } from "../../ui/theme.js";
import { configuracionActual } from "../../services/rutasFirestore.js";
import { gestionAdministrativaDisponible } from "../../services/registroEscolar.js";

export const adminNav = [
  ["Panel", "#/admin", "layout-dashboard"],
  ["Alumnos", "#/admin/alumnos", "users"],
  ["Docentes", "#/admin/docentes", "presentation"],
  ["Director", "#/admin/director", "user-cog"],
  ["Horarios", "#/admin/horarios", "calendar-days"],
  ["Carga de datos", "#/admin/carga-historica", "database-zap"],
  ["Auditoría", "#/admin/auditoria", "activity"]
];

function currentDate() {
  const date = new Date();
  return {
    date: date.toLocaleDateString("es-BO", { timeZone: "America/La_Paz", day: "2-digit", month: "long", year: "numeric" }),
    day: date.toLocaleDateString("es-BO", { timeZone: "America/La_Paz", weekday: "long" })
  };
}

function navLink([label, href, iconName], activeRoute) {
  if (href !== "#/admin" && !gestionAdministrativaDisponible(configuracionActual())) {
    return `<span aria-disabled="true" title="La gestión actual aún no está disponible" class="flex min-h-10 items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-[13px]">
      ${icon(iconName, "h-4 w-4 shrink-0")}<span class="truncate">${label}</span>${icon("lock-keyhole", "ml-auto h-3.5 w-3.5 shrink-0")}
    </span>`;
  }
  const active = href === `#${activeRoute}`;
  return `
    <a href="${href}" ${active ? 'aria-current="page"' : ""} class="group flex min-h-10 items-center gap-3 rounded-lg border px-3 py-2 text-[13px] font-medium transition border-transparent">
      <span class="grid h-5 w-5 shrink-0 place-items-center">${icon(iconName, "h-4 w-4")}</span>
      <span class="truncate">${label}</span>
    </a>
  `;
}

function sidebar(activeRoute, mobile = false) {
  return `
    <div class="flex h-full min-h-0 flex-col overflow-hidden">
      <div class="flex shrink-0 items-center gap-3">
        <a href="#/admin" class="flex min-w-0 flex-1 items-center gap-3" aria-label="Ir al panel administrativo">
          <span class="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white">
            <img data-escudo-colegio src="${logoColegio()}" alt="Escudo del colegio" class="h-full w-full object-contain p-0.5">
          </span>
          <span class="min-w-0">
            <span class="academic-caption block text-xs">Unidad educativa</span>
            <span class="block truncate text-sm font-semibold" data-nombre-colegio>${textoColegio()}</span>
          </span>
        </a>
        ${mobile ? `<button type="button" data-action="close-menu" class="grid h-11 w-11 shrink-0 place-items-center rounded-lg academic-close" aria-label="Cerrar menú">${icon("x", "h-4 w-4")}</button>` : ""}
      </div>

      <div class="academic-rule"></div>

      <nav data-sidebar-scroll class="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1" aria-label="Navegación administrativa">
        <button type="button" data-colegios hidden class="mb-3 w-full px-3 py-2.5 text-left text-sm font-semibold">${icon("arrow-left", "h-4 w-4")} Mis colegios</button>
        <div class="grid gap-1">${adminNav.map((item) => navLink(item, activeRoute)).join("")}</div>
      </nav>

      <div class="academic-user">
        <div class="flex items-center gap-2 px-2 mb-3">
          ${icon("shield-check", "h-4 w-4")} <span class="text-xs font-semibold">Administrador</span>
        </div>
        <div class="sidebar-toolbar">
        ${themeToggle()}
        <button type="button" data-action="logout" class="sidebar-session-button">
          ${icon("log-out", "h-4 w-4")} Cerrar sesión
        </button>
        </div>
      </div>
    </div>
  `;
}

export function AdminShell(activeRoute, content, options = {}) {
  const date = currentDate();
  const title = options.title || "Panel administrativo";
  const subtitle = options.subtitle ?? textoColegio();

  return `
    <div class="admin-shell min-h-screen bg-slate-50 text-slate-900 lg:pl-[248px]">
      <aside class="fixed inset-y-0 left-0 z-40 hidden h-dvh w-[248px] overflow-hidden p-4 lg:block" data-desktop-sidebar>
        ${sidebar(activeRoute)}
      </aside>

      <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div class="mx-auto flex min-h-16 max-w-[1600px] items-center gap-3 px-3 py-2 sm:px-5 lg:px-7">
          <button type="button" data-action="open-menu" class="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm lg:hidden" aria-label="Abrir menú" aria-controls="menu-lateral-movil" aria-expanded="false" aria-haspopup="dialog">${icon("menu", "h-5 w-5")}</button>
          <img data-escudo-colegio src="${logoColegio()}" alt="Escudo del colegio" class="h-8 w-8 shrink-0 rounded-md bg-white object-contain lg:hidden">
          <div class="min-w-0 flex-1">
            <p class="academic-page-title truncate text-sm font-semibold text-slate-900 sm:text-base">${title}</p>
            ${subtitle ? `<p class="truncate text-[11px] text-slate-500 sm:text-xs">${subtitle}</p>` : ""}
          </div>
          <div class="hidden items-center gap-2 text-xs sm:flex">
            ${icon("calendar-days", "h-4 w-4")} <span class="first-letter:uppercase">${date.day}, ${date.date}</span>
          </div>
        </div>
      </header>

      <aside class="fixed inset-y-0 left-0 z-50 h-dvh w-[268px] max-w-[86vw] -translate-x-full overflow-hidden p-4 shadow-2xl transition-transform duration-300 lg:hidden" data-sidebar id="menu-lateral-movil" role="dialog" aria-label="Menú de navegación" aria-modal="true" aria-hidden="true">
        ${sidebar(activeRoute, true)}
      </aside>
      <div class="fixed inset-0 z-40 hidden bg-slate-950/45 lg:hidden" data-sidebar-backdrop></div>

      <main class="mx-auto max-w-[1600px] px-3 py-4 sm:px-5 sm:py-5 lg:px-7">${content}</main>
    </div>
  `;
}
