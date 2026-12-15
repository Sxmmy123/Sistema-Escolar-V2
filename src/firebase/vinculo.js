import { getFirestore, getDoc, doc, setDoc } from "firebase/firestore";
import { colegioId } from "../escuela/contexto.js";
export async function vincularCuenta(creator, uid) {
  if (!uid || creator.currentUser?.uid !== uid) throw new Error("La sesión de creación cambió.");
  const ref = doc(getFirestore(creator.app),"vinculaciones",uid);
  const id = colegioId();
  const actual = await getDoc(ref);
  if (!actual.exists()) return setDoc(ref, { colegioId: id });
  if (actual.data().colegioId !== id) throw new Error("Esta cuenta ya pertenece a otro colegio.");
}

