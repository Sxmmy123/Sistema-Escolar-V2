import {
  collection, doc, documentId, getDocsFromServer, limit, orderBy, query, startAfter, where
} from "firebase/firestore";
import { auth, firestore } from "../firebase/client.js";
import { isMainAdmin } from "../services/authSession.js";
import { gestionDelCalendario } from "../services/fechaEscolar.js";
import { resumenHistorico } from "../services/resumenHistorico.js";

// La consulta no cambia el colegio en sesión ni modifica la gestión de ningún usuario.
const anterior = id => /^20\d{2}$/.test(id) && id < gestionDelCalendario();
function comprobar(signal) {
  signal.throwIfAborted();
  if (!isMainAdmin(auth.currentUser)) throw new Error("Solo el administrador general puede consultar el historial.");
}

export async function listarArchivo(colegioId, signal) {
  comprobar(signal);
  const cabeceras = await getDocsFromServer(collection(firestore, "colegios", colegioId, "gestiones"));
  comprobar(signal);
  return cabeceras.docs.filter(d => anterior(d.id) && d.data().ano === Number(d.id)).map(d => d.id).sort().reverse();
}

// Limitar el tamaño de cada respuesta y detener nuevas lecturas si se sale del historial.
async function documentos(ref, nombre, revisar, ...filtros) {
  const filas = [], tamano = 1000;
  const base = query(collection(ref, nombre), ...filtros, orderBy(documentId()), limit(tamano));
  let pagina = base;
  for (;;) {
    revisar();
    const datos = await getDocsFromServer(pagina);
    for (const item of datos.docs) filas.push({ ...item.data(), id: item.id });
    if (datos.size < tamano) return filas;
    pagina = query(base, startAfter(datos.docs.at(-1)));
  }
}

async function perfiles(colegio, nombre, claves, revisar) {
  const ids = Array.from(new Set(claves)).filter(id => typeof id === "string" && id && !id.includes("/"));
  const filas = [];
  for (let i = 0; i < ids.length; i += 30) {
    revisar();
    const datos = await getDocsFromServer(query(collection(colegio, nombre), where(documentId(), "in", ids.slice(i, i + 30))));
    for (const item of datos.docs) {
      const {nombre: persona, ci} = item.data();
      filas.push({id: item.id, nombre: persona, ...(nombre === "alumnos" ? {ci} : {})});
    }
  }
  return filas;
}

export async function consultarArchivo(colegioId, anio, signal) {
  return leerResumenAnual(firestore, colegioId, anio, () => comprobar(signal));
}

export async function leerResumenAnual(db, colegioId, anio, revisar) {
  revisar();
  if (!anterior(anio)) throw new Error("La gestión debe estar cerrada.");
  const colegio = doc(db, "colegios", colegioId);
  const ref = doc(colegio, "gestiones", anio);
  const [matriculas, asignaciones] = await Promise.all([
    documentos(ref, "matriculas", revisar), documentos(ref, "asignaciones", revisar)
  ]);
  const [alumnos, docentes, asistencias, actividades, calificaciones, informes] = await Promise.all([
    perfiles(colegio, "alumnos", matriculas.map(m => m.alumnoId || m.id), revisar),
    perfiles(colegio, "usuarios", asignaciones.map(a => a.id), revisar),
    matriculas.length ? documentos(ref, "asistencias", revisar) : [],
    matriculas.length ? documentos(ref, "actividades", revisar) : [],
    matriculas.length ? documentos(ref, "calificaciones", revisar) : [],
    matriculas.length ? documentos(ref, "registros_inicial", revisar, where("tipo", "==", "informe")) : []
  ]);
  revisar();
  const datos = resumenHistorico({ anio, matriculas, asignaciones, alumnos, docentes, asistencias, actividades,
    calificaciones, registros_inicial: informes.filter(r => r.aprobado === true) });
  return { ...datos, colegioId };
}
