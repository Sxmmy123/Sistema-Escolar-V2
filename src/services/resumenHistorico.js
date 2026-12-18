import { findCourse, LEGACY_INITIAL_COURSE_ID, SUBJECTS } from "../data/catalog.js";
import {
  calculateSubjectTerm, isAttendanceValue, isMaterialActivity, isScoredMaterialActivity,
  normalizarEstadoAsistencia, prepararAsistencia, prepararNotasPorLote
} from "./calculoAcademico.js";

const trimestres = ["t1", "t2", "t3"];
const estados = ["presente", "atraso", "permiso", "falta"];
const media = (valores) => valores.length && valores.every(Number.isFinite)
  ? Math.round(valores.reduce((suma, valor) => suma + valor, 0) / valores.length) : null;

const conteoVacio = () => ({ presente: 0, atraso: 0, permiso: 0, falta: 0 });

function asistencia(filas) {
  const total = conteoVacio();
  for (const fila of filas) {
    for (const estado of estados) total[estado] += fila[estado];
  }
  const cantidad = estados.reduce((n, estado) => n + total[estado], 0);
  const asistio = estados.filter(isAttendanceValue).reduce((n, estado) => n + total[estado], 0);
  return { ...total, total: cantidad, porcentaje: cantidad ? Math.round(asistio * 100 / cantidad) : null };
}

function totales(alumnos, docentes) {
  const cantidad = (estado) => alumnos.filter((alumno) => alumno.estado === estado).length;
  const retirados = cantidad("retirado");
  return {
    matriculados: alumnos.length, activos: alumnos.length - retirados, retirados, docentes,
    aprobados: cantidad("aprobado"), reprobados: cantidad("reprobado"),
    pendientes: cantidad("pendiente"), cualitativos: cantidad("cualitativo"),
    promedio: media(alumnos.map((alumno) => alumno.promedio).filter(Number.isFinite)),
    asistencia: asistencia(alumnos.map((alumno) => alumno.asistencia))
  };
}

function fechaValida(fecha, anio) {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.slice(0, 4) !== String(anio)) return false;
  const dia = new Date(fecha);
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === fecha;
}

function masReciente(mapa, clave, fila) {
  const fecha = (item) => item.updatedAt?.toMillis?.() ?? (item.updatedAt?.seconds || 0) * 1000;
  if (!mapa.has(clave) || fecha(fila) > fecha(mapa.get(clave))) mapa.set(clave, fila);
}

function indexarAsistencia(asistencias, anio, matriculas) {
  const dias = new Map();
  for (const fila of asistencias) {
    const matricula = matriculas.get(fila.alumnoId);
    if (!matricula || (fila.cursoId && matricula.cursoId !== fila.cursoId)) continue;
    const estado = normalizarEstadoAsistencia(fila.estado);
    const trimestreId = fila.trimestreId || "t1";
    if (!estados.includes(estado) || !trimestres.includes(trimestreId) || !fechaValida(fila.fecha, anio)) continue;
    masReciente(dias, fila.alumnoId + "/" + fila.fecha, { ...fila, estado, trimestreId, cursoId: matricula.cursoId });
  }
  return [...dias.values()];
}

// Las calificaciones se cruzan únicamente con actividades de la matrícula y gestión consultadas.
function indexarNotas(actividades, calificaciones, matriculas) {
  const porId = new Map(actividades.map((actividad) => [actividad.id, actividad]));
  const porAlumno = new Map();
  for (const fila of calificaciones) {
    const actividad = porId.get(fila.actividadId);
    if (!actividad || matriculas.get(fila.alumnoId)?.cursoId !== actividad.cursoId) continue;
    if (["cursoId", "materiaId", "trimestreId"].some((campo) => fila[campo] && fila[campo] !== actividad[campo])) continue;
    const clave = fila.actividadId + "/" + fila.alumnoId;
    const valida = !porAlumno.has(clave) && Number(fila.nota) >= 35 && Number(fila.nota) <= 100
      && !["pendiente_licencia", "sin_revisar"].includes(fila.estadoEntrega);
    porAlumno.set(clave, valida ? fila : null);
  }
  return prepararNotasPorLote([...porAlumno.values()].filter(Boolean));
}

function notaMateria(alumno, materiaId, actividades, notas, asistenciaPreparada) {
  if (!actividades.length || !asistenciaPreparada.scores.has(alumno.id)) return null;
  // El cálculo docente admite avances y aplica mínimos. Un boletín histórico
  // solo cierra la materia si hay Saber y Hacer y no quedan notas pendientes.
  for (const actividad of actividades) {
    if (isMaterialActivity(actividad) && !isScoredMaterialActivity(actividad)) continue;
    if (!Object.hasOwn(notas[actividad.id] || {}, alumno.id)) return null;
  }
  const nota = calculateSubjectTerm(alumno, materiaId, actividades, notas, asistenciaPreparada);
  return nota.exams.length && nota.tasks.length ? nota.final : null;
}

