import { auth } from "../firebase/client.js";
import { colegioActual } from "../escuela/contexto.js";
import { gestionActual, asegurarRegistroDocente } from "../services/rutasFirestore.js";
import { validarFechaGestion } from "../services/registroEscolar.js";
import { exigirTrimestreDocente } from "../services/relevoDocente.js";
import { alLimpiarCachePrivada, revisionCachePrivada } from "../services/cachePrivada.js";
import { ambito, claveLista, construirMarca, encolar, pendientes, resolver } from "./cola.js";

export const sinRed = () => globalThis.navigator?.onLine === false;
export const sesion = () => ambito(colegioActual()?.id, auth.currentUser?.uid, gestionActual());
const clave = (scope) => "asistencia-confiable:" + scope;
export const anunciar = (detalle = false) => window.dispatchEvent(new CustomEvent("escolar:pendientes", { detail: detalle }));
export function autorizado(scope) {
  try { return Boolean(scope && scope === sesion() && localStorage.getItem(clave(scope)) === "si"); }
  catch { return false; }
}

const listas = new Map(); // Los nombres nunca van a IndexedDB.
let enCurso;
alLimpiarCachePrivada(() => { listas.clear(); });
if (typeof window !== "undefined") window.addEventListener("teacher-assignment-changed", () => listas.clear());

export async function confiar(scope, aceptar) {
  if (!scope || scope !== sesion()) throw new Error("Vuelve a iniciar sesión.");
  if (!globalThis.indexedDB) throw new Error("Este navegador no permite guardar marcas sin conexión.");
  const cola = await pendientes(scope);
  if (scope !== sesion()) throw new Error("Cambió la sesión.");
  if (aceptar) localStorage.setItem(clave(scope), "si");
  else {
    if (cola.length) throw new Error("Sincroniza o descarta las marcas pendientes antes de desactivar.");
    localStorage.removeItem(clave(scope));
    listas.clear();
  }
  anunciar(true);
}

const copiaId = ({ scope, curso, fecha, trimestre }) => claveLista(scope, curso, fecha, trimestre);

export async function cargarLista(contexto, curso, fecha, trimestre, leer) {
  const scope = sesion();
  if (!autorizado(scope)) {
    if (sinRed()) throw Object.assign(new Error("Necesitas una conexión para abrir esta lista."), { code: "unavailable" });
    return leer();
  }
  const revision = revisionCachePrivada();
  const clave = copiaId({ scope, curso, fecha, trimestre });
  if (contexto.uid !== auth.currentUser?.uid) throw new Error("Cambió la sesión.");
  let copia;
  if (sinRed()) {
    copia = listas.get(clave);
    if (!copia) throw Object.assign(new Error("Primero abre esta lista con conexión."), { code: "offline/lista" });
  } else {
    const [students, records] = await leer();
    copia = { students, records };
  }
  const locales = await pendientes(scope);
  if (!autorizado(scope) || revision !== revisionCachePrivada()) throw new Error("Cambió la sesión.");
  if (listas.size > 30) listas.delete(listas.keys().next().value);
  listas.set(clave, copia);
  const vista = { ...copia.records };
  for (const item of locales) {
    if (item.curso !== curso || item.fecha !== fecha || item.trimestreId !== trimestre) continue;
    vista[item.alumno] = { ...vista[item.alumno], estado: item.estado, pendiente: true, conflicto: Boolean(item.mensaje) };
  }
  return [copia.students, vista];
}

