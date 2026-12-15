// Sólo se persisten marcas sin sincronizar. La lista, los nombres y las
// observaciones se conservan únicamente en memoria durante la sesión abierta.
export function ambito(colegio, uid, gestion) {
  if (!colegio || !uid || !/^20\d\d$/.test(gestion)) return "";
  return JSON.stringify([colegio, uid, gestion]);
}

export const claveLista = (scope, curso, fecha, trimestre) => JSON.stringify([scope, curso, fecha, trimestre]);
export const claveMarca = (scope, curso, fecha, alumno) => JSON.stringify([scope, curso, fecha, alumno]);

export function revisionMarca(record) {
  if (!record) return null;
  const timestamp = record.updatedAt;
  return JSON.stringify([
    record.trimestreId, record.estado === "licencia" ? "permiso" : record.estado,
    record.registradoPorUid || "", record.horaRegistroISO || "",
    timestamp?.seconds ?? null, timestamp?.nanoseconds ?? null
  ]);
}

export function comprobarRevision(previo, revision, payload) {
  if (previo && previo.trimestreId === payload.trimestreId && previo.estado === payload.estado) {
    // Si ya se confirmó la misma marca en otro envío, no reescribirla.
    return false;
  }
  if (revision !== revisionMarca(previo)) {
    throw Object.assign(new Error("La asistencia cambió en el servidor."), {
      code: "offline/conflicto",
      actualizado: previo?.estado || "sin registrar"
    });
  }
  return true;
}

export function construirMarca(scope, input, record) {
  const { course, student, fecha, trimestreId, estado } = input;
  if (!scope || !course?.id || !student?.id || !/^(presente|falta|atraso|permiso|licencia)$/.test(estado)) {
    throw new Error("No se pudo preparar la asistencia.");
  }
  return {
    id: claveMarca(scope, course.id, fecha, student.id), scope, curso: course.id, alumno: student.id,
    fecha, trimestreId, estado, revision: revisionMarca(record), token: crypto.randomUUID(), creada: Date.now()
  };
}

function abrir() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("escolar-v2-asistencia", 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore("pendientes", { keyPath: "id" });
      store.createIndex("scope", "scope");
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function transaccion(mode, action) {
  const db = await abrir();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("pendientes", mode);
      const store = tx.objectStore("pendientes");
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("No se pudo guardar en este dispositivo."));
      action(store, (value) => { result = value; });
    });
  } finally { db.close(); }
}

export function pendientes(scope) {
  if (!scope) return Promise.resolve([]);
  return transaccion("readonly", (store, done) => {
    const r = store.index("scope").getAll(scope);
    r.onsuccess = () => done(r.result.sort((a, b) => a.creada - b.creada));
  });
}

export async function encolar(marca) {
  const ok = await transaccion("readwrite", (store, done) => {
    const r = store.get(marca.id);
    r.onsuccess = () => {
      const anterior = r.result;
      if (anterior && anterior.trimestreId !== marca.trimestreId) return done(false);
      // Al corregir una marca pendiente siempre conservamos la versión del servidor.
      store.put(anterior ? { ...marca, revision: anterior.revision } : marca);
      done(true);
    };
  });
  if (!ok) throw new Error("Ya hay una asistencia pendiente para esta fecha en otro trimestre.");
}

export function resolver(marca, mensaje) {
  return transaccion("readwrite", (store, done) => {
    const r = store.get(marca.id);
    r.onsuccess = () => {
      // Una nueva edición desde otra pestaña no se elimina con la respuesta anterior.
      if (!r.result || r.result.token !== marca.token || r.result.scope !== marca.scope) return done(false);
      if (mensaje) store.put({ ...r.result, mensaje });
      else store.delete(marca.id);
      done(true);
    };
  });
}
