import { icon } from "../../ui/dom.js";
import { AdminShell } from "./AdminShell.js";
import { configuracionActual } from "../../services/rutasFirestore.js";
import { gestionAdministrativaDisponible } from "../../services/registroEscolar.js";
import { renderGestionEscolar } from "./GestionEscolarAdmin.js";
import { renderGuiaRegistroAdmin } from "./InicioRegistroAdmin.js";

function metricCard(label, count, iconName, tone) {
  return `
    <article class="admin-metric">
      <span class="admin-symbol ${tone}">${icon(iconName, "h-5 w-5")}</span>
      <div>
        <p>${label}</p>
        <strong data-admin-count="${count}">…</strong>
      </div>
    </article>
  `;
}

function actionCard(title, description, href, iconName, accent) {
  return `
    <a href="${href}" class="admin-action">
      <span class="admin-symbol ${accent}">${icon(iconName, "h-5 w-5")}</span>
      <span>
        <strong>${title}</strong>
        <span>${description}</span>
      </span>
      ${icon("chevron-right", "h-4 w-4")}
    </a>
  `;
}

export function AdminDashboard() {
  const preparada = gestionAdministrativaDisponible(configuracionActual());
  return AdminShell("/admin", `
    <section data-admin-gestion>${renderGestionEscolar()}</section>
    ${preparada ? `
    <section class="admin-stats" aria-label="Resumen del colegio">
      ${metricCard("Alumnos", "students", "users", "bg-blue-50 text-blue-700")}
      ${metricCard("Docentes", "teachers", "presentation", "bg-violet-50 text-violet-700")}
      ${metricCard("Horarios", "schedules", "calendar-check", "bg-amber-50 text-amber-700")}
    </section>

    <section class="admin-shortcuts">
      <h2>Administrar el colegio</h2>
      <div class="admin-actions">
        ${actionCard("Alumnos", "Matricula estudiantes y elige quiénes tendrán acceso.", "#/admin/alumnos", "users", "bg-blue-50 text-blue-700")}
        ${actionCard("Docentes", "Crea cuentas y asigna cursos y materias.", "#/admin/docentes", "presentation", "bg-violet-50 text-violet-700")}
        ${actionCard("Horarios", "Organiza las clases de cada curso.", "#/admin/horarios", "calendar-days", "bg-amber-50 text-amber-700")}
        ${actionCard("Director", "Configura la cuenta de dirección.", "#/admin/director", "user-cog", "bg-green-50 text-green-700")}
        ${actionCard("Carga de datos", "Importa asistencias y notas anteriores.", "#/admin/carga-historica", "database-zap", "bg-rose-50 text-rose-700")}
        ${actionCard("Auditoría", "Revisa los cambios realizados y quién los hizo.", "#/admin/auditoria", "activity", "bg-slate-100 text-slate-700")}
      </div>
    </section>
    ${renderGuiaRegistroAdmin(configuracionActual().gestionActivaId)}
    ` : ""}
  `, {
    title: "Panel administrativo",
    subtitle: "Usuarios, cursos, horarios y control general del sistema"
  });
}
