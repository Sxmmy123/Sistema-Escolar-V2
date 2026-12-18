import { createIcons, icons } from "../../ui/icons.js";
import { icon } from "../../ui/dom.js";
import { textoColegio } from "../../escuela/contexto.js";
import { configuracionActual, VERSION_MODELO } from "../../services/rutasFirestore.js";
import { gestionDelCalendario } from "../../services/fechaEscolar.js";
import { listarGestiones, prepararGestion } from "../../services/configuracionSistema.js";
import { auth } from "../../firebase/client.js";
import { isMainAdmin } from "../../services/authSession.js";
import { programarGuiaRegistro } from "./InicioRegistroAdmin.js";

export function estadoGestionEscolar(configuracion, date = new Date(), registradas = []) {
  const calendario = gestionDelCalendario(date);
  const preparada = configuracion.versionModelo === VERSION_MODELO;
  const activa = configuracion.gestionActivaId || calendario;
  const anteriores = [...new Set(registradas)].filter((id) => /^20\d{2}$/.test(id) && id <= calendario).sort().reverse();
  return { calendario, preparada, activa, anteriores, habilitada: configuracion.gestionHabilitada === true, nuevoAno: preparada && activa !== calendario };
}

function controlGestion(estado, general, cargando) {
  const vigente = `<span class="school-year">${icon("calendar-days", "h-4 w-4")} Gestión ${estado.activa}</span>`;
  if (!general) return vigente;
  const alternativas = estado.anteriores.some(id => id !== estado.activa);
  const opciones = alternativas
    ? `<label>Gestión escolar
        <select data-seleccionar-gestion aria-label="Gestión escolar activa">
          ${estado.anteriores.map(id => `<option value="${id}" ${id === estado.activa ? "selected" : ""}>${id}</option>`).join("")}
        </select>
      </label><p>El cambio se aplica a todo el colegio.</p>`
    : `<p>${cargando ? "Consultando gestiones…" : "Este colegio no tiene otros años registrados."}</p>`;
  return `<details class="year-picker">
    <summary>${vigente}<span class="year-action">Cambiar año ${icon("chevron-down", "h-4 w-4")}</span></summary>
    <div class="year-choices">${opciones}</div>
  </details>`;
}

export function renderGestionEscolar(configuracion = configuracionActual(), registradas = null, date = new Date(), general = isMainAdmin(auth.currentUser)) {
  const estado = estadoGestionEscolar(configuracion, date, registradas ?? []);
  const status = `<p data-gestion-status role="status" class="mt-3 text-sm text-slate-600 empty:hidden"></p>`;
  if (!estado.preparada || !estado.habilitada) {
    if (!general) return `
      <div class="school-setup">
        <p class="school-section-name">${icon("calendar-days")} Gestión pendiente</p>
        <p class="mt-2 text-sm">El administrador general debe habilitar la gestión de este colegio para comenzar el registro.</p>
      </div>`;
    return `
      <div class="school-setup">
        <p class="school-section-name">${icon("calendar-plus")} Configuración inicial</p>
        <h2 class="mt-2 text-xl font-semibold text-slate-900">${estado.preparada ? "Habilitar año escolar" : "Bienvenido al sistema"}</h2>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Confirma el año escolar para que los docentes puedan registrar asistencia, actividades y notas.</p>
        <div class="mt-5 flex flex-wrap items-center justify-between gap-4">
          <label class="flex min-h-20 cursor-pointer items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-3 has-[:checked]:border-school-green has-[:checked]:bg-green-50">
            <input type="radio" name="gestion-inicial" data-confirmar-ano value="${estado.calendario}" aria-label="Seleccionar año escolar ${estado.calendario}" class="h-5 w-5 shrink-0 accent-school-green">
            <span class="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-green-50 text-school-green">${icon("calendar-days", "h-5 w-5")}</span>
            <div><p class="text-xs text-slate-600">Año escolar actual</p><p class="mt-1 text-2xl font-semibold text-slate-900">${estado.calendario}</p></div>
          </label>
          <button type="button" data-iniciar-gestion="${estado.calendario}" disabled class="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-school-green px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">${icon("check", "h-4 w-4")} Confirmar año y continuar</button>
        </div>
        ${status}
      </div>
    `;
  }
  const selector = controlGestion(estado, general, registradas === null);
  return `
    <div class="mb-5">
      <div class="school-banner">
        <h1>${icon("school", "shrink-0 h-6 w-6")}<span data-nombre-colegio>${textoColegio()}</span></h1>
        ${selector}
      </div>
      ${estado.nuevoAno && !general ? '<p class="mt-3 text-sm">Los docentes solo pueden consultar esta gestión. El administrador general puede activar el año actual.</p>' : ""}
      ${estado.nuevoAno && general ? `<div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-school-green bg-green-50 px-4 py-3">
        <div><p class="text-sm font-semibold text-slate-900">Año escolar ${estado.calendario}</p><p class="mt-1 text-sm text-slate-600">La gestión activa sigue siendo ${estado.activa}. Los docentes no pueden registrar cambios hasta que actives el año actual.</p></div>
        <button type="button" data-iniciar-gestion="${estado.calendario}" class="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-school-green px-3 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50">${icon("calendar-check", "h-4 w-4")} ${estado.anteriores.includes(estado.calendario) ? "Activar" : "Iniciar"} ${estado.calendario}</button>
      </div>` : ""}
      ${status}
    </div>
  `;
}

