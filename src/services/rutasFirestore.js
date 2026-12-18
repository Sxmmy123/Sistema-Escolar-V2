import { colegioActual } from "../escuela/contexto.js";
import { collection, doc, getDoc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp } from "../firebase/scope.js";
import { gestionDelCalendario } from "./fechaEscolar.js";
import { passwordChangeBlocksAccess } from "../../functions/password-policy.js";
import { estadoRegistroEscolar } from "./registroEscolar.js";

export const VERSION_MODELO = 2;
const COLECCIONES_GESTION = new Set([
  "matriculas", "asignaciones", "horarios", "actividades", "asistencias", "calificaciones", "comunicados", "registros_inicial", "actividades_inicial", "cursos"
]);
let configuracion = { gestionActivaId: gestionDelCalendario(), versionModelo: 0 };

export function validarGestion(value) {
  const id = String(value ?? "");
  if (!/^20\d{2}$/.test(id)) throw new Error("La gestion debe ser un ano entre 2000 y 2099.");
  return id;
}

export function gestionActual() {
  return configuracion.gestionActivaId;
}

export function configuracionActual() {
  return { ...configuracion };
}

export function establecerConfiguracion(data = {}) {
  configuracion = {
    ...data,
    gestionActivaId: validarGestion(data.gestionActivaId || gestionDelCalendario()),
    versionModelo: Number(data.versionModelo || 0)
  };
  return configuracionActual();
}

export function esGestionAnterior(sistema, calendario) {
  const id = sistema?.gestionActivaId;
  return sistema?.versionModelo === VERSION_MODELO && typeof id === "string" && /^20\d{2}$/.test(id) && id < calendario;
}

function esGestionVigente(sistema, calendario) {
  return sistema.versionModelo === VERSION_MODELO && sistema.gestionActivaId === calendario;
}

function estadoActual(sistema, calendario, anual) {
  return {
    ...sistema,
    gestionActivaId: calendario,
    gestionHabilitada: esGestionVigente(sistema, calendario) && anual?.ano === Number(calendario)
  };
}

// Dos accesos simultáneos del mismo colegio deben abrir un solo año, sin copiar datos académicos.
async function avanzarGestion(db, sistemaRef, anualRef, calendario, uid, comprobarSesion) {
  return runTransaction(db, async tx => {
    const sistema = (await tx.get(sistemaRef)).data() || {};
    comprobarSesion();
    if (!esGestionAnterior(sistema, calendario) && !esGestionVigente(sistema, calendario)) {
      return estadoActual(sistema, calendario);
    }
    const anual = await tx.get(anualRef);
    comprobarSesion();
    if (esGestionVigente(sistema, calendario)) return estadoActual(sistema, calendario, anual.data());
    if (anual.exists() && anual.data().ano !== Number(calendario)) {
      throw new Error("La gestión actual requiere revisión del administrador general.");
    }
    if (!anual.exists()) {
      tx.set(anualRef, { ano: Number(calendario), createdBy: uid, createdAt: serverTimestamp() });
    }
    tx.update(sistemaRef, { gestionActivaId: calendario, updatedAt: serverTimestamp() });
    return estadoActual({ ...sistema, gestionActivaId: calendario }, calendario, { ano: Number(calendario) });
  });
}

export async function cargarConfiguracion(db, { uid, passwordChangeRequired = false, vigente = () => true } = {}) {
  const colegioId = colegioActual().id;
  const calendario = gestionDelCalendario();
  const sistemaRef = doc(db, "configuracion", "sistema");
  const anualRef = doc(db, "gestiones", calendario);
  const comprobarSesion = () => {
    if (!vigente() || colegioActual().id !== colegioId) throw new Error("La sesión o el colegio cambió.");
  };
  const sistema = (await getDoc(sistemaRef)).data() || {};
  comprobarSesion();
  let estado = estadoActual(sistema, calendario);
  if (!passwordChangeBlocksAccess({ passwordChangeRequired }, sistema)) {
    if (uid && esGestionAnterior(sistema, calendario)) {
      try {
        estado = await avanzarGestion(db, sistemaRef, anualRef, calendario, uid, comprobarSesion);
      } catch (error) {
        // Otro ingreso puede terminar antes de que se evalúe nuestra escritura.
        // Solo aceptar el resultado tras verificar los dos documentos en el servidor.
        if (error.code !== "permission-denied") throw error;
        comprobarSesion();
        const vigenteServidor = (await getDocFromServer(sistemaRef)).data() || {};
        if (!esGestionVigente(vigenteServidor, calendario)) throw error;
        const cabecera = (await getDocFromServer(anualRef)).data();
        estado = estadoActual(vigenteServidor, calendario, cabecera);
        if (!estado.gestionHabilitada) throw error;
      }
    } else if (esGestionVigente(sistema, calendario)) {
      estado = estadoActual(sistema, calendario, (await getDoc(anualRef)).data());
    }
  }
  comprobarSesion();
  return establecerConfiguracion(estado);
}

export function observarConfiguracion(db, onChange, onError) {
  // La sesión conserva su año hasta la recarga para no enviar una edición al año siguiente.
  const calendario = gestionDelCalendario();
  const anualRef = doc(db, "gestiones", calendario);
  let stopYear = null;
  let system = {};
  let annual = null;
  let disposed = false;
  const emit = () => {
    if (!disposed) onChange(estadoActual(system, calendario, annual?.data()));
  };
  const stopSystem = onSnapshot(doc(db, "configuracion", "sistema"), (snapshot) => {
    if (disposed) return;
    system = snapshot.data() || {};
    if (!esGestionVigente(system, calendario)) {
      stopYear?.();
      stopYear = null;
      annual = null;
      emit();
    } else if (!stopYear) {
      stopYear = onSnapshot(anualRef, (value) => {
        if (disposed || !esGestionVigente(system, calendario)) return;
        annual = value;
        emit();
      }, onError);
    } else if (annual) emit();
  }, onError);
  return () => { disposed = true; stopSystem(); stopYear?.(); };
}

export function asegurarRegistroDocente(date = new Date()) {
  const estado = estadoRegistroEscolar(configuracionActual(), date);
  if (!estado.habilitada) {
    const error = new Error(estado.mensaje);
    error.code = "gestion/no-habilitada";
    throw error;
  }
}

export function rutaGestion(nombre, gestionId = gestionActual()) {
  if (!COLECCIONES_GESTION.has(nombre)) throw new Error(`Coleccion academica desconocida: ${nombre}`);
  return ["gestiones", validarGestion(gestionId), nombre];
}

export function coleccionGestion(db, nombre, gestionId) {
  return collection(db, ...rutaGestion(nombre, gestionId));
}

export function documentoGestion(db, nombre, id, gestionId) {
  return doc(coleccionGestion(db, nombre, gestionId), id);
}

export function documentoSeguimiento(db, uid, alumnoId, trimestreId, gestionId = gestionActual()) {
  if (!["t1", "t2", "t3"].includes(trimestreId)) throw new Error("Trimestre no valido.");
  return doc(db, "usuarios", uid, "seguimientos", `${validarGestion(gestionId)}_${trimestreId}_${alumnoId}`);
}

export function claveCache(tipo, uid, ...partes) {
  return ["escolar", `v${VERSION_MODELO}`, colegioActual().id, gestionActual(), uid, tipo, ...partes].join("_");
}
