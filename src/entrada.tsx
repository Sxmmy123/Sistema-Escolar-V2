import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {LoaderCircle} from "lucide-react";
import {signInWithEmailAndPassword,signOut,type User} from "firebase/auth";
import {doc,getDocFromServer,onSnapshot} from "firebase/firestore";
import {auth,firestore} from "./firebase/client.js";
import {ADMIN_USER} from "./firebase/config.js";
import {authEmailForLogin} from "./services/users.js";
import {limpiarDatosPrivados} from "./services/cachePrivada.js";
import {registerServiceWorker} from "./pwa/registerServiceWorker.js";
import {colegioActual,seleccionarColegio} from "./escuela/contexto.js";
import {leerPerfil} from "./escuela/horarioColegio.js";
import {mensaje} from "./escuela/datos";
import {correoDeAcceso,destinoCuenta} from "./escuela/acceso";
import {AccesoPortal} from "./escuela/AccesoPortal";
import {Colegios} from "./escuela/Colegios";
import "./styles.css";
import "./theme.css";
import "./fonts/tipografia.css";
import "./escuela/portal.css";
import "./escuela/ingreso.css";
import "./escuela/academico.css";

registerServiceWorker();
const client=new QueryClient({defaultOptions:{queries:{retry:1,staleTime:30000}}});
const root=createRoot(document.getElementById("portal")!);
let inicio=sessionStorage.getItem("errorV2")||"";
sessionStorage.removeItem("errorV2");

let detenerIdentidad:(()=>void)|undefined;
function limpiarSesion(){
  detenerIdentidad?.();detenerIdentidad=undefined;
  client.clear();
  limpiarDatosPrivados();
  seleccionarColegio(null);
  ADMIN_USER.uid="";
  history.replaceState(null,"",location.pathname);
}

async function salir(){
  await signOut(auth);
  limpiarSesion();
  location.reload();
}

function lista(){
  document.documentElement.dataset.theme="light";
  seleccionarColegio(null);limpiarDatosPrivados();
  history.replaceState(null,"",location.pathname+"#/colegios");
  root.render(<QueryClientProvider client={client}><Colegios salir={salir}/></QueryClientProvider>);
}

async function entrar(user:User, seleccionAnterior=""){
  const {plataforma,id}=await destinoCuenta(user.uid,seleccionAnterior,async (nombre,uid)=>
    (await getDocFromServer(doc(firestore,nombre,uid))).data()
  );
  if(auth.currentUser?.uid!==user.uid)throw Error("Tu sesión ha cambiado.");
  ADMIN_USER.uid=plataforma?user.uid:"";
  if(plataforma && !id)return lista();
  const school=await getDocFromServer(doc(firestore,"colegios",id));
  if(auth.currentUser?.uid!==user.uid)throw Error("Tu sesión ha cambiado.");
  if(!school.exists()){
    if(plataforma)return lista();
    throw Error("No se encontró el colegio asignado.");
  }
  const perfil=await leerPerfil(school,!plataforma);
  if(auth.currentUser?.uid!==user.uid)throw Error("Tu sesión ha cambiado.");
  seleccionarColegio(perfil);
  // Una modificación de identidad se refleja sin reiniciar una planilla abierta.
  detenerIdentidad?.();
  let revision=0;
  let fecha=school.get("updatedAt");
  detenerIdentidad=onSnapshot(school.ref,snap=>{
    const actual=colegioActual();
    if(!snap.exists()||snap.metadata.fromCache||actual.id!==id||auth.currentUser?.uid!==user.uid)return;
    const {nombre,color,escudo,updatedAt}=snap.data();
    if(nombre!==actual.nombre||color!==actual.color||escudo!==actual.escudo)
      seleccionarColegio({...actual,nombre,color,escudo});
    if(!updatedAt||fecha?.isEqual?.(updatedAt))return;
    const version=++revision;
    // Al volver a Horarios se utilizan las filas nuevas, sin descartar la edición en curso.
    leerPerfil(snap,!plataforma).then(nuevo=>{
      if(version!==revision||colegioActual().id!==id||auth.currentUser?.uid!==user.uid)return;
      const {horasInicial,horasPrimaria,recreoDespues}=nuevo;
      seleccionarColegio({...colegioActual(),horasInicial,horasPrimaria,recreoDespues});
      fecha=updatedAt;
    }).catch(()=>{ /* El horario completo se comprobará al volver a entrar. */ });
  },()=>{ /* Se conserva la identidad que ya se verificó al iniciar sesión. */ });
  await import("./main.js");
  root.unmount();
}

async function ingresar(usuario:string,clave:string){
  try {
    const email=await correoDeAcceso(usuario,clave,authEmailForLogin);
    const cred=await signInWithEmailAndPassword(auth,email,clave);
    await entrar(cred.user);
  } catch(e) {
    if(auth.currentUser)await signOut(auth).catch(()=>{});
    limpiarSesion();
    throw e;
  }
}

function mostrarAcceso(error:string){
  document.documentElement.dataset.theme="light";
  limpiarSesion();
  root.render(<AccesoPortal error={error} ingresar={ingresar}/>);
}

async function iniciar(){
  await auth.authStateReady();
  if(auth.currentUser){
    const seleccionAnterior=location.hash==="#/colegios"?"":colegioActual().id;
    try { await entrar(auth.currentUser,seleccionAnterior);return; }
    catch(e){inicio=mensaje(e);await signOut(auth).catch(()=>{});}
  }
  mostrarAcceso(inicio);
}
root.render(<div className="start"><LoaderCircle className="animate-spin"/> Abriendo el sistema…</div>);
iniciar().catch(e=>mostrarAcceso(mensaje(e)));
