import { doc, getDocFromServer } from "firebase/firestore";
import { normalizarColegio } from "./contexto.js";
import { aplicarHoras, periodosPrimaria } from "../data/catalog.js";

// El perfil original admite ocho filas o ninguna. El horario de siete filas
// vive en configuración y se guarda en la misma transacción que el perfil.
const referencia = ref => doc(ref, "configuracion", "horarioPrimaria");

export function escribirHorario(tx, ref, colegio, anterior) {
  const { recreoDespues, horasPrimaria, ...perfil } = colegio;
  if (recreoDespues) {
    tx.set(referencia(ref), { recreoDespues, horasPrimaria });
    return { ...perfil, horasPrimaria: [] };
  }
  if (anterior && !anterior.horasPrimaria?.length) tx.delete(referencia(ref));
  return { ...perfil, horasPrimaria };
}

export async function leerPerfil(snapshot, permitirClaveTemporal = false) {
  const perfil = normalizarColegio({ ...snapshot.data(), id: snapshot.id });
  if (perfil.horasPrimaria.length) return perfil;
  let configuracion;
  try {
    configuracion = await getDocFromServer(referencia(snapshot.ref));
  } catch (error) {
    // Hasta el cambio de clave, las reglas solo permiten consultar el perfil.
    if (permitirClaveTemporal && error.code === "permission-denied") return perfil;
    throw error;
  }
  if (!configuracion.exists()) return perfil;
  const { recreoDespues, horasPrimaria } = configuracion.data();
  if (!Number.isInteger(recreoDespues) || recreoDespues < 1 || recreoDespues > 5) return perfil;
  const base = periodosPrimaria(recreoDespues);
  if (aplicarHoras(base, horasPrimaria) === base) return perfil;
  return { ...perfil, recreoDespues, horasPrimaria: horasPrimaria.map(({inicio,fin})=>({inicio,fin})) };
}
