import {collection,doc,getDoc,getDocs,runTransaction, serverTimestamp} from "firebase/firestore";
import {auth,firestore} from "../firebase/client.js";
import { colegioActual,normalizarColegio,seleccionarColegio } from "./contexto.js";
import { limpiarDatosPrivados } from "../services/cachePrivada.js";
import { prepararGestion } from "../services/configuracionSistema.js";
import { leerPerfil, escribirHorario } from "./horarioColegio.js";
import { validar, type Colegio } from "./modelo";

export async function colegios() {
  const snap=await getDocs(collection(firestore,"colegios"));
  const perfiles:Colegio[]=await Promise.all(snap.docs.map(d=>leerPerfil(d)));
  return perfiles.sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
}
export async function guardar(c:Colegio,nuevo:boolean) {
  validar(c);
  const ref=doc(firestore,"colegios",c.id);
  const colegio=normalizarColegio(c);
  await runTransaction(firestore,async tx=>{
    const anterior=await tx.get(ref);
    const existe=anterior.exists();
    if(nuevo && existe) throw Error("El código ya existe. Prueba con otro.");
    if(!nuevo && !existe) throw Error("El colegio ya no está disponible.");
    const perfil=escribirHorario(tx,ref,colegio,anterior.data());
    tx.set(ref,{...perfil,...(nuevo?{createdAt:serverTimestamp()}:{}),updatedAt:serverTimestamp()},{merge:true});
    if(!nuevo) tx.set(doc(ref,"configuracion","institucion"),{nombre:colegio.nombre, distrito:colegio.distrito,
      turno:colegio.turno,updatedAt:serverTimestamp()},{merge:true});
  });
  return colegio as Colegio;
}
export async function gestiones(id:string) {
  const ref=doc(firestore,"colegios",id);
  const [lista,conf]=await Promise.all([getDocs(collection(ref,"gestiones")),getDoc(doc(ref,"configuracion","sistema"))]);
  return {anios:lista.docs.map(d=>d.id).filter(id=>/^20\d\d$/.test(id)), activa:String(conf.data()?.gestionActivaId||"")};
}
export function elegir(c:Colegio) {
  if(colegioActual().id!==c.id) limpiarDatosPrivados();
  seleccionarColegio(c);
}
export async function abrir(c:Colegio,gestion:string) {
  const uid=auth.currentUser?.uid;
  if(!uid)throw Error("Vuelve a iniciar sesión.");
  elegir(c);
  await prepararGestion(gestion);
  if(auth.currentUser?.uid!==uid) throw Error("La sesión ha cambiado.");
  history.replaceState(null,"",location.pathname+"#/admin");
  location.reload();
}
export function mensaje(e:unknown) {
  const err=e as {code?:string,message?:string};
  if(err?.code==="permission-denied") return "Acceso denegado. Revisa el colegio, el rol y las reglas de Firestore.";
  if(err?.code==="unavailable" || !navigator.onLine) return "No hay conexión con el servidor. Vuelve a intentarlo al recuperar internet.";
  if(["auth/too-many-requests","functions/resource-exhausted","resource-exhausted"].includes(err?.code||"")) return "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
  if(["auth/invalid-credential","auth/invalid-login-credentials","auth/user-not-found","auth/wrong-password","functions/unauthenticated","unauthenticated"].includes(err?.code||"")) return "Usuario o contraseña incorrectos.";
  if(err?.code?.startsWith("auth/")) return "Revisa los datos de acceso o solicita ayuda a tu administrador.";
  if(err?.code?.startsWith("functions/"))return "No se pudo verificar tu cuenta. Intenta de nuevo con tu correo o consulta con administración.";
  return err?.message || "No se pudo completar la operación.";
}
