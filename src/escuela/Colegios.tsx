import { AdminLocal } from "./AdminLocal";
import {useState, type FormEvent, type CSSProperties} from "react";
import {useQuery, useQueryClient} from "@tanstack/react-query";
import {ArrowLeft,ArrowRight,BookOpen,Building2,CalendarDays,Check,Clock3,Copy,ImageUp,LogOut,MapPin,Palette,Pencil,Plus,Search,UsersRound} from "lucide-react";
import { Button } from "../components/ui/button";
import {gestionDelCalendario} from "../services/fechaEscolar.js";
import {paleta} from "./contexto.js";
import {abrir,colegios,guardar,gestiones,mensaje} from "./datos";
import {borrador,codigo,escudoPNG,horasBase,niveles,type Colegio} from "./modelo";

const anio=String(gestionDelCalendario());
const style=(c:Colegio)=>({"--tinta":c.color} as CSSProperties);
function Escudo({c}:{c:Colegio}) {
  return <div className="crest" style={style(c)}>{c.escudo?<img alt={"Escudo de "+c.nombre} src={c.escudo}/>:<Building2 size={28}/>}</div>
}
type FormProps={inicial?:Colegio;volver:()=>void;listo:(c:Colegio)=>void};
export function Editor({inicial,volver,listo}:FormProps) {
  const [c,setC]=useState(()=>borrador(inicial));
  const [bloque,setBloque]=useState<keyof typeof niveles>("horasPrimaria");
  const [cambio,setCambio]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [img,setImg]=useState(false);
  const actualizar=(values:Partial<Colegio>)=>setC(prev=>({...prev,...values}));
  async function enviar(ev:FormEvent) {
    ev.preventDefault();if(busy||img)return;
    setBusy(true);setError("");
    try {listo(await guardar(c,!inicial))} catch(e){setError(mensaje(e));setBusy(false)}
  }
  return <form className="editor" onSubmit={enviar} style={style(c)}>
    <fieldset disabled={busy} className="stack">
      <section className="panel">
        <h3><Building2/>Datos del colegio</h3>
        <div className="fields">
          <label className="span">Nombre de la unidad educativa<input required maxLength={180} placeholder="Nombre completo" value={c.nombre} onChange={e=>actualizar({nombre:e.target.value,...(cambio||inicial?{}:{id:codigo(e.target.value)})})}/></label>
          <label className="span">Código de acceso<input required disabled={!!inicial} maxLength={63} pattern="[a-z0-9][a-z0-9\-]{0,62}" value={c.id} onChange={e=>{setCambio(true);actualizar({id:e.target.value.toLowerCase()})}}/><small>Se usará para ingresar y no se puede cambiar después del alta.</small></label>
          <label>Distrito<input maxLength={100} value={c.distrito} onChange={e=>actualizar({distrito:e.target.value})}/></label>
          <label>Turno<input maxLength={60} value={c.turno} placeholder="Ej. Mañana" onChange={e=>actualizar({turno:e.target.value})}/></label>
          <label className="span">Nombre de dirección <small>Opcional</small><input maxLength={120} value={c.director} onChange={e=>actualizar({director:e.target.value})}/></label>
        </div>
        <label className="toggle-row"><span>Multigrado de Inicial y Preinicial<small>Si un docente tiene los dos cursos, trabajará con un grupo. Las matrículas y los informes se conservan por curso.</small></span>
          <input type="checkbox" role="switch" checked={c.multigrado} onChange={e=>actualizar({multigrado:e.target.checked})}/></label>
      </section>
      <section className="panel">
        <h3><Palette/>Identidad visual</h3>
        <div className="logo-row"><Escudo c={c}/><label className="upload"><ImageUp size={18}/>{img?"Procesando…":"Subir escudo"}<input disabled={img} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async e=>{
          const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
          if(file){setImg(true);setError("");try{actualizar({escudo:await escudoPNG(file)})}catch(err){setError(mensaje(err))}finally{setImg(false)}}
        }}/></label>{c.escudo&&<Button type="button" variant="ghost" onClick={()=>actualizar({escudo:""})}>Quitar</Button>}</div>
        <small>PNG, JPG o WebP de hasta 6 MB. El escudo conserva sus proporciones al imprimir.</small>
        <div className="swatches" role="group" aria-label="Paleta institucional">{paleta.map((color,i)=><button type="button" key={color} style={{backgroundColor:color}} aria-pressed={c.color===color} aria-label={["Turquesa","Azul","Violeta","Frambuesa","Terracota","Verde","Pizarra"][i]} onClick={()=>actualizar({color})}>{color===c.color&&<Check/>}</button>)}</div>
      </section>
      <section className="panel">
        <h3><Clock3/>Duración de los periodos</h3>
        <p className="muted">Modifica solo las horas de inicio y fin. Se conservan el orden y los recreos.</p>
        <div className="tabs">{(["horasPrimaria","horasInicial"] as const).map(b=><button type="button" key={b} aria-pressed={b===bloque} onClick={()=>setBloque(b)}>{b==="horasPrimaria"?"Primaria":"Inicial y Preinicial"}</button>)}</div>
        <div className="hours"><span>Periodo</span><span>Inicio</span><span>Fin</span></div>
        {c[bloque].map((hora,i)=>{
          const item=niveles[bloque][i],nombre=item.recreo?"Recreo":"Clase "+item.label;
          return <div className={"hours "+(item.recreo?"break":"")} key={bloque+i}><strong>{nombre}</strong>
            {(["inicio","fin"] as const).map(k=><input type="time" required aria-label={nombre+" "+k} key={k} value={hora[k]} onChange={e=>actualizar({[bloque]:c[bloque].map((v,j)=>j===i?{...v,[k]:e.target.value}:v)})}/>)}</div>
        })}
        <button className="link" type="button" onClick={()=>actualizar({[bloque]:horasBase(bloque)})}>Restaurar horas de este nivel</button>
      </section>
    </fieldset>
    <aside className="summary panel">
      <div className="sample"><Escudo c={c}/><strong>{c.nombre||"Nombre del colegio"}</strong><span>{[c.distrito,c.turno].filter(Boolean).join(" · ")||"Vista previa"}</span></div>
      <div className="summary-info"><p><BookOpen/>Primaria · Inicial · Preinicial</p><p><UsersRound/>{c.multigrado?"Multigrado habilitado":"Cursos separados"}</p></div>
      {error&&<p className="problem" role="alert">{error}</p>}
      <Button disabled={busy||img} className="w-full">{busy?"Guardando…":inicial?"Guardar cambios":"Guardar y elegir gestión"}<ArrowRight size={18}/></Button>
      <Button disabled={busy} type="button" className="w-full" variant="ghost" onClick={volver}>Cancelar</Button>
    </aside>
  </form>
}

