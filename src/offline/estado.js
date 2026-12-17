import { CloudOff, createElement } from "lucide";
import { findCourse } from "../data/catalog.js";
import { alLimpiarCachePrivada } from "../services/cachePrivada.js";
import { autorizado, confiar, sesion, sinRed, sincronizar, sincronizando, anunciar, nombreEnSesion } from "./asistencia.js";
import { pendientes, resolver } from "./cola.js";

let desmontar = () => {};
alLimpiarCachePrivada(() => desmontar());

function elemento(tag, texto, clases) {
  const el = document.createElement(tag);
  el.textContent = texto;
  el.className = clases;
  return el;
}

export function montarEstado() {
  desmontar();
  const slots = [...document.querySelectorAll("[data-offline]")];
  const scope = sesion();
  if (!slots.length || !scope) return;
  const botones = slots.map(slot => {
    const btn = elemento("button", "", "offline-status mb-2 flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold");
    btn.append(createElement(CloudOff, { "aria-hidden": "true" }), elemento("span", "Asistencia", "offline-caption"));
    btn.type = "button";
    btn.title = "Asistencia sin conexión y marcas pendientes";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-live", "polite");
    slot.replaceChildren(btn);
    return btn;
  });
  const dialog = elemento("dialog", "", "m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50");
  dialog.setAttribute("aria-label", "Asistencia sin conexión");
  document.body.appendChild(dialog);
  const events = new AbortController();
  const vigente = () => !events.signal.aborted && slots.some(slot => slot.isConnected) && sesion() === scope;
  let secuencia = 0, fallo = "";
  const accion = (texto, callback, principal = false) => {
    const button = elemento("button", texto, "min-h-10 rounded-lg px-3 py-2 text-sm font-semibold " + (principal ? "bg-school-green text-white" : "border border-slate-200 text-slate-800"));
    button.type = "button";
    button.onclick = async () => {
      if (!vigente()) return;
      button.disabled = true;
      fallo = "";
      try { await callback(); }
      catch (err) { fallo = err.message || "No se pudo completar la operación."; }
      finally { button.disabled = false; await pintar(); }
    };
    return button;
  };

  async function pintar() {
    if (!vigente()) return;
    const numero = ++secuencia;
    const activo = autorizado(scope);
    let items = [];
    try { if (activo) items = await pendientes(scope); }
    catch { fallo = "No se pudo leer IndexedDB. Verifica el permiso de almacenamiento del navegador."; }
    if (!vigente() || numero !== secuencia) return;
    const busy = sincronizando();
    const alerta = items.length || fallo || sinRed();
    for (const btn of botones) {
      const texto = busy ? "Sincronizando…" : items.length ? items.length + " por sincronizar" : fallo ? "Revisar conexión" : sinRed() ? "Sin conexión" : activo ? "Sin pendientes" : "Asistencia sin conexión";
      btn.dataset.alerta = String(Boolean(alerta));
      btn.lastElementChild.textContent = texto;
      btn.title = "Asistencia · " + texto;
      btn.setAttribute("aria-label", btn.title);
    }
    if (!dialog.open) return;
    const header = elemento("div", "", "mb-3 flex items-center justify-between gap-3");
    header.append(elemento("h2", "Asistencia sin conexión", "text-lg font-semibold"), accion("Cerrar", () => dialog.close()));
    const body = elemento("p", activo
      ? "Abre la lista del curso y la fecha con internet antes de pasar asistencia. Si se corta la conexión, conserva abierta la sesión. Las marcas pendientes se enviarán al volver la conexión. Las observaciones y la finalización de la lista requieren internet."
      : "Actívala solo en un dispositivo personal de confianza. Las marcas de asistencia sin enviar, con ID de alumno, curso y fecha, se guardarán en este navegador hasta sincronizarlas o descartarlas. Los nombres y observaciones no se guardan en la cola.",
      "text-sm leading-6 text-slate-600");
    dialog.replaceChildren(header, body);
    if (fallo) dialog.append(elemento("p", fallo, "mt-3 text-sm font-medium text-red-700"));
    const footer = elemento("footer", "", "mt-4 flex flex-wrap justify-end gap-2");
    if (!activo) {
      footer.append(accion("Confiar en este dispositivo", () => confiar(scope, true), true));
    } else if (!items.length) {
      dialog.append(elemento("p", "Sin marcas pendientes en esta gestión.", "mt-4 rounded-lg bg-positive-50 p-3 text-sm text-positive-900"));
      if (!busy) footer.append(accion("Desactivar en este dispositivo", () => confiar(scope, false)));
    } else {
      const lista = elemento("ul", "", "mt-4 max-h-[40dvh] space-y-2 overflow-y-auto");
      for (const item of items) {
        const row = elemento("li", "", "rounded-lg border border-slate-200 p-3 text-sm");
        row.append(elemento("p", nombreEnSesion(item) + " · " + item.estado, "font-semibold"),
          elemento("p", [findCourse(item.curso).nombre, item.fecha, item.trimestreId.toUpperCase()].join(" · "), "mt-1 text-xs text-slate-600"));
        if (item.mensaje) row.append(elemento("p", item.mensaje + " Para corregirla, descarta el cambio local y vuelve a marcar desde la lista actualizada.", "my-2 text-amber-800"));
        if (!busy) row.append(accion("Descartar cambio local", async () => {
          if (!confirm("¿Descartar únicamente esta marca local? La asistencia del servidor se conservará.")) return;
          await resolver(item);
          anunciar(true);
        }));
        lista.append(row);
      }
      dialog.append(lista);
      if (!sinRed() && !busy) footer.append(accion("Reintentar envío", () => sincronizar(true), true));
    }
    dialog.append(footer);
  }
  const actualizar = () => void pintar();
  const reconectar = async () => {
    if (!vigente()) return;
    fallo = "";
    try { if (autorizado(scope)) await sincronizar(); }
    catch { fallo = "No se pudo sincronizar. Los cambios siguen en este dispositivo."; }
    await pintar();
  };
  for (const btn of botones) btn.onclick = () => { dialog.showModal(); actualizar(); };
  window.addEventListener("online", reconectar, { signal: events.signal });
  window.addEventListener("offline", actualizar, { signal: events.signal });
  window.addEventListener("escolar:pendientes", actualizar, { signal: events.signal });
  window.addEventListener("focus", reconectar, { signal: events.signal });
  desmontar = () => { events.abort(); dialog.remove(); botones.forEach(btn => btn.remove()); };
  void reconectar();
  return desmontar;
}
