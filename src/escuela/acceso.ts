import {ID_VALIDO} from "./contexto.js";
import {normalizarCorreoReal} from "../services/correoCuenta.js";

// El administrador puede iniciar sesión por correo incluso antes de crear
// el primer colegio. El rol nunca se deduce de la dirección ingresada.
export async function correoDeAcceso(
  usuario: string,
  clave: string,
  resolver: (usuario: string, opciones: {password: string}) => Promise<string>
) {
  const login = usuario.trim();
  if (!login || !clave) throw Error("Escribe tu usuario y contraseña.");
  return login.includes("@") ? normalizarCorreoReal(login) : resolver(login, {password: clave});
}

type Leer = (coleccion: "plataforma" | "vinculaciones", uid: string) =>
  Promise<{activo?: unknown; colegioId?: unknown} | undefined>;

export async function destinoCuenta(uid: string, seleccionAnterior: string, leer: Leer) {
  if ((await leer("plataforma", uid))?.activo === true) {
    return {plataforma: true, id: ID_VALIDO.test(seleccionAnterior) ? seleccionAnterior : ""};
  }
  // La selección previa solo sirve para reabrir el colegio del gestor.
  // Para el resto siempre se consulta la vinculación del UID autenticado.
  const id = (await leer("vinculaciones", uid))?.colegioId;
  if (typeof id !== "string" || !ID_VALIDO.test(id)) {
    throw Error("Tu cuenta aún no tiene un colegio asignado. Consulta con administración.");
  }
  return {plataforma: false, id};
}
