import assert from "node:assert/strict";
import test from "node:test";
import { estadoRegistroEscolar, fechaVisibleEscolar, validarFechaGestion } from "../src/services/registroEscolar.js";
import { asegurarRegistroDocente, establecerConfiguracion } from "../src/services/rutasFirestore.js";
import { estadoMenuLateral, vincularMenuLateral } from "../src/ui/menuLateral.js";
import { appShell } from "../src/ui/shell.js";
import { AdminShell } from "../src/modules/admin/AdminShell.js";
import { DirectorShell } from "../src/modules/director/DirectorShell.js";
import { renderGestionEscolar } from "../src/modules/admin/GestionEscolarAdmin.js";
import { importHistoricalAttendance, importHistoricalGrades } from "../src/services/adminData.js";
import { saveActivity, saveAttendance, saveGrade, saveInternalActivity, saveTeacherTrimesterPreference, updateActivity, deleteActivity, finalizeActivityReview } from "../src/services/teacherData.js";

const ahora = new Date("2026-10-07T16:00:00Z");
const habilitada = { gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: true };

test("solo el ano actual habilitado permite registrar; los anteriores quedan para consulta", () => {
  assert.equal(estadoRegistroEscolar(habilitada, ahora).habilitada, true);
  for (const cambio of [{ gestionHabilitada: false }, { versionModelo: 0 }, { gestionActivaId: "2025" }, { gestionActivaId: "2027" }]) {
    assert.equal(estadoRegistroEscolar({ ...habilitada, ...cambio }, ahora).habilitada, false);
  }
  assert.equal(estadoRegistroEscolar({}, ahora).habilitada, false);
  assert.equal(estadoRegistroEscolar(habilitada, new Date("2027-01-01T03:59:59Z")).habilitada, true);
  assert.equal(estadoRegistroEscolar(habilitada, new Date("2027-01-01T04:00:00Z")).habilitada, false);
});

test("las fechas deben existir y pertenecer a la gestion; el almacenamiento sigue usando ISO completo", () => {
  assert.equal(validarFechaGestion("2026-10-12", "2026"), "2026-10-12");
  assert.equal(validarFechaGestion("", "2026", { opcional: true }), "");
  assert.throws(() => validarFechaGestion("2027-01-01", "2026"), /no pertenece/);
  for (const fecha of ["", "2026-02-29", "2026-04-31", "2026-13-01", "12/10/2026"]) assert.throws(() => validarFechaGestion(fecha, "2026"), /no es valida/);
  assert.equal(validarFechaGestion("2028-02-29", "2028"), "2028-02-29");
});

test("la fecha visible tiene dia de semana, dia y mes, sin repetir el ano", () => {
  const visible = fechaVisibleEscolar("2026-10-12");
  assert.match(visible, /Lunes.*12.*octubre/);
  assert.doesNotMatch(visible, /2026/);
});

test("ninguna escritura academica del docente llega a Firebase sin gestion habilitada", async () => {
  establecerConfiguracion({ ...habilitada, gestionHabilitada: false });
  assert.throws(() => asegurarRegistroDocente(ahora), /Solo consulta/);
  for (const guardar of [saveAttendance, saveActivity, saveInternalActivity, updateActivity, deleteActivity, saveGrade, finalizeActivityReview, saveTeacherTrimesterPreference]) {
    await assert.rejects(guardar({}), (error) => error.code === "gestion/no-habilitada");
  }
});

test("una carga historica rechaza fechas de otro ano antes de hacer consultas o escrituras", async () => {
  establecerConfiguracion(habilitada);
  await assert.rejects(importHistoricalAttendance({ course: { id: "cuarto_a" }, trimestreId: "t2", rows: [{ fecha: "2027-01-01" }] }), /no pertenece/);
  await assert.rejects(importHistoricalGrades({ course: { id: "cuarto_a" }, materiaId: "matematica", trimestreId: "t2", activities: [{ fecha: "2027-01-01" }], rows: [{}] }), /no pertenece/);
});

test("el administrador general puede habilitar una gestion cuyo documento anual falta", () => {
  const html = renderGestionEscolar({ ...habilitada, gestionHabilitada: false }, ["2026"], ahora, true);
  assert.match(html, /Habilitar año escolar/);
  assert.match(html, /data-iniciar-gestion="2026"/);
  assert.doesNotMatch(html, /type="number"/);
});

test("el sidebar de escritorio compartido nunca queda inert; el menu movil si se oculta", () => {
  assert.deepEqual(estadoMenuLateral(false, false), { abierto: false, oculto: false, contenidoBloqueado: false });
  assert.equal(estadoMenuLateral(false, true).oculto, false);
  assert.deepEqual(estadoMenuLateral(true, false), { abierto: false, oculto: true, contenidoBloqueado: false });
  assert.deepEqual(estadoMenuLateral(true, true), { abierto: true, oculto: false, contenidoBloqueado: true });
  assert.equal(estadoMenuLateral(false, false, true).oculto, true);
});

