import { preferenciasLocales } from "./preferenciasUI.js";
import { coleccionGestion, gestionActual, claveCache } from "./rutasFirestore.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  where
} from "../firebase/scope.js";
import { COURSES, DAYS, SUBJECTS, findCourse, findSubject, scheduleCourseId } from "../data/catalog.js";
import { getAllSchedules } from "./adminData.js";
import { auth, firestore } from "../firebase/client.js";
import { todayIso } from "./teacherData.js";
import { calculateCourseTerm, isAttendanceValue, normalizarEstadoAsistencia } from "./calculoAcademico.js";
import { listarAlumnosMatriculados } from "./matriculas.js";

import { colegioActual } from "../escuela/contexto.js";
import { crearConsultasDireccion } from "./directorConsultas.js";
import { revisionCachePrivada, alLimpiarCachePrivada } from "./cachePrivada.js";

const DIRECTOR_ATTENDANCE_SETTINGS_ID = "sistema";

export function claveLimiteFaltas() {
  return claveCache("director_limite", auth.currentUser?.uid || "");
}

function consultaTrimestre(nombre, trimestreId, cursoId = "") {
  if (!["t1", "t2", "t3"].includes(trimestreId)) throw new Error("Elige un trimestre válido.");
  const filtros = [where("trimestreId", "==", trimestreId)];
  if (cursoId) filtros.push(where("cursoId", "==", cursoId));
  return query(coleccionGestion(firestore, nombre), ...filtros);
}

async function contarRegistros(trimestreId, cursoId) {
  // Inicial no usa notas cuantitativas. La asistencia identifica el periodo con registros.
  const nombre = cursoId && findCourse(cursoId).nivel === "inicial" ? "asistencias" : "calificaciones";
  const snap = await getCountFromServer(consultaTrimestre(nombre, trimestreId, cursoId));
  return snap.data().count;
}

export const direccion = crearConsultasDireccion({
  ambito: () => [colegioActual().id, gestionActual(), auth.currentUser?.uid, revisionCachePrivada()],
  contar: contarRegistros,
  alumnos: () => listDirectorStudents(),
  actividades: listDirectorAllActivities,
  notas: listDirectorGrades,
  asistencia: listDirectorAttendanceByTrimester,
  hoy: listDirectorAttendance,
  recientes: listDirectorRecentAttendance
});
alLimpiarCachePrivada(direccion.limpiar);

function rows(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function listDirectorStudents(courseId = "") {
  return listarAlumnosMatriculados(courseId, { soloActivos: true });
}

function warningTime(value) {
  return value?.toMillis?.() || Number(value?.seconds || 0) * 1000;
}

async function activeStudentWarnings(studentId, trimestreId, { db = firestore, read = getDocs } = {}) {
  if (!studentId) throw new Error("No se encontro el alumno para consultar la advertencia.");
  // La consulta local al alumno usa un indice simple, no un indice de grupo de colecciones.
  const source = collection(db, "alumnos", studentId, "avisos");
  const snapshot = await read(query(source, where("gestionId", "==", gestionActual())));
  return snapshot.docs.filter((item) => {
    const warning = item.data();
    return warning.activa === true && warning.trimestreId === trimestreId;
  }).sort((a, b) => warningTime(b.data().updatedAt || b.data().createdAt) - warningTime(a.data().updatedAt || a.data().createdAt));
}

export async function getDirectorStudentAttendanceWarning(studentId, trimestreId = "t1", clients) {
  const warnings = await activeStudentWarnings(studentId, trimestreId, clients);
  return warnings.length ? { id: warnings[0].id, ...warnings[0].data() } : null;
}

function docentesActivos(db) {
  return query(collection(db, "usuarios"), where("rol", "==", "docente"), where("activo", "==", true));
}

export async function countDirectorTeachers({ db = firestore, count = getCountFromServer } = {}) {
  const snapshot = await count(docentesActivos(db));
  return snapshot.data().count;
}

export async function listDirectorTeachers() {
  const [teachersSnap, assignmentsSnap] = await Promise.all([
    getDocs(docentesActivos(firestore)),
    getDocs(coleccionGestion(firestore, "asignaciones"))
  ]);
  const assignments = Object.fromEntries(rows(assignmentsSnap).map((item) => [item.id, item.cursos || {}]));
  return rows(teachersSnap)
    .map((teacher) => ({
      ...teacher,
      asignaciones: assignments[teacher.id] || {}
    }))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || "")));
}

export async function listDirectorSchedules() {
  const schedules = await getAllSchedules();
  return Object.fromEntries(COURSES.flatMap((course) => {
    const schedule = schedules[scheduleCourseId(course.id)];
    return schedule ? [[course.id, { ...schedule, id: course.id, cursoId: course.id }]] : [];
  }));
}

