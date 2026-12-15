import { useState, type FormEvent } from "react";
import { UserRoundPlus, CheckCircle2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { createSystemUser } from "../services/users.js";
import { elegir, mensaje } from "./datos";
import type {Colegio} from "./modelo";

export function AdminLocal({c,volver,bloquear}:{c:Colegio;volver:()=>void;bloquear:(b:boolean)=>void}) {
  const [error,setError]=useState("");
  const [ok,setOk]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(busy)return;
    const form=event.currentTarget;
    const campos=new FormData(form);
    const leer=(k:string)=>String(campos.get(k)??"");
    setError("");
    if(leer("clave")!==leer("confirmar")){setError("Las contraseñas no coinciden.");return;}
    setBusy(true);bloquear(true);
    try {
      elegir(c);
      const perfil=await createSystemUser({nombre:leer("nombre"),username:leer("usuario"),emailRecuperacion:leer("email"),password:leer("clave"),rol:"admin"});
      form.reset();setOk(perfil.usuario);
    } catch(e){setError(mensaje(e))}finally{setBusy(false);bloquear(false)}
  }
  return <section className="panel year">
    <h3><UserRoundPlus/>{c.nombre}</h3>
    {ok?<><p className="notice"><CheckCircle2/> Acceso creado para {ok}. El código del colegio es <b>{c.id}</b>. Se pedirá cambiar la clave temporal al ingresar.</p><Button onClick={volver}>Listo</Button></>:
    <form onSubmit={submit} autoComplete="off">
      <fieldset disabled={busy} className="stack">
        <p className="muted">Esta persona administrará solo este colegio. Utiliza un correo que no esté vinculado a otra cuenta.</p>
        <label>Nombre completo<input required name="nombre" maxLength={120}/></label>
        <label>Usuario<input required name="usuario" maxLength={48} autoCapitalize="none"/></label>
        <label>Correo de recuperación<input type="email" required name="email"/></label>
        <label>Contraseña temporal<input minLength={12} maxLength={128} required type="password" name="clave" autoComplete="new-password"/><small>Mínimo 12 caracteres. Entrégala en privado.</small></label>
        <label>Confirmar contraseña<input required type="password" name="confirmar" autoComplete="new-password"/></label>
        {error&&<p className="problem" role="alert">{error}</p>}
        <Button disabled={busy}>{busy?"Creando…":"Crear acceso de administración"}</Button>
        <Button variant="ghost" type="button" onClick={volver}>Cancelar</Button>
      </fieldset>
    </form>}
  </section>
}
