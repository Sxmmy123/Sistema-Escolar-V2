// Ejecutar con node scripts/estres-academico.mjs. Solo funciones puras, sin SDK de Firebase.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { PRIMARY_COURSES, SUBJECTS } from "../src/data/catalog.js";
import { calculateCourseTerm } from "../src/services/calculoAcademico.js";
import { calculateTeacherAlerts } from "../src/services/calcularAlertasDocente.js";

const inicio = performance.now();
const cursos = PRIMARY_COURSES.map(({ id }) => ({ id, materias: SUBJECTS.map(s => s.id) }));
const fechas = Array.from({ length: 60 }, (_, d) =>
  new Date(Date.UTC(2026, 1, 2 + d + Math.floor(d / 5) * 2)).toISOString().slice(0, 10));
const actividadesPorMateria = 15;
const repeticiones = 20;

function generar(alumnosPorCurso, lista = cursos, historico = false) {
  const students = [], activities = [], grades = [], attendanceRows = [];
  const esperados = [];
  for (const { id: cursoId, materias } of lista) {
    const filas = materias.flatMap((materiaId, m) =>
      Array.from({ length: actividadesPorMateria }, (_, n) => ({
        id: cursoId + "-" + materiaId + "-" + n, materiaId, cursoId, trimestreId: "t1",
        estadoRevision: "cerrada", tipo: n < 12 ? "tarea" : "examen", fecha: fechas[(4 * n + m) % fechas.length]
      })));
    activities.push(...filas);
    for (let i = 0; i < alumnosPorCurso; i++) {
      const alumnoId = cursoId + "-" + i;
      const riesgo = i % 10 === 0;
      if (riesgo) esperados.push(alumnoId);
      students.push({ id: alumnoId, nombre: "Ejemplo " + alumnoId, cursoId, activo: true });
      for (const [dia, fecha] of fechas.entries()) {
        const estado = riesgo && dia >= 57 ? "falta"
          : (i + dia) % 12 === 0 ? "atraso" : (i + dia) % 17 === 0 ? "licencia" : "presente";
        attendanceRows.push({ alumnoId, cursoId, trimestreId: "t1", fecha, estado });
      }
      for (const [n, actividad] of filas.entries()) {
        if (riesgo && n < 6) continue;
        const nota = riesgo ? 35 : 62 + (7 * i + 11 * n) % 39;
        const registro = { actividadId: actividad.id, materiaId: actividad.materiaId,
          alumnoId, cursoId, trimestreId: "t1", nota, valor: nota, fechaEntrega: actividad.fecha };
        if (!historico) registro.estadoEntrega = "a_tiempo";
        grades.push(registro);
      }
    }
  }
  return { students, activities, grades, attendanceRows, esperados, lista };
}

// Misma forma de procesar los cursos de Primaria que en el resumen de Dirección.
function notas(datos) {
  return datos.lista.map(({ id: courseId }) => calculateCourseTerm({ ...datos, courseId, trimestreId: "t1" }));
}

function alertas(datos) {
  return calculateTeacherAlerts({ ...datos, attendance: datos.attendanceRows, courses: datos.lista,
    trimesterId: "t1", today: fechas.at(-1) });
}

function comprobarNotas(datos, resultados) {
  const enRiesgo = [], promedios = [];
  let aprobados = 0, pendientes = 0, celdas = 0;
  for (const curso of resultados) {
    aprobados += curso.approved;
    pendientes += curso.pending;
    celdas += curso.totalCells;
    assert.equal(curso.approved + curso.risk, curso.studentResults.length);
    for (const { student, subjectResults, average } of curso.studentResults) {
      assert.equal(student.cursoId, curso.courseId);
      if (average < 51) enRiesgo.push(student.id);
      const materias = Object.values(subjectResults);
      assert.equal(materias.length, SUBJECTS.length);
      let suma = 0;
      for (const r of materias) {
        assert.equal(r.final, r.ser10 + r.saber45 + r.hacer40 + r.auto5);
        suma += r.final;
      }
      assert.equal(average, Math.round(suma / materias.length));
      promedios.push(average);
    }
  }
  assert.deepEqual(enRiesgo, datos.esperados);
  assert.equal(aprobados + enRiesgo.length, datos.students.length);
  assert.equal(pendientes, enRiesgo.length * 6);
  assert.equal(celdas, datos.grades.length + pendientes);
  return promedios;
}

function comprobarAlertas(datos, { absences, studentAlerts }) {
  const ids = datos.esperados.slice().sort();
  assert.deepEqual(absences.map(a => a.student.id).sort(), ids);
  assert.deepEqual(studentAlerts.map(a => a.student.id).sort(), ids);
  assert.ok(absences.every(a => a.count === 3));
  assert.ok(studentAlerts.every(a => a.missing.length === 6 && !a.pending.length));
}

const redondear = n => Math.round(n * 100) / 100;
function resumen(muestras) {
  const orden = muestras.slice().sort((a, b) => a - b);
  const percentil = p => redondear(orden[Math.ceil(orden.length * p) - 1]);
  return { n: orden.length, p50Ms: percentil(0.5), ...(orden.length >= 20 && { p95Ms: percentil(0.95) }),
    maxMs: percentil(1) };
}

function medir(fn, verificar, n) {
  const muestras = [];
  verificar(fn()); // El calentamiento y las aserciones no forman parte del tiempo medido.
  for (let i = 0; i < n; i++) {
    if (performance.now() - inicio > 45000) throw Error("Tiempo de seguridad alcanzado.");
    const t = performance.now();
    const resultado = fn();
    muestras.push(performance.now() - t);
    verificar(resultado);
  }
  return resumen(muestras);
}

function escenario(tamano) {
  const datos = generar(tamano);
  const referencia = comprobarNotas(datos, notas(datos));
  const notasMs = medir(() => notas(datos), r => assert.deepEqual(comprobarNotas(datos, r), referencia), repeticiones);
  const alertasMs = medir(() => alertas(datos), r => comprobarAlertas(datos, r), repeticiones);
  return { alumnosPorCurso: tamano, alumnos: datos.students.length, actividades: datos.activities.length,
    notas: datos.grades.length, asistencias: datos.attendanceRows.length,
    alumnosEnRiesgo: datos.esperados.length, pendientes: datos.esperados.length * 6,
    alertasPorAusencia: datos.esperados.length, alertasPorActividades: datos.esperados.length,
    calculoNotas: notasMs, calculoAlertas: alertasMs };
}

// Aísla el costo de deducir la entrega a partir de las fechas antiguas en un solo curso.
function compararHistorial(tamano) {
  const grupo = cursos.slice(0, 1);
  const actual = generar(tamano, grupo), antiguo = generar(tamano, grupo, true);
  const referencia = comprobarNotas(actual, notas(actual));
  const medirCurso = datos => medir(() => notas(datos),
    r => assert.deepEqual(comprobarNotas(datos, r), referencia), 3);
  return { alumnos: tamano, conEstado: medirCurso(actual), sinEstadoNiFechaDeCierre: medirCurso(antiguo) };
}

try {
  const tamanos = [30, 100, 250];
  const escalas = tamanos.map(escenario);
  const historico = tamanos.map(compararHistorial);
  console.log(JSON.stringify({ node: process.version, cursos: cursos.length, materias: SUBJECTS.length,
    dias: fechas.length, actividadesPorMateria, escalas, historico, controles: "OK",
    duracionSegundos: redondear((performance.now() - inicio) / 1000) }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ controles: "ERROR", mensaje: error.message.slice(0, 500) }));
  process.exitCode = 1;
}