function Gestion({c,volver}:{c:Colegio;volver:()=>void}) {
  const {data,error,isPending}=useQuery({queryKey:["gestiones",c.id],queryFn:()=>gestiones(c.id),staleTime:0});
  const [choice,setChoice]=useState("");
  const [aviso,setAviso]=useState("");
  const [busy,setBusy]=useState(false);
  const actual=choice||data?.activa||anio;
  const opciones=Array.from(new Set([anio,...(data?.anios||[])])).sort().reverse();
  return <section className="panel year" style={style(c)}>
    <Escudo c={c}/><h2>{c.nombre}</h2><p className="muted">Código de ingreso · {c.id}</p>
    <label>Gestión escolar<select value={actual} disabled={!data||busy} onChange={e=>setChoice(e.target.value)}>{opciones.map(g=><option key={g} value={g}>{g}{g===data?.activa?" · activa":g===anio?" · actual":" · solo lectura"}</option>)}</select></label>
    {data && (actual!==data.activa&&data.activa?<p className="notice">Esta selección cambia la gestión activa para todo el colegio. {actual!==anio&&"Un año anterior permite solo consultas."}</p>:<p className="muted">{data.activa?"Podrás cambiar de gestión desde Administración.":"Se creará la gestión con su propio registro de matrículas, asignaciones y horarios."}</p>)}
    {(aviso||error)&&<p className="problem" role="alert">{aviso||mensaje(error)}</p>}
    <Button disabled={!data||busy} onClick={async()=>{setBusy(true);try{await abrir(c,actual)}catch(e){setAviso(mensaje(e));setBusy(false)}}}>
      <CalendarDays size={18}/>{isPending?"Cargando…":busy?"Abriendo…":actual===data?.activa?"Entrar al colegio":"Activar gestión "+actual}
    </Button>
    <Button variant="ghost" disabled={busy} onClick={volver}>Volver a colegios</Button>
  </section>
}
export function Colegios({salir}:{salir:()=>void}) {
  const client=useQueryClient();
  const {data=[],error,isPending,refetch}=useQuery({queryKey:["colegios"],queryFn:colegios});
  const [buscar,setBuscar]=useState("");
  const [edit,setEdit]=useState<Colegio|null>();
  const [local,setLocal]=useState<Colegio>();
  const [bloqueado,bloquear]=useState(false);
  const [activo,setActivo]=useState<Colegio>();
  const [copiado,setCopiado]=useState("");
  const volver=()=>{if(bloqueado)return;setLocal(undefined);setActivo(undefined);setEdit(undefined);window.scrollTo(0,0)};
  const lista=data.filter(c=>[c.nombre,c.id,c.distrito].some(v=>v.toLowerCase().includes(buscar.trim().toLowerCase())||!!codigo(buscar)&&codigo(v).includes(codigo(buscar))));
  return <div className="v2 management">
    <header><div className="bound"><div className="wordmark"><BookOpen/>Sistema Escolar</div><Button variant="outline" disabled={bloqueado} onClick={salir}><LogOut size={16}/>Salir</Button></div></header>
    <main className="bound">
      {(local||activo||edit!==undefined)&&<button className="link back" disabled={bloqueado} onClick={volver}><ArrowLeft size={17}/>Mis colegios</button>}
      <div className="title-row"><div><span className="eyebrow">{activo?"Paso 2 de 2":edit===null?"Paso 1 de 2":"Administración"}</span>
        <h1>{local?"Nuevo administrador":activo?"Elegir gestión":edit===null?"Nuevo colegio":edit?"Editar colegio":"Mis colegios"}</h1></div>
        {!local&&!activo&&edit===undefined&&<Button onClick={()=>setEdit(null)}><Plus size={18}/>Nuevo colegio</Button>}
      </div>
      {local?<AdminLocal c={local} volver={volver} bloquear={bloquear}/>:activo?<Gestion c={activo} volver={volver}/>:edit!==undefined?<Editor inicial={edit||undefined} volver={volver} listo={c=>{client.invalidateQueries({queryKey:["colegios"]});volver();if(!edit)setActivo(c)}}/>:
      <>
        {data.length>0&&<label className="control search"><Search/><input aria-label="Buscar colegio" placeholder="Buscar por nombre, distrito o código" value={buscar} onChange={e=>setBuscar(e.target.value)}/></label>}
        {error?<div className="problem">{mensaje(error)} <button className="link" onClick={()=>refetch()}>Reintentar</button></div>:isPending?<p role="status">Consultando colegios…</p>:!lista.length?<section className="empty panel"><Building2 size={40}/><h2>{data.length?"Sin coincidencias":"Registra tu primer colegio"}</h2><p className="muted">{data.length?"Prueba con otro nombre o código.":"Elige el escudo, los colores y las horas de cada periodo. Después podrás activar la gestión escolar."}</p></section>:
        <div className="grid-schools">{lista.map(c=><article className="school-card panel" key={c.id} style={style(c)}>
          <div className="logo-row"><Escudo c={c}/><Button variant="ghost" aria-label={"Editar "+c.nombre} onClick={()=>setEdit(c)}><Pencil size={17}/>Editar</Button></div>
          <h3>{c.nombre}</h3><p className="muted"><MapPin size={15}/>{[c.distrito,c.turno].filter(Boolean).join(" · ")||"Distrito sin especificar"}</p>
          <span className="badge">{c.multigrado?"Inicial y Preinicial multigrado":"Cursos separados"}</span>
          <button className="code" title="Copiar enlace de acceso" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname+"?colegio="+c.id);setCopiado(c.id);setTimeout(()=>setCopiado(""),2000)}catch{window.prompt("Enlace de acceso",location.origin+location.pathname+"?colegio="+c.id)}}}>{copiado===c.id?"Enlace copiado":"Código · "+c.id}<Copy size={15}/></button>
          <Button onClick={()=>setActivo(c)}>Abrir colegio <ArrowRight size={17}/></Button>
          <Button variant="outline" onClick={()=>setLocal(c)}>Añadir administrador</Button>
        </article>)}</div>}
      </>}
    </main>
  </div>
}