export async function marcar(contexto, input) {
  const { saveAttendance } = await import("../services/teacherData.js");
  const scope = sesion();
  const { course, student, fecha, trimestreId, observacion } = input;
  if (!contexto.uid || contexto.uid !== auth.currentUser?.uid) throw new Error("Cambió la sesión.");
  if (!sinRed() && !autorizado(scope)) return saveAttendance(input);
  if (!autorizado(scope)) throw new Error("Activa la asistencia sin conexión en un dispositivo de confianza.");
  asegurarRegistroDocente();
  exigirTrimestreDocente(contexto, trimestreId);
  validarFechaGestion(fecha, gestionActual());
  const existentes = await pendientes(scope);
  if (!autorizado(scope)) throw new Error("Cambió la sesión.");
  const pendiente = existentes.find(item => item.fecha === fecha && item.curso === course.id && item.alumno === student.id);
  if (!sinRed()) {
    if (pendiente) throw new Error("Revisa la marca pendiente en el indicador de conexión antes de modificarla.");
    return saveAttendance(input);
  }
  const copia = listas.get(claveLista(scope, course.id, fecha, trimestreId));
  if (!copia || !copia.students.some(s => s.id === student.id)) throw new Error("Primero abre la lista con conexión.");
  const anterior = copia.records[student.id];
  if (observacion !== undefined && observacion !== (anterior?.observacion || "")) {
    throw new Error("Las observaciones requieren conexión. Conserva la observación original para registrar la marca.");
  }
  if (pendiente?.mensaje) throw new Error("Revisa el conflicto pendiente antes de volver a marcar.");
  await encolar(construirMarca(scope, input, anterior));
  anunciar();
  if (!sinRed()) void sincronizar().catch(() => {});
  return { ...anterior, estado: input.estado, alumnoId: student.id, cursoId: course.id, trimestreId, fecha, pendiente: true };
}

export function nombreEnSesion(item) {
  const lista = listas.get(claveLista(item.scope, item.curso, item.fecha, item.trimestreId));
  return lista?.students.find(s => s.id === item.alumno)?.nombre || "Registro " + item.alumno.slice(-6);
}

export const sincronizando = () => Boolean(enCurso);

async function enviar(scope, reintentar) {
  const revision = revisionCachePrivada();
  const vigente = () => autorizado(scope) && !sinRed() && revisionCachePrivada() === revision;
  const lote = await pendientes(scope);
  if (!lote.some(item => reintentar || !item.mensaje) || !vigente()) return false;
  const { getTeacherContext, getTeacherStudents, saveAttendance } = await import("../services/teacherData.js");
  if (!vigente()) return false;
  const profesor = await getTeacherContext(auth.currentUser.uid, { forceRemote: true });
  const cursos = new Map();
  let actualizar = false;
  for (const item of lote) {
    if (!vigente()) break;
    if (item.mensaje && !reintentar) continue;
    try {
      exigirTrimestreDocente(profesor, item.trimestreId);
      const course = profesor.courses.find(c => c.id === item.curso);
      if (!course) throw new Error("Ya no tienes acceso a este curso.");
      if (!cursos.has(course.id)) cursos.set(course.id, await getTeacherStudents(course.id, { forceRemote: true }));
      const student = cursos.get(course.id).find(s => s.id === item.alumno);
      if (!student) throw new Error("La matrícula ya no está activa.");
      if (!vigente()) break;
      await saveAttendance({ course, student, fecha: item.fecha, estado: item.estado, trimestreId: item.trimestreId, revisionEsperada: item.revision, sigueVigente: vigente });
      await resolver(item);
      listas.delete(claveLista(scope, item.curso, item.fecha, item.trimestreId));
      actualizar = true;
    } catch (error) {
      if (!vigente() || ["unavailable", "deadline-exceeded", "aborted", "cancelled", "network-request-failed"].includes(error.code)) break;
      if (error.code === "offline/conflicto") await resolver(item, "En el servidor figura " + error.actualizado + ". Revisa esta marca.");
      else if (error.code === "permission-denied" || !error.code) await resolver(item, "Revisa la matrícula, el curso y tus permisos antes de reintentar.");
      else throw error;
      actualizar = true;
    }
  }
  return actualizar;
}

export function sincronizar(reintentar = false) {
  const scope = sesion();
  if (enCurso) return enCurso;
  if (!autorizado(scope) || sinRed()) return Promise.resolve(false);
  let changed = false;
  enCurso = enviar(scope, reintentar).then(result => { changed = result; return result; }).finally(() => {
    enCurso = null;
    if (scope === sesion()) anunciar(changed);
  });
  anunciar();
  return enCurso;
}
