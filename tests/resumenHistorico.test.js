import assert from "node:assert/strict";
import test from "node:test";
import { SUBJECTS } from "../src/data/catalog.js";
import { prepararBoletinDocente } from "../src/modules/docente/AcademicoDocente.js";
import { resumenHistorico } from "../src/services/resumenHistorico.js";

function primaria(cursoId, puntajes) {
  const matriculas = Object.keys(puntajes).map((id) => ({ id, cursoId, estado: "activo" }));
  const actividades = [], calificaciones = [], asistencias = [];
  for (const [i, trimestreId] of ["t1", "t2", "t3"].entries()) {
    const fecha = ["2025-03-20", "2025-06-24", "2025-10-01"][i];
    const base = { trimestreId, cursoId, fecha };
    for (const [alumnoId, valor] of Object.entries(puntajes)) {
      asistencias.push({ ...base, alumnoId, estado: valor ? "presente" : "falta" });
    }
    for (const { id: materiaId } of SUBJECTS) {
      for (const tipo of ["examen", "tarea", "auto"]) {
        const id = [cursoId, trimestreId, materiaId, tipo].join("_");
        actividades.push({ ...base, id, materiaId, tipo, interno: tipo === "auto", estadoRevision: "cerrada" });
        for (const [alumnoId, valor] of Object.entries(puntajes)) {
          calificaciones.push({ ...base, actividadId: id, alumnoId, materiaId, valor, nota: Math.max(35, valor) });
        }
      }
    }
  }
  return { anio: "2025", matriculas, actividades, asistencias, calificaciones };
}

test("una gestión sin registros no inventa promedios, cursos ni asistencias", () => {
  const resumen = resumenHistorico({ anio: 2025 });
  assert.equal(resumen.matriculados, 0);
  assert.equal(resumen.promedio, null);
  assert.equal(resumen.asistencia.porcentaje, null);
  assert.deepEqual(resumen.cursos, []);
});

test("el colegio promedia alumnos, cuenta docentes únicos y respeta el estado de la matrícula de esa gestión", () => {
  const a = primaria("primero_a", { p: 100, q: 100, r: 0 });
  const b = primaria("segundo_a", { s: 0 });
  a.matriculas[2].estado = "retirado";
  for (const campo of ["matriculas", "actividades", "calificaciones", "asistencias"]) a[campo].push(...b[campo]);
  const resumen = resumenHistorico({
    ...a,
    alumnos: [{ id: "p", nombre: "Ana", ci: "0011", activo: false, cursoId: "sexto_a" }],
    docentes: [{ id: "d1", nombre: "María" }],
    asignaciones: [
      { id: "d1", cursos: { primero_a: {}, segundo_a: {} } },
      { id: "d2", asignaciones: [{ cursoId: "segundo_a" }, { cursoId: "segundo_a" }] },
      { id: "d3", cursos: {} }
    ]
  });
  assert.equal(resumen.docentes, 2);
  assert.equal(resumen.matriculados, 4);
  assert.equal(resumen.activos, 3);
  assert.equal(resumen.retirados, 1);
  assert.equal(resumen.aprobados, 2);
  assert.equal(resumen.reprobados, 1);
  const [primero, segundo] = resumen.cursos;
  assert.deepEqual(primero.nombresDocentes, ["María"]);
  assert.equal(segundo.docentes, 2);
  assert.equal(primero.promedio, 100);
  assert.equal(primero.alumnos[0].ci, "0011");
  assert.equal(primero.alumnos[0].estado, "aprobado");
  assert.equal(primero.alumnos.find((alumno) => alumno.id === "r").promedio, null);
  assert.equal(segundo.promedio, 36);
  assert.equal(resumen.promedio, 79);
  assert.equal(resumen.asistencia.porcentaje, 50);
});

test("las notas válidas coinciden con el boletín docente incluidos el Ser y la autoevaluación", () => {
  const datos = primaria("primero_a", { a: 67 });
  const criterio = { ...datos.actividades[0], tipo: "ser", interno: true, id: "criterio" };
  datos.actividades.push(criterio);
  datos.calificaciones.push({ actividadId: criterio.id, alumnoId: "a", nota: 40, valor: 40 });
  const t1 = (fila) => fila.trimestreId === "t1" || fila.actividadId === criterio.id;
  const docente = prepararBoletinDocente({ t1: {
    activities: datos.actividades.filter(t1), gradesList: datos.calificaciones.filter(t1),
    attendanceRows: datos.asistencias.filter(t1)
  } });
  const [alumno] = resumenHistorico(datos).cursos[0].alumnos;
  assert.equal(alumno.trimestres[0].notas.matematica, docente(alumno, "matematica", "t1"));
  assert.equal(alumno.estado, "aprobado");
});

