import {useState, type FormEvent} from "react";
import {ArrowRight, ChevronLeft, Eye, EyeOff, LockKeyhole, LoaderCircle, UserRound} from "lucide-react";
import {Button} from "../components/ui/button";
import {solicitarRecuperacion} from "../services/recuperacionContrasena.js";
import {Marca} from "./Marca";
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
  return <main className="v2 access">
    <div className="access-art" aria-hidden="true"/>
    <div className="login-area">
      <section className="login-wrap" aria-label={recuperar?"Recuperar acceso":"Iniciar sesión"}>
        <div className="login-inner">
          <Marca principal/>
          {recuperar
            ? <><h2>Recuperar acceso</h2><p className="muted">Te enviaremos un enlace al correo registrado.</p></>
            : <p className="muted">Inicia sesión para continuar</p>}
          <form method="post" onSubmit={enviar}>
            <fieldset disabled={busy} className="stack">
              <div>
                <label htmlFor="usuario">Usuario</label>
                <div className="control">
                  <UserRound aria-hidden="true"/>
                  <input id="usuario" name="usuario" required value={login} type="text" autoComplete="username" maxLength={254}
                    autoCapitalize="none" spellCheck={false} placeholder="Usuario, carnet o correo" onChange={e=>setLogin(e.target.value)}/>
                </div>
              </div>
              {!recuperar&&<div>
                <label htmlFor="clave">Contraseña</label>
                <div className="control">
                  <LockKeyhole aria-hidden="true"/>
                  <input id="clave" name="clave" required type={visible?"text":"password"} autoComplete="current-password"
                    value={clave} placeholder="Escribe tu contraseña" onChange={e=>setClave(e.target.value)}/>
                  <button aria-label={visible?"Ocultar contraseña":"Mostrar contraseña"} aria-pressed={visible}
                    type="button" onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>
                </div>
              </div>}
              {!recuperar&&<button type="button" className="link forgot" onClick={cambiar}>¿Olvidaste tu contraseña?</button>}
              {aviso&&<p className={ok?"notice":"problem"} role="status">{aviso}</p>}
              <Button type="submit" className="w-full submit-login" disabled={busy}>
                {busy?<><LoaderCircle className="animate-spin"/>Un momento…</>:<>{recuperar?"Enviar enlace":"Ingresar"}<ArrowRight size={20}/></>}
              </Button>
              {recuperar&&<Button type="button" variant="ghost" onClick={cambiar}><ChevronLeft size={17}/>Volver al ingreso</Button>}
            </fieldset>
          </form>
        </div>
      </section>
    </div>
  </main>
}