test("los cuatro paneles vinculan el disparador a un único menú móvil identificado", () => {
  for (const html of [AdminShell("/admin", ""), DirectorShell("/director", ""),
    appShell("docente", "/docente/horario", ""), appShell("alumno", "/alumno/boleta", "")]) {
    assert.equal((html.match(/id="menu-lateral-movil"/g) || []).length, 1);
    assert.match(html, /data-action="open-menu"[^>]+aria-controls="menu-lateral-movil"[^>]+aria-expanded="false"/);
    assert.match(html, /id="menu-lateral-movil"[^>]*role="dialog"[^>]*aria-hidden="true"/);
    assert.equal((html.match(/data-action="close-menu"/g) || []).length, 1);
    assert.equal((html.match(/data-sidebar-scroll/g) || []).length, 2);
    assert.equal((html.match(/aria-current="page"/g) || []).length, 2);
  }
});

test("el menú aísla el foco, lo devuelve al cerrar y deja operativo el panel al girar o navegar", () => {
  const movil = Object.assign(new EventTarget(), { matches: true });
  const pagina = { defaultView: { matchMedia: () => movil } };
  const nodo = () => {
    const clases = new Set(["lg:hidden"]);
    return Object.assign(new EventTarget(), {
      ownerDocument: pagina, tabIndex: 0, inert: false,
      classList: { contains: n => clases.has(n), toggle: (n, activo) => activo ? clases.add(n) : clases.delete(n) },
      focus() { pagina.activeElement = this; },
      setAttribute(n, v) { this[n] = v; },
      getClientRects: () => [{}], closest: () => null
    });
  };
  const fondo = nodo(), boton = nodo(), cerrar = nodo(), enlace = nodo(), activo = nodo();
  const panel = nodo(), cabecera = nodo(), contenido = nodo(), protegido = nodo(), escritorio = nodo();
  protegido.inert = true;
  pagina.body = nodo();
  panel.parentElement = {
    children: [cabecera, contenido, protegido, escritorio, fondo, panel],
    querySelector: key => ({
      "[data-sidebar-backdrop]": fondo, "[data-desktop-sidebar]": escritorio, "[data-action='open-menu']": boton
    })[key]
  };
  escritorio.contains = el => el === activo;
  escritorio.querySelector = key => key.includes("aria-current") ? activo : null;
  const lista = { clientHeight: 60, scrollTop: 0, querySelector: () => enlace, getBoundingClientRect: () => ({ top: 10, bottom: 70 }) };
  enlace.getBoundingClientRect = () => ({ top: 80, bottom: 110 });
  panel.querySelector = key => key.includes("close-menu") ? cerrar : lista;
  panel.querySelectorAll = key => key === "a[href]" ? [enlace] : [cerrar, enlace];
  const tecla = (key, shiftKey = false) => panel.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key, shiftKey }));
  const eventos = new AbortController();
  vincularMenuLateral(panel, eventos.signal);
  assert.equal(panel.inert, true);
  boton.dispatchEvent(new Event("click"));
  assert.equal(lista.scrollTop, 40);
  assert.equal(boton["aria-expanded"], "true");
  assert.ok(cabecera.inert && contenido.inert && !panel.inert);
  assert.equal(pagina.activeElement, cerrar);
  assert.equal(tecla("Tab", true), false);
  assert.equal(pagina.activeElement, enlace);
  assert.equal(tecla("Tab"), false);
  assert.equal(pagina.activeElement, cerrar);
  assert.equal(tecla("Escape"), false);
  assert.equal(pagina.activeElement, boton);
  assert.ok(!contenido.inert && !cabecera.inert && protegido.inert && panel.inert);
  boton.dispatchEvent(new Event("click"));
  movil.matches = false;
  movil.dispatchEvent(new Event("change"));
  assert.equal(pagina.activeElement, activo);
  assert.equal(boton["aria-expanded"], "false");
  assert.ok(!escritorio.inert && !contenido.inert && panel.inert);
  movil.matches = true;
  movil.dispatchEvent(new Event("change"));
  assert.equal(pagina.activeElement, boton);
  boton.dispatchEvent(new Event("click"));
  eventos.abort();
  boton.dispatchEvent(new Event("click"));
  assert.equal(pagina.body.classList.contains("mobile-sidebar-open"), false);
  assert.ok(panel.inert && !contenido.inert && !cabecera.inert && protegido.inert);
});
