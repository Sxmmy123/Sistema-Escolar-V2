export function estadoMenuLateral(movil, abierto, soloMovil = false) {
  const abiertoEnMovil = movil && abierto;
  return { abierto: abiertoEnMovil, oculto: movil ? !abierto : soloMovil, contenidoBloqueado: abiertoEnMovil };
}

const SELECTOR_ACTIVO = 'a[aria-current="page"]';

// Desplaza solo la lista de secciones. El encabezado, el perfil y el contenido
// de la página se mantienen donde estaban, incluso al girar el dispositivo.
function mostrarSeccionActiva(panel) {
  const lista = panel?.querySelector("[data-sidebar-scroll]");
  const activa = lista?.querySelector(SELECTOR_ACTIVO);
  if (!activa || !lista.clientHeight) return;
  const caja = lista.getBoundingClientRect();
  const fila = activa.getBoundingClientRect();
  if (fila.top < caja.top) lista.scrollTop += fila.top - caja.top;
  else if (fila.bottom > caja.bottom) lista.scrollTop += fila.bottom - caja.bottom;
}

export function vincularMenuLateral(panel, signal) {
  const pagina = panel.ownerDocument;
  const portada = panel.parentElement;
  const movil = pagina.defaultView.matchMedia("(max-width: 1023px)");
  const escritorio = portada.querySelector("[data-desktop-sidebar]");
  const fondo = portada.querySelector("[data-sidebar-backdrop]");
  const abrir = portada.querySelector("[data-action='open-menu']");
  const salir = panel.querySelector("[data-action='close-menu']");
  const bloqueados = new Set();
  let abierto = false;

  function actualizar(abrirMenu, devolverFoco = false) {
    const estado = estadoMenuLateral(movil.matches, abrirMenu, panel.classList.contains("lg:hidden"));
    if (!estado.contenidoBloqueado) {
      bloqueados.forEach(el => { el.inert = false; });
      bloqueados.clear();
      if (abierto && devolverFoco) {
        const destino = movil.matches ? abrir : escritorio?.querySelector(SELECTOR_ACTIVO);
        destino?.focus({ preventScroll: true });
      }
    }
    abierto = estado.abierto;
    panel.inert = estado.oculto;
    panel.classList.toggle("-translate-x-full", estado.oculto);
    panel.setAttribute("aria-hidden", String(estado.oculto));
    abrir?.setAttribute("aria-expanded", String(abierto));
    fondo?.classList.toggle("hidden", !abierto);
    pagina.body.classList.toggle("mobile-sidebar-open", abierto);
    if (!abierto) return;

    (salir || panel.querySelector("a[href], button:not([disabled])"))?.focus({ preventScroll: true });
    mostrarSeccionActiva(panel);
    for (const el of portada.children) {
      if (el === panel || el === fondo || el.inert) continue;
      el.inert = true;
      bloqueados.add(el);
    }
  }

  const cerrar = () => actualizar(false, true);
  const opciones = { signal };
  abrir?.addEventListener("click", () => actualizar(true), opciones);
  salir?.addEventListener("click", cerrar, opciones);
  fondo?.addEventListener("click", cerrar, opciones);
  panel.querySelectorAll("a[href]").forEach(link => link.addEventListener("click", cerrar, opciones));

  // El diálogo de asistencia sin conexión vive fuera del menú y maneja su
  // propio Escape. No interceptar las teclas de toda la página.
  panel.addEventListener("keydown", event => {
    if (!abierto || event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      cerrar();
    } else if (event.key === "Tab") {
      const controles = [...panel.querySelectorAll("a[href], button, [tabindex]")]
        .filter(el => el.tabIndex >= 0 && !el.disabled && !el.closest("[inert]") && el.getClientRects().length);
      const destino = event.shiftKey ? controles.at(-1) : controles[0];
      const extremo = event.shiftKey ? controles[0] : controles.at(-1);
      if (pagina.activeElement === extremo || !controles.includes(pagina.activeElement)) {
        event.preventDefault();
        destino?.focus();
      }
    }
  }, opciones);
  movil.addEventListener("change", () => {
    const enEscritorio = escritorio?.contains(pagina.activeElement);
    cerrar();
    if (!movil.matches) mostrarSeccionActiva(escritorio);
    else if (enEscritorio) abrir?.focus({ preventScroll: true });
  }, opciones);
  signal.addEventListener("abort", () => actualizar(false), { once: true });
  actualizar(false);
  if (!movil.matches) mostrarSeccionActiva(escritorio);
  return cerrar;
}
