import {falloTemporal} from "../services/conexion.js";

export function mensaje(e:unknown) {
  const err=e as {code?:string,message?:string};
  if(err?.code==="permission-denied") return "Acceso denegado. Revisa el colegio, el rol y las reglas de Firestore.";
  if(falloTemporal(e)||(typeof navigator!=="undefined"&&navigator.onLine===false)) return "No hay conexión con el servidor. Vuelve a intentarlo al recuperar internet.";
  if(["auth/too-many-requests","functions/resource-exhausted","resource-exhausted"].includes(err?.code||"")) return "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
  if(["auth/invalid-credential","auth/invalid-login-credentials","auth/user-not-found","auth/wrong-password","functions/unauthenticated","unauthenticated"].includes(err?.code||"")) return "Usuario o contraseña incorrectos.";
  if(err?.code?.startsWith("auth/")) return "Revisa los datos de acceso o solicita ayuda a tu administrador.";
  if(err?.code?.startsWith("functions/"))return "No se pudo verificar tu cuenta. Intenta de nuevo con tu correo o consulta con administración.";
  return err?.message || "No se pudo completar la operación.";
}
