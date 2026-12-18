import { collection, doc, documentId, getDoc, getDocs, query, where } from "../firebase/scope.js";
import { auth, firestore } from "../firebase/client.js";
import { colegioActual } from "../escuela/contexto.js";
import { revisionCachePrivada } from "./cachePrivada.js";
import { coleccionGestion, gestionActual } from "./rutasFirestore.js";

export function alumnoConMatricula(id, alumno, matricula) {
  return {
    ...alumno, id,
    cursoId: matricula.cursoId,
    numeroAgregacion: matricula.numeroAgregacion,
    numeroLista: matricula.numeroAgregacion,
    estado: matricula.estado,
    alumnoAntiguo: matricula.alumnoAntiguo === true,
    activo: alumno.activo !== false && matricula.estado === "activo",
    retirado: matricula.estado === "retirado"
  };
}

// Las reglas permiten a dirección y administración consultar fichas por lotes.
// El docente sigue necesitando un get por ficha para acreditar su propio curso.
const TAMANO_LOTE = 30;
const LOTES_SIMULTANEOS = 6;

async function fichasPorId(ref, ids, { docente, read, readOne, comprobar }) {
  const fichas = new Map();
  if (docente) {
    const docs = await Promise.all(ids.map(id => readOne(doc(ref, id))));
    for (const ficha of docs) if (ficha.exists()) fichas.set(ficha.id, ficha.data());
    return fichas;
  }

  for (let i = 0; i < ids.length; i += TAMANO_LOTE * LOTES_SIMULTANEOS) {
    comprobar();
    const lotes = [];
    const fin = Math.min(ids.length, i + TAMANO_LOTE * LOTES_SIMULTANEOS);
    for (let j = i; j < fin; j += TAMANO_LOTE) {
      const lote = ids.slice(j, j + TAMANO_LOTE);
      lotes.push(read(query(ref, where(documentId(), "in", lote))));
    }
    for (const resultado of await Promise.all(lotes)) {
      for (const ficha of resultado.docs) fichas.set(ficha.id, ficha.data());
    }
  }
  return fichas;
}

export async function listarAlumnosMatriculados(courseId = "", {
  soloActivos = false, docente = false, db = firestore, read = getDocs, readOne = getDoc
} = {}) {
  const colegio = colegioActual().id;
  const gestion = gestionActual();
  const uid = auth.currentUser?.uid;
  const revision = revisionCachePrivada();
  function comprobar() {
    if (colegio !== colegioActual().id || gestion !== gestionActual() ||
        uid !== auth.currentUser?.uid || revision !== revisionCachePrivada()) {
      throw new Error("La sesión, el colegio o la gestión cambió. Vuelve a abrir la lista.");
    }
  }

  const filtros = [];
  if (courseId) filtros.push(where("cursoId", "==", courseId));
  if (soloActivos) filtros.push(where("estado", "==", "activo"));
  const source = coleccionGestion(db, "matriculas", gestion);
  const registro = collection(db, "alumnos");
  const snapshot = await read(filtros.length ? query(source, ...filtros) : source);
  comprobar();
  if (!snapshot.docs.length) return [];
  const ids = snapshot.docs.map(item => item.id);
  const fichas = await fichasPorId(registro, ids, { docente, read, readOne, comprobar });
  comprobar();

  // Partir de las matrículas conserva el orden original en empates de número de lista.
  const alumnos = [];
  for (const matricula of snapshot.docs) {
    const ficha = fichas.get(matricula.id);
    if (!ficha) continue;
    const alumno = alumnoConMatricula(matricula.id, ficha, matricula.data());
    if (!soloActivos || alumno.activo) alumnos.push(alumno);
  }
  return alumnos.sort((a, b) => Number(a.numeroAgregacion || 0) - Number(b.numeroAgregacion || 0));
}
