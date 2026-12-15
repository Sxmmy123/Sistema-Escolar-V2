import { getFirestore, getDoc, doc, setDoc } from "firebase/firestore";
import { colegioId } from "../escuela/contexto.js";

export const aliasValido = alias => /^[a-z0-9._-]{1,128}$/.test(alias) &&
  alias !== "." && alias !== ".." && !/^__.*__$/.test(alias);

// El directorio pertenece a la plataforma. Las reglas solo permiten crearlo
// junto al índice correcto o repetir la misma reserva, sin revelar su dueño.
export function registrarAlias(transaction, indice, uid, authEmail) {
  const id = indice.parent.parent.id;
  if (id !== colegioId()) throw new Error("El colegio cambió antes de guardar el acceso.");
  transaction.set(indice, { uid, authEmail });
  transaction.set(doc(indice.firestore, "alias_acceso", indice.id), { colegioId: id, uid });
}

export function errorAlRegistrar(error) {
  if (error?.code !== "permission-denied") return error;
  return new Error("No se pudo reservar el usuario. Verifica que sea único y que tengas permiso para crear el acceso.", { cause: error });
}

export async function vincularCuenta(creator, uid) {
  if (!uid || creator.currentUser?.uid !== uid) throw new Error("La sesión de creación cambió.");
  const ref = doc(getFirestore(creator.app),"vinculaciones",uid);
  const id = colegioId();
  const actual = await getDoc(ref);
  if (!actual.exists()) return setDoc(ref, { colegioId: id });
  if (actual.data().colegioId !== id) throw new Error("Esta cuenta ya pertenece a otro colegio.");
}

