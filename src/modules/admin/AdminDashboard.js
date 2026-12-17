import { icon } from "../../ui/dom.js";
import { AdminShell } from "./AdminShell.js";
import { configuracionActual } from "../../services/rutasFirestore.js";
import { gestionAdministrativaDisponible } from "../../services/registroEscolar.js";
import { renderGestionEscolar } from "./GestionEscolarAdmin.js";
import { renderGuiaRegistroAdmin } from "./InicioRegistroAdmin.js";

function acceso(titulo, destino, icono, contador) {
  return `
    <a href="#/admin/${destino}" class="${contador ? "admin-metric" : "admin-action"}">
      <span class="admin-symbol">${icon(icono)}</span>
      <span class="admin-link-caption">
        <span>${titulo}</span>
        ${contador ? `<strong data-admin-count="${contador}">…</strong>` : ""}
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
    <nav class="admin-stats" aria-label="Resumen del colegio">
      ${acceso("Alumnos", "alumnos", "users", "students")}
      ${acceso("Docentes", "docentes", "presentation", "teachers")}
      ${acceso("Horarios", "horarios", "calendar-days", "schedules")}
    </nav>
    <nav class="admin-actions" aria-label="Más opciones de administración">
      ${acceso("Director", "director", "user-cog")}
      ${acceso("Carga de datos", "carga-historica", "database-zap")}
      ${acceso("Auditoría", "auditoria", "activity")}
    </nav>
    ${renderGuiaRegistroAdmin(configuracionActual().gestionActivaId)}
    ` : ""}
  `, {title:"Panel administrativo", subtitle:""});
}
