import { collection, documentId, getDocs, limit, orderBy, query, startAfter } from "firebase/firestore";
import { normalizarColegio } from "./contexto.js";

// El ID resuelve empates de nombre. El cursor no conserva snapshots ni escudos en la clave.
// La ficha no necesita consultar el horario adicional de cada colegio con un solo recreo.
export async function paginaColegios(db, cursor, cantidad) {
  const q=query(collection(db,"colegios"),orderBy("nombre"),orderBy(documentId()),
    ...(cursor?[startAfter(cursor.nombre,cursor.id)]:[]),limit(cantidad+1));
  const {docs}=await getDocs(q);
  const items=docs.slice(0,cantidad).map(d=>normalizarColegio({...d.data(),id:d.id}));
  const ultimo=docs[cantidad-1];
  const siguiente=docs.length>cantidad?{nombre:ultimo.get("nombre"),id:ultimo.id}:null;
  return {items,siguiente};
}
