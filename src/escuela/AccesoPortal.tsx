import {useRef, useState, type FormEvent, type KeyboardEvent} from "react";
import {ArrowLeft, ArrowRight, ArrowBigUp, CircleAlert, CircleCheck, Eye, EyeOff, LockKeyhole, LoaderCircle, Mail, UserRound} from "lucide-react";
import {Button} from "../components/ui/button";
import {solicitarRecuperacion} from "../services/recuperacionContrasena.js";
import {MarcoAcceso} from "./MarcoAcceso";
import {mensaje} from "./mensajes";

type Props = {error: string; ingresar: (usuario: string, clave: string) => Promise<void>};

export function AccesoPortal({error, ingresar}: Props) {
  const [login,setLogin]=useState("");
  const [clave,setClave]=useState("");
  const [visible,setVisible]=useState(false);
  const [mayus,setMayus]=useState(false);
  const [recuperar,setRecuperar]=useState(false);
  const [aviso,setAviso]=useState(error);
  const [ok,setOk]=useState(false);
  const [busy,setBusy]=useState(false);
  const usuario=useRef<HTMLInputElement>(null);
  const contrasena=useRef<HTMLInputElement>(null);
  function cambiar(){
    setRecuperar(!recuperar);
    setClave(""); setVisible(false); setMayus(false); setAviso(""); setOk(false);
    requestAnimationFrame(()=>usuario.current?.focus());
  }
  const detectarMayus=(e:KeyboardEvent<HTMLInputElement>)=>setMayus(e.getModifierState("CapsLock"));
  function siguiente(e:KeyboardEvent<HTMLInputElement>) {
    if(!recuperar && e.key==="Enter" && !e.nativeEvent.isComposing && login.trim() && !clave) {
      e.preventDefault();
      contrasena.current?.focus();
    }
  }
  async function enviar(ev:FormEvent){
    ev.preventDefault();
    if(busy)return;
    if(!login.trim()) {
      setAviso("Escribe tu usuario o correo.");
      setOk(false);usuario.current?.focus();return;
    }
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
  return <MarcoAcceso>
      <h1 id="titulo-acceso">{recuperar?"Recuperar acceso":"¡Hola de nuevo!"}</h1>
      <p className="muted">{recuperar
        ?"Escribe tu usuario o correo para recibir el enlace de recuperación."
        :"Inicia sesión con tu cuenta escolar."}</p>
      <form aria-label={recuperar?"Recuperar acceso":"Iniciar sesión"} method="post" onSubmit={enviar} aria-busy={busy}>
        <fieldset disabled={busy} className="stack">
          <div>
            <label htmlFor="usuario">Usuario</label>
            <div className="control">
              <UserRound aria-hidden="true"/>
              <input id="usuario" ref={usuario} name="usuario" required value={login} type="text" autoComplete="username"
                maxLength={254} autoCapitalize="none" spellCheck={false} enterKeyHint={recuperar?"send":"next"}
                onKeyDown={siguiente} placeholder="Usuario, carnet o correo" onChange={e=>{setLogin(e.target.value);setAviso("");setOk(false)}}/>
            </div>
          </div>
          {!recuperar&&<div>
            <label htmlFor="clave">Contraseña</label>
            <div className="control">
              <LockKeyhole aria-hidden="true"/>
              <input id="clave" ref={contrasena} name="clave" required type={visible?"text":"password"}
                autoComplete="current-password" enterKeyHint="go" value={clave} autoCapitalize="none" spellCheck={false}
                onKeyDown={detectarMayus} onKeyUp={detectarMayus} onBlur={()=>setMayus(false)}
                placeholder="Escribe tu contraseña" onChange={e=>{setClave(e.target.value);setAviso("")}}/>
              <button aria-label={visible?"Ocultar contraseña":"Mostrar contraseña"} aria-pressed={visible}
                type="button" onClick={event=>{setVisible(!visible);if(event.detail)contrasena.current?.focus()}}>
                {visible?<EyeOff/>:<Eye/>}
              </button>
            </div>
            {mayus&&<small className="caps" role="status"><ArrowBigUp size={16}/>Bloq Mayús activado</small>}
          </div>}
          {aviso&&<p className={ok?"notice":"problem"} role={ok?"status":"alert"}>
            {ok?<CircleCheck size={18}/>:<CircleAlert size={18}/>}<span>{aviso}</span>
          </p>}
          <Button type="submit" className="w-full submit-login" disabled={busy}>
            {busy?<><LoaderCircle size={18} className="animate-spin"/>{recuperar?"Enviando…":"Ingresando…"}</>
              :recuperar?<><Mail size={18}/>Enviar enlace</>:<>Ingresar<ArrowRight size={18}/></>}
          </Button>
          <button type="button" className="link forgot" onClick={cambiar}>
            {recuperar?<><ArrowLeft size={16}/>Volver al ingreso</>:"¿Olvidaste tu contraseña?"}
          </button>
        </fieldset>
      </form>
  </MarcoAcceso>
}