export async function bindGestionEscolar() {
  const root = document.querySelector("[data-admin-gestion]");
  if (!root || !isMainAdmin(auth.currentUser)) return;
  const uid = auth.currentUser.uid;
  const autorizado = () => root.isConnected && auth.currentUser?.uid === uid && isMainAdmin(auth.currentUser);
  let busy = false;
  let registradas = [];
  function status(message, error = false) {
    const node = root.querySelector("[data-gestion-status]");
    if (!node) return;
    node.textContent = message;
    node.className = `mt-3 text-sm ${error ? "text-red-700" : "text-slate-600"} empty:hidden`;
  }
  async function activar(gestion) {
    if (!autorizado()) return;
    const anterior = configuracionActual();
    const preparada = anterior.versionModelo === VERSION_MODELO;
    if (busy || (gestion === anterior.gestionActivaId && preparada && anterior.gestionHabilitada === true)) return;
    const seleccion = root.querySelector("[data-confirmar-ano]");
    if (seleccion && (!seleccion.checked || seleccion.value !== gestion)) return;
    const selector = root.querySelector("[data-seleccionar-gestion]");
    const accion = selector?.querySelector(`option[value="${gestion}"]`) ? "Activar" : "Iniciar";
    const detalle = gestion === gestionDelCalendario() ? `Los docentes podrán registrar asistencia, actividades y notas en ${gestion}.` : "El cambio afectará a todo el colegio. Los docentes solo podrán consultar datos hasta que se reactive la gestión actual.";
    if (!seleccion && !window.confirm(`¿${accion} la gestión ${gestion}? ${detalle} Los datos de otros años se conservan.`)) {
      if (selector) selector.value = configuracionActual().gestionActivaId;
      return;
    }
    busy = true;
    root.querySelectorAll("button, select, input").forEach((node) => { node.disabled = true; });
    status(`Configurando gestión ${gestion}...`);
    try {
      const registradasAntes = preparada ? await listarGestiones() : [];
      if (!autorizado()) return;
      const mostrarGuia = gestion === gestionDelCalendario() && (!preparada || !registradasAntes.includes(gestion) || (anterior.gestionActivaId === gestion && !anterior.gestionHabilitada));
      await prepararGestion(gestion);
      if (!autorizado()) return;
      if (mostrarGuia) programarGuiaRegistro(uid, gestion);
      window.location.reload();
    } catch (error) {
      status(error?.code === "permission-denied" ? "Solo el administrador general puede cambiar el año escolar." : error.message || "No se pudo configurar la gestión.", true);
      if (selector) selector.value = configuracionActual().gestionActivaId;
      root.querySelectorAll("button, select, input").forEach((node) => { node.disabled = false; });
      busy = false;
    }
  }
  function bindControls() {
    const seleccion = root.querySelector("[data-confirmar-ano]");
    const continuar = root.querySelector("[data-iniciar-gestion]");
    seleccion?.addEventListener("change", () => { continuar.disabled = !seleccion.checked || busy; });
    root.querySelector("[data-iniciar-gestion]")?.addEventListener("click", (event) => activar(event.currentTarget.dataset.iniciarGestion));
    root.querySelector("[data-seleccionar-gestion]")?.addEventListener("change", (event) => activar(event.currentTarget.value));
  }
  bindControls();
  try {
    registradas = await listarGestiones();
    if (!autorizado() || busy) return;
    const abierto = root.querySelector(".year-picker")?.open;
    const seleccionada = root.querySelector("[data-confirmar-ano]:checked")?.value;
    root.innerHTML = renderGestionEscolar(configuracionActual(), registradas);
    const menu = root.querySelector(".year-picker");
    if (menu && abierto) menu.open = true;
    const seleccion = root.querySelector("[data-confirmar-ano]");
    if (seleccion && seleccion.value === seleccionada) {
      seleccion.checked = true;
      root.querySelector("[data-iniciar-gestion]").disabled = false;
    }
    bindControls();
    createIcons({ icons });
  } catch (error) {
    if (!autorizado() || busy) return;
    const opciones = root.querySelector(".year-choices");
    if (opciones) opciones.textContent = "No se pudieron consultar los años. Vuelve a abrir el panel para reintentar.";
    else status(error.message || "No se pudieron consultar las gestiones registradas.", true);
  }
}
