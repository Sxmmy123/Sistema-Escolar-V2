import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { collection, query, queryEqual, where } from "firebase/firestore";
import { firestore } from "../src/firebase/client.js";
import { establecerConfiguracion } from "../src/services/rutasFirestore.js";
import { countDirectorTeachers, getDirectorStudentAttendanceWarning, resumenAsistenciaAlumno } from "../src/services/directorData.js";
import { organizarSeguimientoDirector, cargarSeguimientoDirectorInicial } from "../src/services/directorInicial.js";
import { contenidoDirectorInicial, solicitarAlumnoInicial, bindDirectorInicial } from "../src/modules/director/DirectorInicial.js";

import { seleccionarColegio } from "../src/escuela/contexto.js";
import { crearConsultasDireccion, elegirTrimestreDireccion } from "../src/services/directorConsultas.js";
import { informeTrimestral, impresionTrimestral } from "../src/modules/director/InformeTrimestral.js";
import { opcionesAsistencia } from "../src/modules/director/GraficaAsistencia.js";

test.beforeEach(() => seleccionarColegio({ id: "prueba-direccion" }));
test.after(() => seleccionarColegio(null));

const warning = (id, data) => ({ id, data: () => data });

test("Direccion separa Inicial por curso y trimestre, sin confundir informes pendientes con aprobados", () => {
  const students = [{ id: "a", nombre: "Ana", cursoId: "inicial" }, { id: "b", nombre: "Bea", cursoId: "preinicial" }];
  const record = { alumnoId: "a", cursoId: "inicial", trimestreId: "t1", tipo: "actividad", dimension: "ser", descripcion: '<img src=x onerror="alert(1)">' };
  const rows = organizarSeguimientoDirector({ students, courseId: "inicial", termId: "t1", records: [{ ...record, id: "uno" }, { ...record, id: "otro", trimestreId: "t2" }, { ...record, id: "otro-curso", cursoId: "preinicial" }, { ...record, id: "borrador", tipo: "informe", aprobado: false }, { ...record, id: "aprobado", tipo: "informe", aprobado: true }, { ...record, id: "nota", tipo: "bitacora" }] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].groups.ser.length, 1);
  assert.equal(rows[0].groups.bitacora.length, 1);
  assert.equal(rows[0].groups.informe.length, 1);
  const html = contenidoDirectorInicial(rows, { selectedId: "a", category: "ser" });
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|textarea|contenteditable|Guardar|Generar/);
  assert.match(html, /lg:grid-cols/);
});

test("la consulta cualitativa del director no entrega datos de una sesion anterior", async () => {
  establecerConfiguracion({ gestionActivaId: "2026", versionModelo: 2 });
  const authClient = { currentUser: { uid: "director" } };
  await assert.rejects(cargarSeguimientoDirectorInicial("inicial", "t1", { authClient, students: async () => [], read: async () => { authClient.currentUser = null; return { docs: [] }; } }), /sesion/);
  await assert.rejects(cargarSeguimientoDirectorInicial("cuarto_a", "t1"), /validos/);
});

