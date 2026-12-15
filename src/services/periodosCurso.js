import { collection, runTransaction, serverTimestamp, setDoc } from "../firebase/scope.js";
import { documentoGestion } from "./rutasFirestore.js";
import { comprobarRevision } from "../offline/cola.js";

export function periodosCurso(db, courseId, year) {
  return collection(documentoGestion(db, "cursos", courseId, year), "trimestres");
}

export function crearGuardadoConPeriodo({ transaction = runTransaction, save = setDoc, timestamp = serverTimestamp } = {}) {
  const known = new Map();
  return async function guardar({ db, uid, year, courseId, termId, kind, sourceRef, periodRef, payload, merge = false, onlyIfMissing = false, revisionEsperada }) {
    if (!["actividad", "asistencia"].includes(kind) || !["t1", "t2", "t3"].includes(termId)) throw new Error("Periodo del curso no valido.");
    const key = [periodRef?.path, uid, year, courseId, termId, kind].join("/");
    const dateKey = `${kind}Fecha`, idKey = `${kind}Id`;
    const knownDate = known.get(key);
    const comprobar = revisionEsperada !== undefined;
    if (!comprobar && !onlyIfMissing && knownDate && knownDate <= payload.fecha) return save(sourceRef, payload, { merge });
    let firstDate;
    let result;
    try {
      firstDate = await transaction(db, async (tx) => {
        const existing = onlyIfMissing || comprobar ? await tx.get(sourceRef) : null;
        if (comprobar && !comprobarRevision(existing?.data(), revisionEsperada, payload)) {
          result = { created: false, data: existing.data() };
          return knownDate;
        }
        if (onlyIfMissing && existing?.exists()) {
          const data = existing.data();
          if (data.trimestreId !== termId) throw new Error("Esta fecha ya tiene asistencia en otro trimestre. Revisa el registro antes de finalizar.");
          result = { created: false, data };
          return knownDate;
        }
        const snapshot = await tx.get(periodRef);
        const previous = snapshot.exists() ? snapshot.data()[dateKey] : "";
        tx.set(sourceRef, payload, { merge });
        if (!previous || payload.fecha < previous) tx.set(periodRef, { [dateKey]: payload.fecha, [idKey]: sourceRef.id, updatedAt: timestamp() }, { merge: true });
        result = { created: true, data: payload };
        return previous && previous <= payload.fecha ? previous : payload.fecha;
      });
    } catch (error) {
      // Un despliegue de reglas pendiente no debe impedir registrar asistencia o actividades.
      if (comprobar || onlyIfMissing || error.code !== "permission-denied") throw error;
      return save(sourceRef, payload, { merge });
    }
    if (known.size > 200) known.clear();
    if (firstDate) known.set(key, firstDate);
    return result;
  };
}

export const guardarConPeriodoCurso = crearGuardadoConPeriodo();
