import {useState, type FormEvent} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {ArrowRight, Building2, ChevronLeft, Eye, EyeOff, KeyRound, LoaderCircle, UserRound, BookOpen} from "lucide-react";
import {signInWithEmailAndPassword,signOut,type User} from "firebase/auth";
import {doc,getDocFromServer} from "firebase/firestore";
import {auth,firestore} from "./firebase/client.js";
import {ADMIN_USER} from "./firebase/config.js";
import {authEmailForLogin} from "./services/users.js";
import {solicitarRecuperacion} from "./services/recuperacionContrasena.js";
import {limpiarDatosPrivados} from "./services/cachePrivada.js";
import {registerServiceWorker} from "./pwa/registerServiceWorker.js";
import {colegioActual, ID_VALIDO, seleccionarColegio} from "./escuela/contexto.js";
import {mensaje} from "./escuela/datos";
import {Button} from "./components/ui/button";
import {Colegios} from "./escuela/Colegios";
import "./styles.css";
import "./theme.css";
import "./escuela/portal.css";
import "./escuela/academico.css";

registerServiceWorker();
const client=new QueryClient({defaultOptions:{queries:{retry:1,staleTime:30000}}});
const root=createRoot(document.getElementById("portal")!);
const slug=new URLSearchParams(location.search).get("colegio")||"";
const inicial=ID_VALIDO.test(slug)?slug:"";
let inicio=sessionStorage.getItem("errorV2")||"";
sessionStorage.removeItem("errorV2");

async function salir(){
  await signOut(auth);
  client.clear(); limpiarDatosPrivados(); seleccionarColegio(null); ADMIN_USER.uid="";
  history.replaceState(null,"",location.pathname);
  location.reload();
}