test("datos incompletos o ambiguos no son notas mínimas ni reprobaciones", () => {
  for (const cambiar of [
    (datos) => datos.calificaciones.pop(),
    (datos) => { datos.calificaciones[0].nota = null; },
    (datos) => { datos.calificaciones[0].cursoId = "tercero_a"; },
    (datos) => { datos.calificaciones[0].trimestreId = "t3"; },
    (datos) => { datos.calificaciones[0].estadoEntrega = "pendiente_licencia"; },
    (datos) => datos.calificaciones.push(datos.calificaciones[0]),
    (datos) => datos.asistencias.pop(),
    (datos) => { datos.actividades = datos.actividades.filter((fila) => fila.trimestreId !== "t3"); },
    (datos) => { datos.actividades = datos.actividades.filter((fila) => fila.materiaId !== "musica"); },
    (datos) => { datos.actividades = datos.actividades.filter((fila) => fila.tipo !== "examen"); }
  ]) {
    const datos = primaria("primero_a", { a: 0 });
    cambiar(datos);
    const resumen = resumenHistorico(datos);
    assert.equal(resumen.pendientes, 1);
    assert.equal(resumen.reprobados, 0);
    assert.equal(resumen.aprobados, 0);
    assert.equal(resumen.promedio, null);
  }
});

test("una nota pendiente afecta solo a la persona, la materia y el trimestre correspondientes", () => {
  const datos = primaria("primero_a", { a: 0, b: 100 });
  datos.calificaciones.shift();
  const resumen = resumenHistorico(datos);
  const [t1, t2] = resumen.cursos[0].alumnos.find((alumno) => alumno.id === "a").trimestres;
  assert.equal(t1.notas.matematica, null);
  assert.equal(t1.notas.lenguaje, 36);
  assert.equal(t1.promedio, null);
  assert.equal(t2.promedio, 36);
  assert.equal(resumen.promedio, 100);
  assert.equal(resumen.aprobados, 1);
  assert.equal(resumen.pendientes, 1);
});

test("Inicial, Preinicial y multigrado anterior solo muestran el informe aprobado más reciente", () => {
  const base = { cursoId: "inicial", alumnoId: "i", trimestreId: "t1", tipo: "informe", aprobado: true };
  const resumen = resumenHistorico({
    anio: "2025",
    matriculas: [{ id: "i", cursoId: "inicial" }, { id: "p", cursoId: "preinicial" }, { id: "m", cursoId: "preinicial_inicial" }],
    registros_inicial: [
      { ...base, descripcion: "Observación", tipo: "observacion" },
      { ...base, descripcion: "Va progresando.", updatedAt: { seconds: 10 } },
      { ...base, descripcion: "Anterior", updatedAt: { seconds: 2 } },
      { ...base, descripcion: "Borrador", aprobado: false, updatedAt: { seconds: 15 } }
    ]
  });
  assert.equal(resumen.cualitativos, 3);
  assert.equal(resumen.pendientes + resumen.aprobados + resumen.reprobados, 0);
  assert.equal(resumen.promedio, null);
  const alumno = resumen.cursos.find((curso) => curso.id === "inicial").alumnos[0];
  assert.equal(alumno.estado, "cualitativo");
  assert.equal(alumno.trimestres[0].informe, "Va progresando.");
  assert.equal(alumno.trimestres[1].informe, "");
  assert.deepEqual(alumno.trimestres[0].notas, {});
});

test("asistencia cuenta una vez cada fecha válida por alumno, con su último estado registrado", () => {
  const fila = { alumnoId: "a", cursoId: "primero_a", trimestreId: "t1", fecha: "2025-03-25", estado: "falta" };
  const resumen = resumenHistorico({
    anio: 2025,
    matriculas: [{ id: "a", cursoId: "primero_a" }, { id: "b", cursoId: "primero_a" }],
    asistencias: [
      fila, { ...fila, estado: "Licencia", updatedAt: { seconds: 4 } },
      { ...fila, fecha: "2025-03-26", estado: "atraso" }, { ...fila, alumnoId: "b" },
      { ...fila, fecha: "" }, { ...fila, fecha: "2025-02-29" }, { ...fila, fecha: "2024-03-25" },
      { ...fila, alumnoId: "sin-matricula" }, { ...fila, fecha: "2025-03-28", cursoId: "segundo_a" },
      { ...fila, fecha: "2025-03-29", estado: "desconocido" }
    ]
  });
  assert.deepEqual(resumen.asistencia, { presente: 0, atraso: 1, permiso: 1, falta: 1, total: 3, porcentaje: 67 });
  assert.equal(resumen.cursos[0].alumnos[1].asistencia.porcentaje, 0);
});

test("el mínimo de aprobación es 51 y las actividades anuladas o sin puntaje no bloquean el cierre", () => {
  const datos = primaria("primero_a", { a: 45, b: 46 });
  const base = datos.actividades[0];
  datos.actividades.push({ ...base, id: "anulada", activo: false });
  datos.actividades.push({ ...base, id: "material", tipo: "material", calificable: false });
  const resumen = resumenHistorico(datos);
  const alumnos = resumen.cursos[0].alumnos;
  assert.deepEqual(alumnos.map((fila) => [fila.promedio, fila.estado]), [[50, "reprobado"], [51, "aprobado"]]);
  datos.actividades.push({ ...base, id: "material2", tipo: "material", calificable: true, maximo: 20 });
  assert.equal(resumenHistorico(datos).pendientes, 2);
});
