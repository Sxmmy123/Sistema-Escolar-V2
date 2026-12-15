// Todos los servicios académicos reciben referencias relativas al colegio activo.
// Las subcolecciones y las referencias de documentos conservan su ruta.
import { collection as baseCollection, doc as baseDoc } from "firebase/firestore";
import { colegioId } from "../escuela/contexto.js";
export * from "firebase/firestore";
const scoped = (make, db, parts) => db?.type === "document" || db?.type === "collection"
  ? make(db,...parts) : make(db,"colegios",colegioId(),...parts);
export const collection = (db,...parts) => scoped(baseCollection, db, parts);
export const doc = (db,...parts) => scoped(baseDoc, db, parts);
export function collectionGroup(){ throw new Error("Las consultas académicas requieren un colegio explícito."); }