function Acceso({error}:{error:string}) {
  const [admin,setAdmin]=useState(false);
  const [id,setId]=useState(inicial);
  const [login,setLogin]=useState("");
  const [clave,setClave]=useState("");
  const [visible,setVisible]=useState(false);
  const [recuperar,setRecuperar]=useState(false);
  const [aviso,setAviso]=useState(error);
  const [ok,setOk]=useState(false);
  const [busy,setBusy]=useState(false);
  function cambiar(){setClave("");setVisible(false);setAviso("");setOk(false)}
  async function enviar(ev:FormEvent){
    ev.preventDefault(); if(busy)return;
    setBusy(true);setAviso("");setOk(false);
    try{
      const code=id.trim().toLowerCase();
      if(!admin&&!ID_VALIDO.test(code)) throw Error("Revisa el código de tu colegio.");
      seleccionarColegio(admin?null:{id:code});
      if(recuperar) {
        const aviso=await solicitarRecuperacion(login,undefined);
        setOk(true);setAviso(aviso);return;
      }
      const email=admin?login.trim():await authEmailForLogin(login.trim(),{password:clave});
      const cred=await signInWithEmailAndPassword(auth,email,clave);
      await entrar(cred.user,admin);
    } catch(e) {
      if(auth.currentUser)await signOut(auth).catch(()=>{});
      setAviso(mensaje(e));
    } finally {setBusy(false)}
  }
  return <div className="v2 access">
    <aside className="cover">
      <div className="wordmark"><BookOpen size={28}/> Sistema Escolar</div>
      <section><span className="eyebrow">Educación inicial y primaria</span>
      <h1>Tu colegio,<br/>en un solo lugar.</h1>
      <p>Consulta la agenda, registra la asistencia y sigue el progreso de cada estudiante.</p></section>
      <div className="scenery" aria-hidden="true"/>
    </aside>
    <main className="login-area">
      <div className="login-wrap">
        <div className="mobile-brand wordmark"><BookOpen/> Sistema Escolar</div>
        {recuperar && <Button variant="ghost" onClick={()=>{cambiar();setRecuperar(false)}}><ChevronLeft size={17}/>Volver al ingreso</Button>}
        <h2>{recuperar?"Recuperar acceso":admin?"Administrar colegios":"Iniciar sesión"}</h2>
        <p className="muted">{recuperar?"Solicita un enlace en tu correo registrado.":admin?"Ingresa con tu cuenta de administración de plataforma.":"Usa los datos que te entregó tu colegio."}</p>
        <form onSubmit={enviar}>
          <fieldset disabled={busy} className="stack">
          {!admin&&<label>Código del colegio<span className="control"><Building2/><input required autoCapitalize="none" spellCheck={false} autoComplete="organization" value={id} placeholder="Ej. valle-sur" maxLength={63} onChange={e=>setId(e.target.value.toLowerCase())}/></span></label>}
          <label>{admin?"Correo electrónico":"Usuario, carnet o correo"}<span className="control"><UserRound/><input required value={login} type={admin?"email":"text"} autoComplete="username" autoCapitalize="none" placeholder={admin?"nombre@correo.com":"Escribe tu usuario"} onChange={e=>setLogin(e.target.value)}/></span></label>
          {!recuperar&&<label>Contraseña<span className="control"><KeyRound/><input required type={visible?"text":"password"} autoComplete="current-password" value={clave} placeholder="Tu contraseña" onChange={e=>setClave(e.target.value)}/><button aria-label={visible?"Ocultar contraseña":"Mostrar contraseña"} type="button" onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span></label>}
          {!recuperar&&<button type="button" className="link forgot" onClick={()=>{cambiar();setRecuperar(true)}}>¿Olvidaste tu contraseña?</button>}
          {aviso&&<p className={ok?"notice":"problem"} role="status">{aviso}</p>}
          <Button className="w-full min-h-12" disabled={busy}>{busy?<LoaderCircle className="animate-spin"/>:<>{recuperar?"Enviar enlace":"Ingresar"}<ArrowRight size={18}/></>}</Button>
          </fieldset>
        </form>
        {!recuperar&&<button disabled={busy} className="switch" onClick={()=>{cambiar();setAdmin(!admin);setLogin("")}}>{admin?"Volver al acceso del colegio":"Administración de colegios"}</button>}
      </div>
    </main>
  </div>
}
function lista(){
  document.documentElement.dataset.theme="light";
  seleccionarColegio(null);limpiarDatosPrivados();
  history.replaceState(null,"",location.pathname+"#/colegios");
  root.render(<QueryClientProvider client={client}><Colegios salir={salir}/></QueryClientProvider>);
}
async function entrar(user:User,plataforma:boolean){
  const admin=(await getDocFromServer(doc(firestore,"plataforma",user.uid))).data()?.activo===true;
  ADMIN_USER.uid=admin?user.uid:"";
  if(plataforma&&!admin) throw Error("Esta cuenta no tiene acceso a la administración de colegios.");
  const id=colegioActual().id;
  if(admin && (plataforma||!id||location.hash==="#/colegios"))return lista();
  if(!id)throw Error("Escribe el código de tu colegio para ingresar.");
  if(!admin){
    const ref=await getDocFromServer(doc(firestore,"vinculaciones",user.uid));
    if(ref.data()?.colegioId!==id)throw Error("La cuenta no está vinculada al colegio indicado.");
  }
  const school=await getDocFromServer(doc(firestore,"colegios",id));
  if(!school.exists())throw Error("No se encontró el colegio.");
  seleccionarColegio({...school.data(),id});
  if(auth.currentUser?.uid!==user.uid)throw Error("Tu sesión ha cambiado.");
  await import("./main.js");
  root.unmount();
}
async function iniciar(){
  await auth.authStateReady();
  if(auth.currentUser){
    try { await entrar(auth.currentUser,false);return; }
    catch(e){inicio=mensaje(e);await signOut(auth).catch(()=>{});}
  }
  document.documentElement.dataset.theme="light";
  seleccionarColegio(null); limpiarDatosPrivados();
  root.render(<Acceso error={inicio}/>);
}
root.render(<div className="start"><LoaderCircle className="animate-spin"/> Abriendo el sistema…</div>);
iniciar().catch(e=>root.render(<Acceso error={mensaje(e)}/>));
