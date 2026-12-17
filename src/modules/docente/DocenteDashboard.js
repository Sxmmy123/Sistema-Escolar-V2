import { appShell } from "../../ui/shell.js";
import { icon } from "../../ui/dom.js";

function atajo(label, metric, iconName, route, destination) {
  return `
    <a class="teacher-shortcut" title="Abrir ${destination}" href="#/docente/${route}">
      ${icon(iconName, "h-5 w-5 shrink-0")}
      <span>${label}<strong data-teacher-count="${metric}">…</strong></span>
      <span class="sr-only">Abrir ${destination}</span>
      ${icon("chevron-right", "h-4 w-4 shrink-0")}
    </a>
  `;
}

export function DocenteDashboard() {
  return appShell("docente", "/docente", `
    <div class="teacher-overview mx-auto grid w-full max-w-[1120px] gap-3" data-teacher-page>
      <section class="teacher-welcome">
        <div class="teacher-module-heading min-w-0">
          <h1 class="teacher-module-title" data-teacher-welcome>Panel docente</h1>
          <div class="teacher-module-context">
            <span class="teacher-module-context-item">${icon("graduation-cap", "h-4 w-4 teacher-dashboard-accent")}<span data-teacher-header-courses>Cargando cursos…</span></span>
            <span class="teacher-module-context-item">${icon("calendar-range", "h-4 w-4 teacher-dashboard-watermark")}<span data-teacher-active-trimester>1er trimestre</span></span>
            <span class="teacher-module-detail" data-teacher-status>Conectando…</span>
          </div>
        </div>
        <div class="flex gap-1" data-teacher-dashboard-trimesters role="group" aria-label="Trimestre activo">
          <span class="text-xs text-slate-500">Cargando…</span>
        </div>
      </section>

      <nav class="teacher-shortcuts" aria-label="Accesos de clase">
        ${atajo("Alumnos", "students", "users", "asistencia", "asistencia")}
        ${atajo("Tareas pendientes", "tasks", "calendar-check", "tareas", "agenda")}
        ${atajo("Actividades", "activities", "clipboard-pen-line", "calificar", "calificaciones")}
        ${atajo("Materias", "subjects", "book-open", "horario", "horario")}
      </nav>

      <section class="teacher-days grid min-h-0 grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-[1fr_1fr_310px]">
        <div class="flex min-h-0 flex-col rounded-lg border border-amber-900/10 bg-white p-2.5 shadow-soft sm:rounded-xl sm:p-3">
          <div class="flex items-center gap-2">
            ${icon("calendar-check", "h-4 w-4 text-school-green")}
            <h2 class="text-xs font-bold text-school-bark sm:text-sm sm:font-black">Hoy</h2><span class="dashboard-count" aria-label="Clases de hoy" data-teacher-count="classesToday">…</span>
          </div>
          <div class="mt-1.5 max-h-64 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-none" data-teacher-today>Cargando horario...</div>
          <a href="#/docente/horario" class="teacher-day-link">Horario ${icon("arrow-right", "h-3 w-3")}</a>
        </div>

        <div class="flex min-h-0 flex-col rounded-lg border border-amber-900/10 bg-white p-2.5 shadow-soft sm:rounded-xl sm:p-3">
          <div class="flex items-center gap-2">
            ${icon("calendar-clock", "h-4 w-4 text-school-green")}
            <h2 class="text-xs font-bold text-school-bark sm:text-sm sm:font-black" data-teacher-next-title>Mañana</h2>
          </div>
          <div class="mt-1.5 max-h-64 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-none" data-teacher-tomorrow>Cargando horario...</div>
          <a href="#/docente/tareas" class="teacher-day-link">Agenda ${icon("arrow-right", "h-3 w-3")}</a>
        </div>

        <aside class="col-span-2 self-start rounded-lg border border-amber-900/10 bg-white p-3 shadow-soft sm:rounded-xl sm:p-4 xl:col-span-1">
          <div class="flex items-center gap-2">
            ${icon("layers", "h-4 w-4 text-school-green")}
            <h2 class="text-sm font-black text-school-bark">Cursos y materias</h2><span class="dashboard-count" aria-label="Cursos" data-teacher-count="courses">…</span>
          </div>
          <div class="mt-2.5 grid content-start gap-2.5 sm:mt-4 sm:gap-4" data-teacher-courses></div>
        </aside>
      </section>

      <div class="fixed inset-0 z-[80] hidden items-center justify-center bg-slate-950/50 p-4" data-trimester-confirm-modal>
        <div class="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
          <div class="grid h-12 w-12 place-items-center rounded-2xl bg-green-50 text-school-green">
            ${icon("calendar-check", "h-6 w-6")}
          </div>
          <h3 class="mt-4 text-xl font-black text-school-bark">Cambiar trimestre activo</h3>
          <p class="mt-2 text-sm font-semibold leading-6 text-slate-600">
            La asistencia, la agenda y las notas se guardarán en <b data-trimester-confirm-label>este trimestre</b>.
          </p>
          <div class="mt-5 flex gap-2">
            <button type="button" class="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600" data-trimester-cancel>Cancelar</button>
            <button type="button" class="flex-1 rounded-2xl bg-school-green px-4 py-3 text-sm font-black text-white shadow-soft disabled:opacity-50" data-trimester-confirm>Aceptar</button>
          </div>
          <p class="mt-3 text-sm text-red-700" role="status" data-trimester-confirm-status></p>
        </div>
      </div>
    </div>
  `);
}


