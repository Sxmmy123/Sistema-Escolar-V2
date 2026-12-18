import { doc as documentoGlobal, getDocFromServer } from "firebase/firestore";
import { colegioActual } from "../escuela/contexto.js";
import { doc, getDoc, serverTimestamp, writeBatch } from "../firebase/scope.js";
import { auth, firestore } from "../firebase/client.js";
import { COURSES, SUBJECTS, LEGACY_INITIAL_COURSE_ID } from "../data/catalog.js";
import { cargarConfiguracion, esGestionAnterior, establecerConfiguracion, validarGestion, VERSION_MODELO } from "./rutasFirestore.js";
import { gestionDelCalendario } from "./fechaEscolar.js";

export async function prepararGestion(gestionId, clients = { auth, firestore }) {
  const gestion = validarGestion(gestionId);
  const calendario = gestionDelCalendario(clients.now?.() ?? new Date());
  if (gestion > calendario) throw new Error(`El ano actual es ${calendario}. No se pueden iniciar gestiones futuras.`);
  if (gestion < calendario) throw new Error("Las gestiones anteriores solo están disponibles en el historial del administrador general.");
  const uid = clients.auth.currentUser?.uid;
  if (!uid) throw new Error("Ingresa como administrador.");
  const db = clients.firestore;
  const colegioId = colegioActual().id;
  const vigente = () => clients.auth.currentUser?.uid === uid && colegioActual().id === colegioId;
  const [sistema, institucion, catalogo, anual, perfil] = await Promise.all([
    getDoc(doc(db, "configuracion", "sistema")), getDoc(doc(db, "configuracion", "institucion")),
    getDoc(doc(db, "catalogos", "escolar")), getDoc(doc(db, "gestiones", gestion)), getDoc(doc(db, "usuarios", uid))
  ]);
  if (!vigente()) throw new Error("La sesión o el colegio cambió.");
  const avanzar = esGestionAnterior(sistema.data(), calendario);
  if (sistema.data()?.versionModelo === VERSION_MODELO && !avanzar && sistema.data().gestionActivaId !== gestion) {
    throw new Error("Revisa el año configurado en el colegio antes de continuar.");
  }
  const preparado = institucion.exists() && catalogo.exists() && catalogo.data().version >= 2 && perfil.exists();
  const batch = writeBatch(db);
  const datos = { limiteFaltasDirector: 4, ...(sistema.exists() ? sistema.data() : {}), gestionActivaId: gestion, versionModelo: VERSION_MODELO };
  if (sistema.exists() && sistema.data().gestionActivaId === gestion && sistema.data().versionModelo === VERSION_MODELO &&
      preparado && anual.exists() && anual.data().ano === Number(gestion)) {
    return establecerConfiguracion({ ...datos, gestionHabilitada: true });
  }
  // Solo el administrador general prepara un colegio nuevo o repara sus datos base.
  const plataforma = await getDocFromServer(documentoGlobal(db, "plataforma", uid));
  if (plataforma.data()?.activo !== true) throw new Error("Solo el administrador general puede preparar el colegio.");
  if (!vigente()) throw new Error("La sesión o el colegio cambió.");
  if (avanzar && preparado) return cargarConfiguracion(db, { uid, vigente });
  if (!perfil.exists()) batch.set(doc(db, "usuarios", uid), {
    nombre: clients.auth.currentUser.displayName || "Administrador", rol: "admin", activo: true,
    authEmail: clients.auth.currentUser.email, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  });
  if (!avanzar) batch.set(doc(db, "configuracion", "sistema"), {
    gestionActivaId: gestion, versionModelo: VERSION_MODELO,
    ...(!sistema.exists() ? { limiteFaltasDirector: 4 } : {}), updatedAt: serverTimestamp()
  }, { merge: true });
  if (!institucion.exists()) batch.set(doc(db, "configuracion", "institucion"), {
    nombre: colegioActual().nombre, distrito: colegioActual().distrito, turno: colegioActual().turno,
    nivel: "Primaria Comunitaria Vocacional", updatedAt: serverTimestamp()
  });
  if (!avanzar && (!anual.exists() || anual.data().ano !== Number(gestion))) batch.set(doc(db, "gestiones", gestion), { ano: Number(gestion), ...(!anual.exists() ? { createdAt: serverTimestamp(), createdBy: uid } : {}) }, { merge: true });
  if (!catalogo.exists()) {
    batch.set(doc(db, "catalogos", "escolar"), { version: 2, createdAt: serverTimestamp() });
    for (const curso of COURSES) batch.set(doc(db, "catalogos", "escolar", "cursos", curso.id), { ...curso, activo: true });
    for (const [orden, materia] of SUBJECTS.entries()) batch.set(doc(db, "catalogos", "escolar", "materias", materia.id), { ...materia, orden, activo: true });
  } else if (catalogo.data().version < 2 || !catalogo.data().version) {
    batch.set(doc(db, "catalogos", "escolar"), { version: 2, updatedAt: serverTimestamp() }, { merge: true });
    for (const curso of COURSES) {
      const metadata = curso.nivel === "inicial" ? { ...curso, activo: true } : { nivel: curso.nivel, modalidadEvaluacion: curso.modalidadEvaluacion };
      batch.set(doc(db, "catalogos", "escolar", "cursos", curso.id), metadata, { merge: true });
    }
    // Retain the combined course for explicit review; never move its enrollments automatically.
    batch.set(doc(db, "catalogos", "escolar", "cursos", LEGACY_INITIAL_COURSE_ID), { activo: false, requiereRevision: true }, { merge: true });
  }
  await batch.commit();
  if (!vigente()) throw new Error("La sesión o el colegio cambió.");
  if (avanzar) return cargarConfiguracion(db, { uid, vigente });
  return establecerConfiguracion({ ...datos, gestionHabilitada: true });
}