export async function listDirectorAttendance({ fecha = todayIso(), trimestreId = "" } = {}) {
  const snap = await getDocs(query(coleccionGestion(firestore, "asistencias"), where("fecha", "==", fecha)));
  return rows(snap).filter((item) => !trimestreId || (item.trimestreId || "t1") === trimestreId);
}

export async function listDirectorAttendanceRange({ fechaInicio, fechaFin, trimestreId = "" } = {}) {
  if (!fechaInicio || !fechaFin) return [];
  const snap = await getDocs(query(
    coleccionGestion(firestore, "asistencias"),
    where("fecha", ">=", fechaInicio),
    where("fecha", "<=", fechaFin)
  ));
  return rows(snap).filter((item) => !trimestreId || (item.trimestreId || "t1") === trimestreId);
}

export async function listDirectorAttendanceByTrimester(trimestreId = "t1", cursoId = "") {
  return rows(await getDocs(consultaTrimestre("asistencias", trimestreId, cursoId)));
}

export async function getDirectorAttendanceSettings() {
  const localValue = Number(preferenciasLocales.getItem(claveLimiteFaltas()) ?? 4);
  const fallback = Number.isFinite(localValue) ? Math.max(0, Math.min(30, Math.round(localValue))) : 4;
  try {
    const snap = await getDoc(doc(firestore, "configuracion", DIRECTOR_ATTENDANCE_SETTINGS_ID));
    if (!snap.exists()) return { limiteFaltas: fallback, guardadoEnFirebase: false };
    const value = Number(snap.data()?.limiteFaltasDirector ?? 4);
    const limiteFaltas = Number.isFinite(value) ? Math.max(0, Math.min(30, Math.round(value))) : fallback;
    preferenciasLocales.setItem(claveLimiteFaltas(), String(limiteFaltas));
    return { id: snap.id, ...snap.data(), limiteFaltas, guardadoEnFirebase: true };
  } catch {
    return { limiteFaltas: fallback, guardadoEnFirebase: false };
  }
}

export async function saveDirectorAttendanceSettings(limiteFaltas = 4) {
  const safeLimit = Math.max(0, Math.min(30, Math.round(Number(limiteFaltas) || 0)));
  const payload = {
    limiteFaltasDirector: safeLimit,
    actualizadoPorUid: auth.currentUser?.uid || "",
    actualizadoPor: auth.currentUser?.email || "director",
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(firestore, "configuracion", DIRECTOR_ATTENDANCE_SETTINGS_ID), payload, { merge: true });
    preferenciasLocales.setItem(claveLimiteFaltas(), String(safeLimit));
    return { id: DIRECTOR_ATTENDANCE_SETTINGS_ID, ...payload, limiteFaltas: safeLimit, guardadoEnFirebase: true };
  } catch {
    return { id: DIRECTOR_ATTENDANCE_SETTINGS_ID, ...payload, limiteFaltas: safeLimit, guardadoEnFirebase: false };
  }
}