function prepararTrimestre(id, curso, actividades, notas, asistencias, informes) {
  const pertenece = (fila) => fila.cursoId === curso.id && fila.trimestreId === id;
  const filas = asistencias.filter(pertenece);
  const asistenciaPreparada = prepararAsistencia(filas);
  const conteos = new Map(), textos = new Map();
  for (const { alumnoId, estado } of filas) {
    if (!conteos.has(alumnoId)) conteos.set(alumnoId, conteoVacio());
    conteos.get(alumnoId)[estado]++;
  }
  for (const fila of informes.filter(pertenece)) {
    if (fila.tipo === "informe" && fila.aprobado === true && typeof fila.descripcion === "string" && fila.descripcion.trim()) {
      masReciente(textos, fila.alumnoId, fila);
    }
  }
  const evaluaciones = actividades.filter(pertenece);
  const materias = SUBJECTS.map(({ id }) => [id, evaluaciones.filter((fila) => fila.materiaId === id)]);
  return (alumno) => {
    const resultado = { id, promedio: null, notas: {}, informe: "", asistencia: asistencia([conteos.get(alumno.id) || conteoVacio()]) };
    if (curso.cualitativa) {
      resultado.informe = textos.get(alumno.id)?.descripcion.trim() || "";
    } else if (curso.nivel === "primaria") {
      resultado.notas = Object.fromEntries(materias.map(([materiaId, items]) =>
        [materiaId, notaMateria(alumno, materiaId, items, notas, asistenciaPreparada)]));
      resultado.promedio = media(Object.values(resultado.notas));
    }
    return resultado;
  };
}

function resumenAlumno(matricula, identidad, curso, calcular) {
  const { id } = matricula;
  const retirado = matricula.estado === "retirado" || matricula.activo === false;
  const periodos = calcular.map((trimestre) => trimestre(matricula));
  const promedio = retirado ? null : media(periodos.map((t) => t.promedio));
  let estado = "pendiente";
  if (retirado) estado = "retirado";
  else if (curso.cualitativa) estado = "cualitativo";
  else if (promedio != null) estado = promedio >= 51 ? "aprobado" : "reprobado";
  const nombre = String(matricula.nombre || identidad?.nombre || "Estudiante sin nombre");
  const ci = String(matricula.ci || identidad?.ci || "");
  return { id, nombre, ci, retirado, estado, promedio, trimestres: periodos, asistencia: asistencia(periodos.map((t) => t.asistencia)) };
}

// Función pura. El llamador aporta las colecciones de un solo colegio y año.
// Los perfiles actuales solo completan la identidad, nunca la situación académica.
export function resumenHistorico({
  anio, matriculas = [], asignaciones = [], asistencias = [], actividades = [],
  calificaciones = [], registros_inicial = [], alumnos = [], docentes = []
}) {
  const inscripciones = new Map(), profesores = new Map(), docentesUnicos = new Set();
  const identidades = new Map(alumnos.map((fila) => [fila.id, fila]));
  const nombres = new Map(docentes.map((fila) => [fila.id || fila.uid, fila.nombre]));
  for (const fila of matriculas) {
    const id = fila.alumnoId || fila.id;
    if (id && fila.cursoId) inscripciones.set(id, { ...fila, id });
  }
  for (const fila of asignaciones) {
    const uid = fila.id || fila.docenteUid || fila.uid;
    const origen = fila.cursos || fila.asignaciones || {};
    const ids = Array.isArray(origen) ? origen.map((item) => item.cursoId || item.courseId || item.id) : Object.keys(origen);
    for (const cursoId of ids) {
      if (!uid || !cursoId) continue;
      if (!profesores.has(cursoId)) profesores.set(cursoId, new Set());
      profesores.get(cursoId).add(uid);
      docentesUnicos.add(uid);
    }
  }
  const presentes = indexarAsistencia(asistencias, anio, inscripciones);
  const vigentes = actividades.filter((item) => item.id && !Object.hasOwn(Object.prototype, item.id) && item.activo !== false
    && (!item.fecha || fechaValida(item.fecha, anio))).map((item) => ({ ...item, trimestreId: item.trimestreId || "t1" }));
  const notas = indexarNotas(vigentes, calificaciones, inscripciones);
  const filas = [...inscripciones.values()];
  const ids = new Set([...filas.map((fila) => fila.cursoId), ...profesores.keys()]);
  const cursos = [...ids].map(findCourse).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99)).map((curso) => {
    const { id, nombre } = curso;
    const cualitativa = curso.nivel === "inicial" || id === LEGACY_INITIAL_COURSE_ID;
    const datos = { ...curso, cualitativa };
    const uids = [...(profesores.get(id) || [])];
    const nombresDocentes = uids.map((uid) => nombres.get(uid)).filter(Boolean).sort();
    const calcular = trimestres.map((t) => prepararTrimestre(t, datos, vigentes, notas, presentes, registros_inicial));
    const alumnos = filas.filter((fila) => fila.cursoId === id)
      .map((fila) => resumenAlumno(fila, identidades.get(fila.id), datos, calcular))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return { id, nombre, cualitativa, nombresDocentes, alumnos, ...totales(alumnos, uids.length) };
  });
  return { anio, cursos, ...totales(cursos.flatMap((curso) => curso.alumnos), docentesUnicos.size) };
}
