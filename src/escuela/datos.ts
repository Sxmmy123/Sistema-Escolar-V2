import {collection,doc,getDoc,getDocFromServer,getDocs,runTransaction, serverTimestamp} from "firebase/firestore";
import {auth,firestore} from "../firebase/client.js";
import { colegioActual,normalizarColegio,seleccionarColegio } from "./contexto.js";
import { limpiarDatosPrivados } from "../services/cachePrivada.js";
import { prepararGestion } from "../services/configuracionSistema.js";
import { paginaColegios } from "./paginaColegios.js";
import { leerPerfil, escribirHorario } from "./horarioColegio.js";
import { validar, type Colegio } from "./modelo";

export type CursorColegio={nombre:string;id:string}|null;
export function colegios(cursor:CursorColegio,cantidad:number):Promise<{items:Colegio[];siguiente:CursorColegio}> {
  return paginaColegios(firestore,cursor,cantidad);
}
export async function completarColegio(id:string):Promise<Colegio> {
  const snap=await getDocFromServer(doc(firestore,"colegios",id));
  if(!snap.exists())throw Error("El colegio ya no está disponible.");
  return leerPerfil(snap);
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