export async function sendStudentAttendanceWarning({
  student,
  course,
  trimestreId = "t1",
  faltas = 0,
  limiteFaltas = 4,
  mensaje = "",
  activa = false
}) {
  if (!student?.id) throw new Error("No se encontro el alumno para enviar la advertencia.");
  const safeAbsences = Math.max(0, Math.round(Number(faltas) || 0));
  const safeLimit = Math.max(0, Math.round(Number(limiteFaltas) || 0));
  const safeMessage = String(mensaje || "").trim().slice(0, 500);
  const isActive = activa === true;
  if (isActive && !safeMessage) throw new Error("Escribe el mensaje antes de activar la advertencia.");
  const payload = {
    tipo: "advertencia_asistencia",
    gestionId: gestionActual(),
    alumnoId: student.id,
    alumnoNombre: student.nombre || "Alumno",
    cursoId: student.cursoId || course?.id || "",
    cursoNombre: course?.nombre || courseName(student.cursoId),
    trimestreId,
    faltas: safeAbsences,
    limiteFaltas: safeLimit,
    mensaje: safeMessage,
    activa: isActive,
    creadaPorUid: auth.currentUser?.uid || "",
    creadaPor: auth.currentUser?.email || "director",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  const source = collection(firestore, "alumnos", student.id, "avisos");
  const anteriores = await activeStudentWarnings(student.id, trimestreId);
  const batch = writeBatch(firestore);
  anteriores.forEach((aviso) => batch.update(aviso.ref, {
    activa: false, cerradoPorUid: auth.currentUser?.uid || "", cerradoAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
  const ref = isActive ? doc(source) : null;
  if (ref) batch.set(ref, payload);
  await batch.commit();
  return { ...payload, id: ref?.id || "" };
}

export async function listDirectorRecentAttendance(limitCount = 800) {
  const safeLimit = Math.max(1, Math.min(1500, Number(limitCount) || 800));
  const snap = await getDocs(query(
    coleccionGestion(firestore, "asistencias"),
    orderBy("fecha", "desc"),
    limit(safeLimit)
  ));
  return rows(snap);
}

export async function listDirectorRecentAttendanceDays(dayCount = 7, { db = firestore, read = getDocs } = {}) {
  const source = coleccionGestion(db, "asistencias");
  const count = Math.max(1, Math.min(31, Math.floor(Number(dayCount) || 7)));
  const dates = [];
  // Primero se localizan los dias; despues se leen completos, sin cortar un curso a mitad.
  for (let index = 0; index < count; index++) {
    const filters = dates.length ? [where("fecha", "<", dates.at(-1))] : [];
    const snapshot = await read(query(source, ...filters, orderBy("fecha", "desc"), limit(1)));
    if (!snapshot.docs.length) break;
    const date = snapshot.docs[0].data().fecha;
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(date || "")) throw new Error("Hay una fecha de asistencia invalida. No se pudo completar la estadistica.");
    dates.push(date);
  }
  if (!dates.length) return [];
  return rows(await read(query(source, where("fecha", ">=", dates.at(-1)), where("fecha", "<=", dates[0]))));
}

export async function listDirectorActivities(trimestreId = "") {
  const activities = await listDirectorAllActivities(trimestreId);
  return activities.filter((item) => !item.interno && !["material", "materiales"].includes(String(item.tipo || "").toLowerCase()));
}

export async function listDirectorAllActivities(trimestreId = "", cursoId = "") {
  const source = trimestreId ? consultaTrimestre("actividades", trimestreId, cursoId)
    : coleccionGestion(firestore, "actividades");
  return rows(await getDocs(source)).filter((item) => item.activo !== false);
}

export async function listDirectorGrades(trimestreId = "", cursoId = "") {
  const source = trimestreId ? consultaTrimestre("calificaciones", trimestreId, cursoId)
    : coleccionGestion(firestore, "calificaciones");
  return rows(await getDocs(source));
}

export async function listDirectorAudit(limitCount = 12) {
  try {
    const snap = await getDocs(query(collection(firestore, "auditoria"), orderBy("createdAt", "desc"), limit(limitCount)));
    return rows(snap);
  } catch {
    return [];
  }
}

export function attendanceTotals(records = []) {
  return records.reduce((acc, item) => {
    const key = normalizarEstadoAsistencia(item.estado) || "falta";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, { presente: 0, atraso: 0, permiso: 0, falta: 0 });
}

export function attendancePercent(records = []) {
  if (!records.length) return 0;
  const valid = records.filter((item) => isAttendanceValue(item.estado)).length;
  return Math.round((valid / records.length) * 100);
}

// Cada consulta entrega un arreglo nuevo. El índice se libera con ese arreglo
// y no conserva identidad de alumnos al cambiar de usuario o de colegio.
const resumenesAsistencia = new WeakMap();

export function resumenAsistenciaAlumno(student, records) {
  let indice = resumenesAsistencia.get(records);
  if (!indice) {
    indice = new Map();
    for (const row of records) {
      let entrada = indice.get(row.alumnoId);
      if (!entrada) {
        entrada = { records: [] };
        indice.set(row.alumnoId, entrada);
      }
      entrada.records.push(row);
    }
    resumenesAsistencia.set(records, indice);
  }
  const entrada = indice.get(student.id);
  if (!entrada) return { student, records: [], totals: attendanceTotals(), percent: 0, lastAbsence: "" };
  if (!entrada.totals) {
    const filas = entrada.records;
    filas.sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));
    entrada.totals = attendanceTotals(filas);
    entrada.percent = attendancePercent(filas);
    entrada.lastAbsence = [...filas].reverse().find((item) => normalizarEstadoAsistencia(item.estado) === "falta")?.fecha || "";
  }
  return { student, ...entrada };
}

export function courseName(courseId) {
  return findCourse(courseId)?.nombre || courseId || "-";
}

export function subjectName(subjectId) {
  return findSubject(subjectId)?.nombre || subjectId || "-";
}

export function courseShort(courseId) {
  return findCourse(courseId)?.corto || courseName(courseId);
}

export function subjectShort(subjectId) {
  return findSubject(subjectId)?.corto || subjectName(subjectId);
}

export function activeCoursesWithCounts(students = []) {
  const counts = students.reduce((acc, student) => {
    acc[student.cursoId] = (acc[student.cursoId] || 0) + 1;
    return acc;
  }, {});
  return COURSES.map((course) => ({ ...course, total: counts[course.id] || 0 }));
}

export function assignmentText(assignments = {}) {
  const entries = Object.entries(assignments || {});
  if (!entries.length) return "Sin asignacion";
  return entries.map(([courseId, value]) => {
    const subjects = (value?.materias || []).map((subjectId) => subjectShort(subjectId)).join(", ");
    return `${courseShort(courseId)}: ${subjects || "Sin materias"}`;
  }).join(" | ");
}

export function calculateCourseGrades(options = {}) {
  return calculateCourseTerm(options);
}

export { COURSES, DAYS, SUBJECTS };
