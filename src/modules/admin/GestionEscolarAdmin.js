import { icon } from "../../ui/dom.js";
import { textoColegio } from "../../escuela/contexto.js";
import { configuracionActual } from "../../services/rutasFirestore.js";
import { gestionDelCalendario } from "../../services/fechaEscolar.js";
import { gestionAdministrativaDisponible } from "../../services/registroEscolar.js";
import { auth } from "../../firebase/client.js";
import { isMainAdmin } from "../../services/authSession.js";

export function renderGestionEscolar(configuracion = configuracionActual(), date = new Date(), general = isMainAdmin(auth.currentUser)) {
  const calendario = gestionDelCalendario(date);
  const disponible = gestionAdministrativaDisponible(configuracion, date);
  const ayuda = general
    ? "Vuelve a Mis colegios y pulsa Abrir para preparar la gestión actual."
    : "Vuelve a ingresar con conexión. Si el problema continúa, avisa al administrador general.";
  return `
    <div class="mb-5">
      <div class="school-banner">
        <h1>${icon("school", "shrink-0 h-6 w-6")}<span data-nombre-colegio>${textoColegio()}</span></h1>
        <span class="school-year">${icon("calendar-days", "h-4 w-4")} Gestión ${calendario}</span>
      </div>
      ${disponible ? "" : `<div class="school-setup mt-4" role="status">
        <h2 class="text-lg font-semibold">La gestión ${calendario} aún no está disponible</h2>
        <p class="mt-2 text-sm text-slate-600">${ayuda}</p>
      </div>`}
    </div>`;
}