test("los alumnos del director no dependen de la consulta de avisos", async () => {
  const source = await readFile(new URL("../src/services/directorData.js", import.meta.url), "utf8");
  const studentLoader = source.slice(source.indexOf("export async function listDirectorStudents"), source.indexOf("function warningTime"));
  assert.match(studentLoader, /return listarAlumnosMatriculados\(courseId, \{ soloActivos: true \}\)/);
  assert.doesNotMatch(studentLoader, /avisos|Promise\.all|getDocs/);
  assert.doesNotMatch(source, /collectionGroup\(/);
});

test("los avisos se consultan solo para el alumno y la gestion con un indice simple", async () => {
  establecerConfiguracion({ gestionActivaId: "2026", versionModelo: 2 });
  let calls = 0;
  const result = await getDirectorStudentAttendanceWarning("alumno-a", "t1", {
    read: async (actual) => {
      calls += 1;
      const expected = query(collection(firestore, "colegios", "prueba-direccion", "alumnos", "alumno-a", "avisos"), where("gestionId", "==", "2026"));
      assert.equal(queryEqual(actual, expected), true);
      return { docs: [] };
    }
  });
  assert.equal(result, null);
  assert.equal(calls, 1);
});

test("la advertencia seleccionada es la activa mas reciente del trimestre solicitado", async () => {
  const result = await getDirectorStudentAttendanceWarning("alumno-a", "t1", {
    read: async () => ({ docs: [
      warning("anterior", { activa: true, trimestreId: "t1", updatedAt: { seconds: 10 } }),
      warning("otro-trimestre", { activa: true, trimestreId: "t2", updatedAt: { seconds: 90 } }),
      warning("cerrada", { activa: false, trimestreId: "t1", updatedAt: { seconds: 100 } }),
      warning("vigente", { activa: true, trimestreId: "t1", mensaje: "Mensaje vigente", updatedAt: { toMillis: () => 20000 } })
    ] })
  });
  assert.equal(result.id, "vigente");
  assert.equal(result.mensaje, "Mensaje vigente");
});

test("un fallo de avisos no se presenta como ausencia de advertencia", async () => {
  const error = new Error("permission-denied");
  await assert.rejects(getDirectorStudentAttendanceWarning("alumno-a", "t1", {
    read: async () => { throw error; }
  }), (actual) => actual === error);
});

test("sin alumno no se consulta Firestore", async () => {
  await assert.rejects(getDirectorStudentAttendanceWarning("", "t1", {
    read: async () => { assert.fail("No debe consultar avisos sin alumno"); }
  }), /No se encontro el alumno/);
});

test("el modal permite reintentar sin ocultar el calendario ni reabrir una seleccion cerrada", async () => {
  const source = await readFile(new URL("../src/modules/director/DirectorAttendance.js", import.meta.url), "utf8");
  assert.match(source, /El calendario sigue disponible/);
  assert.match(source, /data-retry-attendance-warning/);
  assert.match(source, /request !== studentModalRequest/);
  assert.match(source, /studentModalRequest \+= 1; holder\.innerHTML = ""/);
});
test("selección automática de trimestre por número de registros, preferencias y desempate", () => {
  assert.equal(elegirTrimestreDireccion({ t1: 0, t2: 12, t3: 14 }, "t2"), "t2");
  assert.equal(elegirTrimestreDireccion({ t1: 0, t2: 12, t3: 14 }, "t1"), "t3");
  assert.equal(elegirTrimestreDireccion({ t1: 0, t2: 12, t3: 12 }), "t2");
  assert.equal(elegirTrimestreDireccion({ t1: 0, t2: 0, t3: 0 }), "t1");
});

function entornoConsultas(contexto, opciones = {}) {
  const accesos = [];
  const leer = (tipo) => (periodo = "general") => {
    accesos.push([tipo, periodo]);
    return [{ tipo, periodo, colegio: contexto.valor[0] }];
  };
  const consultas = crearConsultasDireccion({
    ambito: () => [...contexto.valor],
    contar: async (trimestre, curso) => {
      accesos.push(["conteo", trimestre, curso]);
      return trimestre === "t2" ? 4 : 1;
    },
    alumnos: leer("alumnos"), actividades: leer("actividades"),
    notas: leer("notas"), asistencia: leer("asistencia"), ...opciones
  });
  return { accesos, consultas };
}

test("Dirección cuenta docentes activos sin descargar fichas ni asignaciones", async () => {
  let consultas = 0;
  const total = await countDirectorTeachers({
    count: async (actual) => {
      consultas++;
      const esperado = query(collection(firestore, "colegios", "prueba-direccion", "usuarios"),
        where("rol", "==", "docente"), where("activo", "==", true));
      assert.equal(queryEqual(actual, esperado), true);
      return { data: () => ({ count: 40 }) };
    }
  });
  assert.equal(consultas, 1);
  assert.equal(total, 40);
});

test("Asistencia reutiliza el trimestre y los alumnos del panel sin consultar el día si hay preferencia", async (t) => {
  const contexto = { valor: ["colegio-a", "2026", "directora", 1] };
  const { accesos, consultas } = entornoConsultas(contexto);
  t.after(consultas.limpiar);
  const [panel, inicio, alumnos] = await Promise.all([
    consultas.resumen("t3"), consultas.asistenciaInicial("t3"), consultas.estudiantes()
  ]);
  assert.equal(inicio.trimesterId, "t3");
  assert.equal(inicio.records, panel.attendance);
  assert.equal(alumnos, panel.students);
  assert.equal(accesos.length, 4);
  assert.equal(await consultas.asistenciaTrimestre("t3"), panel.attendance);
  assert.equal(accesos.length, 4);
  await consultas.asistenciaTrimestre("t3", true);
  assert.equal(accesos.length, 5);
  contexto.valor[1] = "2027";
  await consultas.asistenciaTrimestre("t3");
  assert.equal(accesos.length, 6);
  await assert.rejects(consultas.asistenciaTrimestre("t4"), /trimestre/);
  assert.equal(accesos.length, 6);
});

test("sin selección Asistencia usa el trimestre más frecuente del día o el último registrado", async (t) => {
  const contexto = { valor: ["colegio-a", "2026", "directora", 1] };
  let actuales = [{ trimestreId: "t1" }, { trimestreId: "t3" }, { trimestreId: "t3" }];
  let ultimos = [{ trimestreId: "t1" }];
  const { consultas } = entornoConsultas(contexto, {
    hoy: async () => actuales,
    recientes: async (n) => { assert.equal(n, 1); return ultimos; }
  });
  t.after(consultas.limpiar);
  assert.equal((await consultas.asistenciaInicial()).trimesterId, "t3");
  actuales = [];
  assert.equal((await consultas.asistenciaInicial()).trimesterId, "t1");
  ultimos = [];
  assert.equal((await consultas.asistenciaInicial()).trimesterId, "t2");
  const pendiente = consultas.asistenciaInicial();
  contexto.valor[0] = "colegio-b";
  await assert.rejects(pendiente, /Cambió la sesión/);
});

test("el índice de asistencia organiza por alumno una vez sin mezclar trimestres ni modificar los registros", () => {
  const alumno = { id: "a" };
  const registros = Object.freeze([
    { alumnoId: "a", fecha: "2026-04-03", estado: "FALTA" },
    { alumnoId: "b", fecha: "2026-04-02", estado: "presente" },
    { alumnoId: "a", fecha: "2026-04-01", estado: "licencia" },
    { alumnoId: "a", fecha: "2026-04-02", estado: "falta" }
  ]);
  const resumen = resumenAsistenciaAlumno(alumno, registros);
  assert.equal(resumen.percent, 33);
  assert.equal(resumen.lastAbsence, "2026-04-03");
  assert.deepEqual(resumen.records.map(r => r.fecha), ["2026-04-01", "2026-04-02", "2026-04-03"]);
  assert.deepEqual(resumen.totals, { presente: 0, atraso: 0, permiso: 1, falta: 2 });
  assert.equal(resumenAsistenciaAlumno(alumno, registros).records, resumen.records);
  assert.equal(resumenAsistenciaAlumno({ id: "b" }, registros).percent, 100);
  assert.equal(resumenAsistenciaAlumno(alumno, []).records.length, 0);
});

test("panel, notas y alertas comparten una sola descarga del trimestre y la actualización explícita fuerza una nueva", async (t) => {
  const contexto = { valor: ["colegio-a", "2026", "directora", 1] };
  const { accesos, consultas } = entornoConsultas(contexto);
  t.after(consultas.limpiar);
  const [panel, alertas, notas] = await Promise.all([
    consultas.resumen(), consultas.resumen(), consultas.resumen("t2")
  ]);
  assert.equal(panel.trimesterId, "t2");
  assert.deepEqual(panel, alertas);
  assert.deepEqual(panel, notas);
  assert.equal(accesos.length, 7);
  assert.deepEqual(accesos.filter(([tipo]) => tipo === "notas"), [["notas", "t2"]]);
  await consultas.estudiantes();
  assert.equal(accesos.length, 7);
  await consultas.resumen("t3");
  assert.equal(accesos.length, 10);
  await consultas.resumen("t3", true);
  assert.equal(accesos.length, 14);
  await consultas.trimestreCurso("quinto_a", "t1");
  assert.ok(accesos.slice(-3).every(([, , curso]) => curso === "quinto_a"));
});

test("la caché de Dirección separa colegio, gestión, usuario y cierre de sesión", async (t) => {
  const contexto = { valor: ["colegio-a", "2026", "director-1", 0] };
  const { consultas, accesos } = entornoConsultas(contexto);
  t.after(consultas.limpiar);
  assert.equal((await consultas.resumen("t1")).grades[0].colegio, "colegio-a");
  contexto.valor[0] = "colegio-b";
  assert.equal((await consultas.resumen("t1")).grades[0].colegio, "colegio-b");
  contexto.valor[1] = "2027";
  await consultas.resumen("t1");
  contexto.valor[2] = "director-2";
  await consultas.resumen("t1");
  contexto.valor[3]++;
  await consultas.resumen("t1");
  assert.equal(accesos.filter(([tipo]) => tipo === "notas").length, 5);
  consultas.limpiar();
  await consultas.resumen("t1");
  assert.equal(accesos.filter(([tipo]) => tipo === "notas").length, 6);
  contexto.valor[2] = "";
  await assert.rejects(consultas.resumen("t1"), /Selecciona un colegio/);
});

test("una descarga iniciada en otro colegio no entrega el expediente al cambiar de ámbito", async (t) => {
  const contexto = { valor: ["colegio-a", "2026", "directora", 0] };
  let resolver;
  const { consultas } = entornoConsultas(contexto, { alumnos: () => new Promise((fin) => { resolver = fin; }) });
  t.after(consultas.limpiar);
  const anterior = consultas.estudiantes();
  contexto.valor[0] = "colegio-b";
  resolver([{ id: "privado" }]);
  await assert.rejects(anterior, /Cambió la sesión/);
});

test("el gráfico mantiene días sin registro separados de asistencia cero y adapta el detalle en móvil", () => {
  const puntos = [100, null, 0, 43, 90].map((percent, i) => ({ label: "Día " + i, dateLabel: "15/06", total: 12, percent }));
  const movil = opcionesAsistencia(puntos, "#003344", true, false, false);
  assert.deepEqual(movil.series[0].data, [100, null, 0, 43, 90]);
  assert.match(movil.tooltip.formatter([{ dataIndex: 1 }]), /Sin registros/);
  assert.match(movil.tooltip.formatter([{ dataIndex: 2 }]), /0% de asistencia/);
  assert.equal(movil.series[0].label.show, false);
  assert.equal(movil.color[0], "#003344");
  assert.equal(opcionesAsistencia(puntos, "#003344", false, false, false).series[0].label.show, true);
});

test("la ficha de Inicial abre el curso, el trimestre y el alumno elegidos una sola vez", async () => {
  const original = globalThis.document;
  const campos = new Map();
  globalThis.document = {
    querySelectorAll() { return []; },
    querySelector(selector) {
      if (!campos.has(selector)) campos.set(selector, { addEventListener() {}, value: "" });
      return campos.get(selector);
    }
  };
  try {
    const solicitudes = [];
    const load = async (curso, trimestre) => {
      solicitudes.push([curso, trimestre]);
      return organizarSeguimientoDirector({
        students: [{ id: "uno", nombre: "Alex", cursoId: curso }], courseId: curso, termId: trimestre
      });
    };
    solicitarAlumnoInicial("inicial", "t3", "uno");
    bindDirectorInicial("/director/inicial", { load });
    await new Promise((fin) => setImmediate(fin));
    assert.deepEqual(solicitudes, [["inicial", "t3"]]);
    assert.match(campos.get("[data-director-initial-content]").innerHTML, /aria-pressed="true"/);
    bindDirectorInicial("/director/inicial", { load });
    await new Promise((fin) => setImmediate(fin));
    assert.match(campos.get("[data-director-initial-content]").innerHTML, /Seleccionar estudiante/);
  } finally { bindDirectorInicial("/"); globalThis.document = original; }
});

test("el resumen imprimible respeta el colegio y la gestión, aparta Inicial y no publica datos de alumnos", () => {
  const escudo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aUkAAAAASUVORK5CYII=";
  seleccionarColegio({ id: "ce", nombre: "Colegio <Nuevo> & Amigos", director: "D & S", color: "#7850cc", escudo });
  establecerConfiguracion({ gestionActivaId: "2026", versionModelo: 2 });
  const base = { cursoId: "primero_a", materiaId: "lenguaje", trimestreId: "t2" };
  const asistencia = { fecha: "2026-05-10", trimestreId: "t2" };
  const informe = informeTrimestral({
    students: [{ id: "a", nombre: "Nombre privado", cursoId: "primero_a" }, { id: "b", cursoId: "preinicial" }],
    activities: [{ ...base, id: "tarea", tipo: "hacer" }, { ...base, id: "prueba", tipo: "saber" }],
    grades: [{ ...base, actividadId: "tarea", alumnoId: "a", valor: 35, nota: 35 }, { ...base, actividadId: "prueba", alumnoId: "a", valor: 35, nota: 35 }],
    attendance: [{ ...asistencia, cursoId: "primero_a", alumnoId: "a", estado: "falta" }, { ...asistencia, cursoId: "preinicial", alumnoId: "b", estado: "permiso" }],
    trimesterId: "t2"
  });
  assert.equal(informe.trimestre, "2");
  assert.equal(informe.cursos.length, 2);
  assert.equal(informe.cursos[0].cualitativo, true);
  assert.equal(informe.cursos[0].promedio, null);
  assert.equal(informe.evaluados, 1);
  assert.equal(informe.riesgo, 1);
  assert.equal(informe.asistencia, "50%");
  const html = impresionTrimestral(informe);
  assert.ok(html.includes(escudo));
  assert.match(html, /Colegio &lt;Nuevo&gt; &amp; Amigos/);
  assert.match(html, /D &amp; S/);
  assert.match(html, /2026 · T2/);
  assert.match(html, /#7850cc/);
  assert.match(html, /Evaluación cualitativa/);
  assert.match(html, /size: letter portrait/);
  assert.doesNotMatch(html, /Nombre privado|<Nuevo>|<script/);
});

test("Dirección distingue un informe vacío de un porcentaje cero y rechaza periodos inválidos", () => {
  const vacio = { students: [], activities: [], grades: [], attendance: [], trimesterId: "t1" };
  assert.equal(informeTrimestral(vacio).asistencia, "—");
  assert.equal(informeTrimestral({ ...vacio, attendance: [{ cursoId: "inicial", estado: "falta", trimestreId: "t1" }] }).asistencia, "0%");
  assert.throws(() => informeTrimestral({ ...vacio, trimesterId: "t4" }), /trimestre/);
});
test("la vista de notas vuelve a consultar solo el trimestre seleccionado y abre el detalle del estudiante", async () => {
  const guardar = { document: globalThis.document, sessionStorage: globalThis.sessionStorage };
  const almacen = new Map();
  const consultas = [];
  const eventos = {};
  const raiz = { dataset: {}, innerHTML: "", addEventListener(nombre, fn) { eventos[nombre] = fn; } };
  const { direccion } = await import("../src/services/directorData.js");
  const lector = direccion.resumen;
  try {
    globalThis.document = {
      querySelectorAll() { return []; },
      querySelector(selector) { return selector === "[data-director-notes-root]" ? raiz : null; }
    };
    globalThis.sessionStorage = {
      getItem(k) { return almacen.get(k) ?? null; },
      setItem(k, v) { almacen.set(k, v); },
      removeItem(k) { almacen.delete(k); }
    };
    direccion.resumen = async (preferido) => {
      consultas.push(preferido);
      const trimestreId = preferido || "t1";
      const base = { cursoId: "primero_a", materiaId: "matematica", trimestreId };
      return {
        trimesterId: trimestreId, students: [{ id: "a", nombre: "Alumna " + trimestreId, cursoId: "primero_a" }],
        activities: [{ ...base, id: "suma", tipo: "hacer", titulo: "Suma " + trimestreId }],
        grades: [{ ...base, alumnoId: "a", actividadId: "suma", valor: 85, nota: 85 }], attendance: []
      };
    };
    const { bindDirectorNotes } = await import("../src/modules/director/DirectorNotes.js");
    await bindDirectorNotes("/director/notas");
    assert.match(raiz.innerHTML, /Alumna t1/);
    const pulsar = (dataset) => eventos.click({ target: { closest: () => ({ dataset }) } });
    await pulsar({ directorNoteTerm: "t3" });
    assert.match(raiz.innerHTML, /Alumna t3/);
    assert.doesNotMatch(raiz.innerHTML, /Alumna t1/);
    await pulsar({ directorNoteSegmentStudent: "a", directorNoteSegmentCourse: "primero_a", directorNoteSegmentView: "school" });
    assert.match(raiz.innerHTML, /Detalle del estudiante/);
    assert.match(raiz.innerHTML, /Suma t3/);
    assert.deepEqual(consultas, ["", "t3"]);
  } finally {
    direccion.resumen = lector;
    Object.assign(globalThis, guardar);
  }
});
