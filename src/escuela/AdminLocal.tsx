import { useRef, useState, type FormEvent } from "react";
import { UserRoundPlus, CheckCircle2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { createSystemUser } from "../services/users.js";
import { elegir } from "./datos";
import { mensaje } from "./mensajes";
import type {Colegio} from "./modelo";

type Props={
  c:Colegio;
  volver:()=>void;
  bloquear:(b:boolean)=>void;
  cambiarPendiente?:(b:boolean)=>void;
};
export function AdminLocal({c,volver,bloquear,cambiarPendiente}:Props) {
  const confirmar=useRef<HTMLInputElement>(null);
  const [discrepancia,setDiscrepancia]=useState(false);
  const [error,setError]=useState("");
  const [ok,setOk]=useState("");
  const [busy,setBusy]=useState(false);
  function editar(event:FormEvent<HTMLFormElement>) {
    setError("");setDiscrepancia(false);
    // Solo compartimos si el formulario tiene cambios. La clave permanece en su campo.
    cambiarPendiente?.(Array.from(event.currentTarget.elements).some(el=>el instanceof HTMLInputElement&&el.value.length>0));
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(busy)return;
    const form=event.currentTarget;
    const campos=new FormData(form);
    const leer=(k:string)=>String(campos.get(k)??"");
    setError("");
    if(leer("clave")!==leer("confirmar")){
      setDiscrepancia(true);confirmar.current?.focus();return;
    }
    setBusy(true);bloquear(true);
    try {
      elegir(c);
      const perfil=await createSystemUser({nombre:leer("nombre"),username:leer("usuario"),emailRecuperacion:leer("email"),password:leer("clave"),rol:"admin"});
      form.reset();cambiarPendiente?.(false);setOk(perfil.usuario);
    } catch(e){setError(mensaje(e))}finally{setBusy(false);bloquear(false)}
  }
  return <section className="panel year">
    <h3><UserRoundPlus/>{c.nombre}</h3>
    {ok?<><p className="notice" role="status"><CheckCircle2/> Acceso creado para <b>{ok}</b>. Al ingresar, se abrirá {c.nombre} y se pedirá cambiar la clave temporal.</p><Button onClick={volver}>Listo</Button></>:
    <form onSubmit={submit} onInput={editar} aria-busy={busy} autoComplete="off">
      <fieldset disabled={busy} className="stack">
        <p className="muted">Esta persona administrará solo este colegio. El usuario y el correo deben ser únicos en el sistema.</p>
        <label>Nombre completo<input required name="nombre" maxLength={120}/></label>
        <label>Usuario<input required name="usuario" maxLength={48} autoCapitalize="none" spellCheck={false}/></label>
        <label>Correo de recuperación<input type="email" required name="email" autoCapitalize="none" spellCheck={false}/></label>
        <label>Contraseña temporal<input minLength={12} maxLength={128} required type="password" name="clave" autoComplete="new-password" aria-describedby="ayuda-clave"/>
          <small id="ayuda-clave">Usa al menos 12 caracteres, incluye letras y evita usar el nombre de usuario. Entrégala en privado.</small></label>
        <label>Confirmar contraseña<input ref={confirmar} required type="password" name="confirmar" autoComplete="new-password"
          aria-invalid={discrepancia||undefined} aria-describedby={discrepancia?"confirmacion-invalida":undefined}/></label>
        {discrepancia&&<p id="confirmacion-invalida" className="problem" role="alert">Las contraseñas no coinciden.</p>}
        {error&&<p className="problem" role="alert">{error}</p>}
        <Button disabled={busy}>{busy?"Creando…":"Crear acceso de administración"}</Button>
        <Button variant="ghost" type="button" onClick={volver}>Cancelar</Button>
      </fieldset>
    </form>}
  </section>
}
