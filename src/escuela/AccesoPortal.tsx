import {useState, type FormEvent} from "react";
import {ArrowRight, BookOpen, ChevronLeft, Eye, EyeOff, KeyRound, LoaderCircle, UserRound} from "lucide-react";
import {Button} from "../components/ui/button";
import {solicitarRecuperacion} from "../services/recuperacionContrasena.js";
import {mensaje} from "./datos";

type Props = {error: string; ingresar: (usuario: string, clave: string) => Promise<void>};

export function AccesoPortal({error, ingresar}: Props) {
  const [login,setLogin]=useState("");
  const [clave,setClave]=useState("");
  const [visible,setVisible]=useState(false);
  const [recuperar,setRecuperar]=useState(false);
  const [aviso,setAviso]=useState(error);
  const [ok,setOk]=useState(false);
  const [busy,setBusy]=useState(false);
  function cambiar(){
    setRecuperar(!recuperar); setClave(""); setVisible(false); setAviso(""); setOk(false);
  }
  async function enviar(ev:FormEvent){
    ev.preventDefault(); if(busy)return;
    setBusy(true);setAviso("");setOk(false);
    try{
      if(recuperar) {
        setAviso(await solicitarRecuperacion(login, undefined));
        setOk(true);
      } else await ingresar(login,clave);
    } catch(e) {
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
        {recuperar && <Button disabled={busy} variant="ghost" onClick={cambiar}><ChevronLeft size={17}/>Volver al ingreso</Button>}
        <h2>{recuperar?"Recuperar acceso":"Iniciar sesión"}</h2>
        <p className="muted">{recuperar?"Te enviaremos un enlace al correo registrado.":"Puedes usar tu nombre de usuario, carnet o correo."}</p>
        <form method="post" onSubmit={enviar}>
          <fieldset disabled={busy} className="stack">
            <div>
              <label htmlFor="usuario">Usuario</label>
              <div className="control"><UserRound aria-hidden="true"/>
                <input id="usuario" name="usuario" required value={login} type="text" autoComplete="username" maxLength={254} autoCapitalize="none" spellCheck={false} placeholder="Escribe tu usuario" onChange={e=>setLogin(e.target.value)}/>
              </div>
            </div>
            {!recuperar&&<div>
              <label htmlFor="clave">Contraseña</label>
              <div className="control"><KeyRound aria-hidden="true"/>
                <input id="clave" name="clave" required type={visible?"text":"password"} autoComplete="current-password" value={clave} placeholder="Escribe tu contraseña" onChange={e=>setClave(e.target.value)}/>
                <button aria-label={visible?"Ocultar contraseña":"Mostrar contraseña"} type="button" onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>
              </div>
            </div>}
            {!recuperar&&<button type="button" className="link forgot" onClick={cambiar}>¿Olvidaste tu contraseña?</button>}
            {aviso&&<p className={ok?"notice":"problem"} role="status">{aviso}</p>}
            <Button type="submit" className="w-full min-h-12" disabled={busy}>{busy?<><LoaderCircle className="animate-spin"/>Un momento…</>:<>{recuperar?"Enviar enlace":"Ingresar"}<ArrowRight size={18}/></>}</Button>
          </fieldset>
        </form>
      </div>
    </main>
  </div>
}
