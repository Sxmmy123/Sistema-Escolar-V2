import { Marca, IconosEscolares } from "./Marca";
import { AdminLocal } from "./AdminLocal";
import {useState, useRef, useEffect, useMemo, type FormEvent, type CSSProperties} from "react";
import {ArrowLeft,ArrowRight,Building2,CalendarDays,Check,ChevronLeft,ChevronRight,Clock3,Copy,ImageUp,LayoutGrid,List,LoaderCircle,LogOut,MapPin,Palette,Pencil,Plus,RefreshCw,RotateCcw,School,Search,ShieldCheck,UserRoundPlus,UsersRound,X} from "lucide-react";
import { Button } from "../components/ui/button";
import {gestionDelCalendario} from "../services/fechaEscolar.js";
import {variablesColor} from "./contexto.js";
import {colorHex} from "./color.js";
import {SelectorColor} from "./SelectorColor";
import {abrir,completarColegio,guardar,gestiones} from "./datos";
import {POR_PAGINA,useCatalogo} from "./useCatalogo";
import {mensaje} from "./mensajes";
import {borrador,codigo,escudoPNG,horasBase,niveles,filasNivel,cambiarRecreos,revisar,type Colegio} from "./modelo";
import {useQuery, useQueryClient} from "@tanstack/react-query";

const anio=String(gestionDelCalendario());
function style(c:Colegio) {
  const tonos=variablesColor(c.color);
  return {...tonos,"--tinta":tonos["--school-primary"],"--brand":tonos["--school-primary"]} as CSSProperties;
}
function Escudo({c}:{c:Colegio}) {
  return <div className="crest" style={style(c)}>{c.escudo?<img alt={"Escudo de "+c.nombre} src={c.escudo}/>:<School size={25}/>}</div>;
}
// Comparar por valor evita avisos al restaurar horas y no serializa el escudo al escribir.
export function borradorModificado(actual:Colegio,base:Colegio) {
  const campos=["id","nombre","turno","distrito","director","escudo","color","multigrado"] as const;
  if(campos.some(k=>actual[k]!==base[k]) || (actual.recreoDespues??0)!==(base.recreoDespues??0))return true;
  return (["horasPrimaria","horasInicial"] as const).some(k=>
    actual[k].length!==base[k].length ||
    actual[k].some(({inicio,fin},i)=>inicio!==base[k][i].inicio||fin!==base[k][i].fin)
  );
}

const secciones=[
  {id:"datos",texto:"Datos",Icono:Building2},
  {id:"identidad",texto:"Identidad",Icono:Palette},
  {id:"horarios",texto:"Horarios",Icono:Clock3}
] as const;
type Seccion=typeof secciones[number]["id"];
type Previa=Colegio & {colorIncompleto?:boolean};
type FormProps={inicial?:Colegio;vistaPrevia?:(colegio:Previa)=>void;volver:()=>void;listo:(c:Colegio)=>void;bloquear?:(valor:boolean)=>void};
export function Editor({inicial,volver,listo,bloquear,vistaPrevia}:FormProps) {
  const [c,setC]=useState(()=>borrador(inicial));
  // Un código a medio escribir no cambia los colores ni se envía a Firestore.
  const [parcial,setParcial]=useState<string>();
  useEffect(()=>{vistaPrevia?.(parcial===undefined?c:{...c,colorIncompleto:true})},[vistaPrevia,c,parcial]);
  const [seccion,ir]=useState<Seccion>("datos");
  const [bloque,setBloque]=useState<keyof typeof niveles>("horasPrimaria");
  const [manual,setManual]=useState(false);
  const [error,setError]=useState("");
  const [correccion,indicar]=useState<ReturnType<typeof revisar>>();
  function invalido(campo:string) {
    return correccion?.campo===campo&&(!correccion.nivel||correccion.nivel===bloque);
  }
  function ayuda(campo:string) {
    return invalido(campo)?{"aria-invalid":true,"aria-describedby":"correccion"}:{};
  }
  function aviso(...campos:string[]) {
    return campos.some(invalido)?<p id="correccion" className="field-error" role="alert">{correccion?.mensaje}</p>:null;
  }
  const [busy,setBusy]=useState(false);
  const [img,setImg]=useState(false);
  const form=useRef<HTMLFormElement>(null);
  const actualizar=(values:Partial<Colegio>)=>{
    setError("");indicar(undefined);
    setC(prev=>({...prev,...values}));
  };
  function elegirColor(color:string) {
    if(!colorHex(color)){setParcial(color);return}
    setParcial(undefined);
    actualizar({color:color.toLowerCase()===c.color.toLowerCase()?c.color:color.toLowerCase()});
  }
  function elegirRecreo(despues:number) {
    try {actualizar(cambiarRecreos(c,despues))}
    catch(e){setError(e instanceof Error?e.message:"Revisa las horas de Primaria.")}
  }
  function enfocar(campo:string) {
    requestAnimationFrame(()=>{
      const el=form.current?.elements.namedItem(campo);
      if(el instanceof HTMLElement){el.focus({preventScroll:true});el.scrollIntoView({block:"center"})}
    });
  }
  async function enviar(ev:FormEvent) {
    ev.preventDefault();
    if(busy||img)return;
    const fallo=revisar(parcial===undefined?c:{...c,color:parcial});
    if(fallo){
      if(fallo.nivel)setBloque(fallo.nivel);
      ir(fallo.nivel?"horarios":fallo.campo==="color"?"identidad":"datos");
      if(!inicial&&fallo.campo==="codigo")setManual(true);
      indicar(fallo);setError("");
      enfocar(fallo.campo);
      return;
    }
    setBusy(true);bloquear?.(true);setError("");indicar(undefined);
    try {listo(await guardar(c,!inicial))}
    catch(e){
      const texto=mensaje(e);
      if(!inicial&&texto.includes("código ya existe")){
        indicar({campo:"codigo",mensaje:texto});ir("datos");setManual(true);enfocar("codigo");
      } else setError(texto);
    } finally {setBusy(false);bloquear?.(false)}
  }
  const filas=filasNivel(bloque,c.recreoDespues);
  return <form ref={form} aria-busy={busy||img} className="editor" onSubmit={enviar} style={style(c)} noValidate>
    <fieldset className="panel edit-fields" disabled={busy}>
      <div className="sections" role="group" aria-label="Secciones del colegio">
        {secciones.map(({id,texto,Icono})=><button type="button" key={id}
          aria-pressed={seccion===id} aria-controls={"seccion-"+id} onClick={()=>ir(id)}>
          <Icono size={17}/>{texto}
        </button>)}
      </div>
      <section id="seccion-datos" hidden={seccion!=="datos"}>
        <div className="fields">
          <div className="span">
            <label>Nombre de la unidad educativa<input name="nombre" {...ayuda("nombre")} required maxLength={180} placeholder="Nombre completo" value={c.nombre}
              onChange={e=>actualizar({nombre:e.target.value,...(manual||inicial?{}:{id:codigo(e.target.value)})})}/></label>
            {aviso("nombre")}
            {manual?<label className="custom-id">Código interno
              <input name="codigo" {...ayuda("codigo")} required maxLength={63} spellCheck={false} autoCapitalize="none" value={c.id}
                onChange={e=>actualizar({id:e.target.value.toLowerCase()})}/>
              <small>El código queda fijo al guardar.</small>
            </label>:<div className="auto-id">
              <span>Código interno · {c.id||"Automático"}</span>
              {!inicial&&<button type="button" className="link" aria-label="Editar código interno"
                onClick={()=>{setManual(true);enfocar("codigo")}}><Pencil size={13}/>Editar</button>}
            </div>}
            {aviso("codigo")}
          </div>
          <label>Distrito<input maxLength={100} placeholder="Ej. Caranavi" value={c.distrito} onChange={e=>actualizar({distrito:e.target.value})}/></label>
          <label>Turno<input maxLength={60} value={c.turno} placeholder="Ej. Mañana" onChange={e=>actualizar({turno:e.target.value})}/></label>
          <label className="span">Nombre del director <small>(opcional)</small><input maxLength={120} value={c.director} onChange={e=>actualizar({director:e.target.value})}/></label>
        </div>
        <label className="toggle-row"><span>Multigrado de Inicial y Preinicial<small>Un docente podrá trabajar con ambos cursos. Las matrículas e informes seguirán separados.</small></span>
          <input type="checkbox" role="switch" checked={c.multigrado} onChange={e=>actualizar({multigrado:e.target.checked})}/></label>
      </section>
      <section id="seccion-identidad" hidden={seccion!=="identidad"}>
        <h3>Escudo del colegio</h3>
        <div className="logo-row"><Escudo c={c}/><label className="upload"><ImageUp size={18}/>{img?"Procesando…":c.escudo?"Cambiar escudo":"Subir escudo"}<input disabled={img} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async e=>{
          const file=e.currentTarget.files?.[0]; e.currentTarget.value="";
          if(file){setImg(true);setError("");try{actualizar({escudo:await escudoPNG(file)})}catch(err){setError(mensaje(err))}finally{setImg(false)}}
        }}/></label>{c.escudo&&<Button type="button" variant="ghost" disabled={img} onClick={()=>actualizar({escudo:""})}>Quitar</Button>}</div>
        <small>PNG, JPG o WebP de hasta 6 MB. El escudo conserva sus proporciones al imprimir.</small>
        <SelectorColor color={c.color} parcial={parcial} elegir={elegirColor}
          error={invalido("color")?correccion?.mensaje:undefined}/>
      </section>
      <section id="seccion-horarios" hidden={seccion!=="horarios"}>
        <div className="tabs" role="group" aria-label="Nivel del horario">
          {(["horasPrimaria","horasInicial"] as const).map(b=><button type="button" key={b} aria-pressed={b===bloque} onClick={()=>setBloque(b)}>
            {b==="horasPrimaria"?"Primaria":"Inicial y Preinicial"}
          </button>)}
        </div>
        {bloque==="horasPrimaria"&&<div className="recreos">
          <div role="group" aria-label="Recreos en Primaria">
            <button type="button" name="recreos" aria-pressed={Boolean(c.recreoDespues)}
              onClick={()=>{if(!c.recreoDespues)elegirRecreo(3)}}>1 recreo</button>
            <button type="button" aria-pressed={!c.recreoDespues}
              onClick={()=>{if(c.recreoDespues)elegirRecreo(0)}}>2 recreos</button>
          </div>
          {!!c.recreoDespues&&<label>Recreo después de
            <select aria-label="Recreo después de" value={c.recreoDespues} onChange={e=>elegirRecreo(Number(e.target.value))}>
              {[1,2,3,4,5].map(n=><option key={n} value={n}>Clase {n}</option>)}
            </select>
          </label>}
        </div>}
        <div className="hours"><span>Periodo</span><span>Inicio</span><span>Fin</span></div>
        {c[bloque].map((hora,i)=>{
          const item=filas[i];if(!item)return null;
          const nombre=item.recreo?"Recreo":"Clase "+item.label;
          return <div className={"hours "+(item.recreo?"break":"")} key={bloque+i}><strong>{nombre}</strong>
            {(["inicio","fin"] as const).map(k=><input type="time" name={k+"-"+i} {...ayuda(k+"-"+i)} required aria-label={nombre+(item.recreo?" fila "+(i+1):"")+" "+k} key={k}
              value={hora[k]} onChange={e=>actualizar({[bloque]:c[bloque].map((v,j)=>j===i?{...v,[k]:e.target.value}:v)})}/>)}
            {aviso("inicio-"+i,"fin-"+i)}
          </div>
        })}
        {aviso("restaurar","recreos")}
        <button className="link reset-times" name="restaurar" {...ayuda("restaurar")} type="button" onClick={()=>actualizar({[bloque]:horasBase(bloque,c.recreoDespues)})}><RotateCcw size={15}/>Restaurar horas de este nivel</button>
      </section>
    </fieldset>
    <aside className="summary panel">
      <div className="school-preview">
        <div className="preview-label">Vista previa<span className="preview-color">{c.color.toUpperCase()}</span></div>
        <div className="sample"><Escudo c={c}/><div><strong>{c.nombre||"Nombre del colegio"}</strong><span>{[c.distrito,c.turno].filter(Boolean).join(" · ")||"Distrito y turno"}</span></div></div>
        <p className="summary-info"><UsersRound size={16}/>{c.multigrado?"Inicial y Preinicial multigrado":"Cursos separados"}</p>
      </div>
      <div className="editor-actions">
        {error&&<p className="problem" role="alert">{error}</p>}
        <Button type="submit" disabled={busy||img} className="w-full">{busy?"Guardando…":inicial?"Guardar cambios":"Guardar y elegir gestión"}{busy?<LoaderCircle size={17} className="animate-spin"/>:<ArrowRight size={17}/>}</Button>
        <Button disabled={busy} type="button" className="w-full" variant="ghost" onClick={volver}>Cancelar</Button>
      </div>
    </aside>
  </form>
}

function Gestion({c,bloquear}:{c:Colegio;bloquear:(valor:boolean)=>void}) {
  const {data,error,isPending,isFetching,refetch}=useQuery({queryKey:["gestiones",c.id],queryFn:()=>gestiones(c.id),staleTime:0});
  const [choice,setChoice]=useState("");
  const [aviso,setAviso]=useState("");
  const [busy,setBusy]=useState(false);
  const opciones=Array.from(new Set([anio,...(data?.anios||[]),...(data?.activa?[data.activa]:[])])).sort().reverse();
  const actual=opciones.includes(choice)?choice:data?.activa||anio;
  return <section className="panel year year-choice" style={style(c)}>
    <div className="sample"><Escudo c={c}/><div><h2>{c.nombre}</h2><span>{[c.distrito,c.turno].filter(Boolean).join(" · ")}</span></div></div>
    <label>Gestión escolar<select value={actual} disabled={!data||busy||!!error||isFetching} onChange={e=>{setChoice(e.target.value);setAviso("")}}>{opciones.map(g=><option key={g} value={g}>{g}{g===data?.activa?" · activa":g===anio?" · actual":" · solo lectura"}</option>)}</select></label>
    {data && (actual!==data.activa&&data.activa?<p className="notice">Esta selección cambia la gestión activa para todo el colegio. {actual!==anio&&"Un año anterior permite solo consultas."}</p>:<p className="muted">{data.activa?"Podrás cambiar de gestión desde Administración.":"Se abrirá el registro de matrículas, asignaciones y horarios de este año."}</p>)}
    {(aviso||error)&&<p className="problem" role="alert">{error?mensaje(error):aviso}</p>}
    {error?<Button disabled={isFetching} onClick={()=>refetch()}>
      <RefreshCw className={isFetching?"animate-spin":""} size={17}/>{isFetching?"Consultando…":"Reintentar"}
    </Button>:<Button disabled={!data||busy||isFetching} onClick={async()=>{
      setAviso("");setBusy(true);bloquear(true);
      try {await abrir(c,actual)}
      catch(e){setAviso(mensaje(e));setBusy(false);bloquear(false)}
    }}>
      {isFetching||busy?<LoaderCircle size={18} className="animate-spin"/>:<CalendarDays size={18}/>}
      {isPending||isFetching?"Cargando…":busy?"Abriendo…":actual===data?.activa?"Entrar al colegio":"Activar gestión "+actual}
    </Button>}

  </section>
}
export function Colegios({salir}:{salir:()=>void}) {
  const client=useQueryClient();
  const paginador=useRef<HTMLElement>(null);
  const buscador=useRef<HTMLInputElement>(null);
  const avisoSalida=useRef<HTMLDialogElement>(null);
  const destino=useRef<"volver"|"salir">("volver");
  const [cuentaPendiente,cambiarPendiente]=useState(false);
  const [guardado,setGuardado]=useState("");
  const [previa,previsualizar]=useState<Previa>();
  const [edit,setEdit]=useState<Colegio|null>();
  const [local,setLocal]=useState<Colegio>();
  const [bloqueado,bloquear]=useState(false);
  const [activo,setActivo]=useState<Colegio>();
  const [copiado,setCopiado]=useState(false);
  const [filas,setFilas]=useState(()=>{
    try {return localStorage.getItem("escolar.vistaColegios")==="lista"} catch {return false}
  });
  function vista(comoLista:boolean) {
    setFilas(comoLista);
    try {localStorage.setItem("escolar.vistaColegios",comoLista?"lista":"tarjetas")} catch { /* solo en memoria */ }
  }
  const portada=!local&&!activo&&edit===undefined;
  const {buscar,setBuscar,termino,lista,total,pagina,inicio,ir,hayColegios,quedan,totalConocido,
    buscando,error,isPending,isFetching,reintentar}=useCatalogo(portada);
  // Al editar se carga el perfil completo, incluido el horario externo de un recreo.
  const detalle=useQuery({
    queryKey:["detalle-colegio",edit?.id],enabled:!!edit,
    queryFn:()=>completarColegio(edit!.id),gcTime:0,staleTime:Infinity
  });
  const seleccionado=local||activo||(edit!==undefined?previa||detalle.data||edit:undefined);
  const base=useMemo(()=>borrador(detalle.data),[detalle.data]);
  const pendiente=cuentaPendiente||!!(previa&&(previa.colorIncompleto||borradorModificado(previa,base)));
  useEffect(()=>{
    if(!pendiente)return;
    function advertir(e:BeforeUnloadEvent) {e.preventDefault();e.returnValue=true}
    window.addEventListener("beforeunload",advertir);
    return ()=>window.removeEventListener("beforeunload",advertir);
  },[pendiente]);
  useEffect(()=>{
    if(!guardado)return;
    const timer=window.setTimeout(()=>setGuardado(""),3600);
    return ()=>window.clearTimeout(timer);
  },[guardado]);
  function cambiarPagina(numero:number) {
    ir(numero);
    if(paginador.current&&paginador.current.getBoundingClientRect().top<=10) {
      paginador.current.parentElement?.scrollIntoView({block:"start"});
    }
  }
  function limpiarBusqueda() {setBuscar("");buscador.current?.focus()}
  async function copiar() {
    const url=location.origin+location.pathname;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(()=>setCopiado(false),2200);
    } catch {window.prompt("Enlace de acceso",url)}
  }
  function mostrar(accion:()=>void) {setGuardado("");accion();window.scrollTo(0,0)}
  function volver(){
    setLocal(undefined);setActivo(undefined);previsualizar(undefined);setEdit(undefined);
    cambiarPendiente(false);window.scrollTo(0,0);
  }
  function solicitarSalida(accion:"volver"|"salir"){
    if(bloqueado)return;
    if(pendiente){
      destino.current=accion;
      avisoSalida.current?.showModal();
    } else if(accion==="salir")salir();
    else volver();
  }
  function descartar(){
    avisoSalida.current?.close();
    volver();
    if(destino.current==="salir")salir();
  }
  function alGuardar(c:Colegio) {
    // El nombre es parte del cursor. Un alta o cambio de nombre puede mover
    // las páginas, así que se descarta el catálogo anterior al guardar.
    void client.resetQueries({queryKey:["colegios"],exact:true});
    volver();setBuscar("");
    if(!edit)setActivo(c);
    else setGuardado("Cambios guardados en "+c.nombre+".");
  }
  const nuevo=<Button onClick={()=>mostrar(()=>setEdit(null))}><Plus size={19}/>Nuevo colegio</Button>;
  return <div className="v2 management" style={seleccionado?style(seleccionado):undefined}>
    <header><div className="bound">
      {seleccionado?.nombre?<div className="wordmark chosen-school"><Escudo c={seleccionado}/><span>{seleccionado.nombre}</span></div>:<Marca/>}
      <div className="session">
        <span><ShieldCheck size={18}/>Administrador general</span>
        <Button variant="outline" disabled={bloqueado} onClick={()=>solicitarSalida("salir")}><LogOut size={17}/>Salir</Button>
      </div>
    </div></header>
    <main className="bound">
      {!portada&&<button className="link back" disabled={bloqueado} onClick={()=>solicitarSalida("volver")}><ArrowLeft size={17}/>Mis colegios</button>}
      <div className="title-row">
        <div>
          <h1>{local?"Nuevo administrador":activo?"Elegir gestión":edit===null?"Nuevo colegio":edit?"Editar colegio":"Mis colegios"}</h1>
        </div>
        {portada&&hayColegios&&nuevo}
        {(activo||edit===null)&&<ol className="stepper" aria-label="Configuración del colegio">
          <li aria-current={activo?undefined:"step"}><span>{activo?<Check size={15}/>:1}</span>Colegio</li>
          <li aria-current={activo?"step":undefined}><span>2</span>Gestión</li>
        </ol>}
      </div>
      {local?<AdminLocal c={local} volver={()=>solicitarSalida("volver")} bloquear={bloquear} cambiarPendiente={cambiarPendiente}/>:
      activo?<Gestion c={activo} bloquear={bloquear}/>:
      edit&&detalle.error?<div className="problem" role="alert">{mensaje(detalle.error)} <button className="link"
        disabled={detalle.isFetching} onClick={()=>detalle.refetch()}>Reintentar</button></div>:
      edit&&!detalle.data?<p className="loading-schools" role="status"><LoaderCircle className="animate-spin" size={20}/>Cargando colegio…</p>:
      edit!==undefined?<Editor vistaPrevia={previsualizar} bloquear={bloquear} inicial={detalle.data} volver={()=>solicitarSalida("volver")} listo={alGuardar}/>:
      <>
        {guardado&&<p className="notice saved-school" role="status"><Check size={17}/>{guardado}</p>}
        {hayColegios&&<div className="catalog-tools">
          <div className="control search">
            <Search/><input ref={buscador} type="search" aria-label="Buscar colegio" placeholder="Nombre, distrito o código"
              value={buscar} onChange={e=>setBuscar(e.target.value)}
              onKeyDown={e=>{if(e.key==="Escape"&&buscar){e.preventDefault();limpiarBusqueda()}}}/>
            {buscar&&<button type="button" className="clear-school" onClick={limpiarBusqueda}
              aria-label="Borrar búsqueda" title="Borrar búsqueda"><X/></button>}
          </div>
          <button className="code" onClick={copiar} aria-label={copiado?"Enlace copiado":"Copiar enlace de ingreso"} title="Copiar enlace de ingreso">
            {copiado?<Check size={17}/>:<Copy size={17}/>}<span aria-live="polite">{copiado?"Copiado":"Copiar enlace"}</span>
          </button>
          <div className="view-picker" role="group" aria-label="Vista de colegios">
            <button type="button" aria-label="Tarjetas" title="Tarjetas" aria-pressed={!filas} onClick={()=>vista(false)}><LayoutGrid size={17}/></button>
            <button type="button" aria-label="Lista" title="Lista" aria-pressed={filas} onClick={()=>vista(true)}><List size={19}/></button>
          </div>
        </div>}
        {hayColegios&&(pagina>0||quedan)&&<nav ref={paginador} className="catalog-pages" aria-label="Páginas de colegios">
          <span aria-live="polite">{lista.length
            ? <>{inicio+1}–{inicio+lista.length}{totalConocido?" de "+total:""} <span>colegios</span></>
            : "Cargando…"}</span>
          <div>
            <button type="button" data-pagina-anterior aria-label="Página anterior" title="Página anterior"
              disabled={!pagina} onClick={()=>cambiarPagina(pagina-1)}><ChevronLeft size={18}/></button>
            <span>Página {pagina+1}{totalConocido?" de "+Math.ceil(total/POR_PAGINA):""}</span>
            <button type="button" data-pagina-siguiente aria-label="Página siguiente" title="Página siguiente"
              disabled={!quedan||buscando||!!error} onClick={()=>cambiarPagina(pagina+1)}><ChevronRight size={18}/></button>
          </div>
        </nav>}
        {termino&&!buscando&&!error&&<div className="sr-only" role="status">{!totalConocido?"Hay más resultados":total===1?"Un colegio encontrado":total+" colegios encontrados"}</div>}
        {buscando&&lista.length>0&&<p className="loading-schools" role="status"><LoaderCircle className="animate-spin" size={18}/>Buscando más colegios…</p>}
        {error?<div className="problem" role="alert">{mensaje(error)} <button className="link" disabled={isFetching}
          onClick={reintentar}>{isFetching?"Consultando…":"Reintentar"}</button></div>
        :isPending||(buscando&&!lista.length)?<p className="loading-schools" role="status"><LoaderCircle className="animate-spin" size={20}/>{termino?"Buscando en todos los colegios…":"Consultando colegios…"}</p>
        :!hayColegios?<section className="empty panel">
          <IconosEscolares/>
          <h2>Registra tu primer colegio</h2>
          <p className="muted">Escribe el nombre del colegio y elige la gestión. Puedes personalizar el escudo y los horarios después.</p>
          {nuevo}
        </section>
        :!lista.length?<section className="empty panel"><Search size={28}/><h2>Sin coincidencias</h2>
          <button type="button" className="link" onClick={limpiarBusqueda}><X size={16}/>Limpiar búsqueda</button></section>
        :<div className={filas?"grid-schools rows":"grid-schools"}>{lista.map(c=><article className="school-card panel" key={c.id} style={style(c)}>
          <Escudo c={c}/>
          <div className="school-details">
            <h2>{c.nombre}</h2>
            <p><MapPin size={15}/>{[c.distrito,c.turno].filter(Boolean).join(" · ")||"Distrito sin especificar"}</p>
            <p><UsersRound size={15}/>{c.multigrado?"Inicial y Preinicial multigrado":"Cursos separados"}</p>
          </div>
          <div className="school-actions">
            <button className="small-action" aria-label={"Editar "+c.nombre} title="Editar colegio" onClick={()=>mostrar(()=>setEdit(c))}>
              <Pencil size={17}/><span>Editar</span>
            </button>
            <button className="small-action" aria-label={"Añadir administrador a "+c.nombre} title="Añadir administrador" onClick={()=>mostrar(()=>setLocal(c))}>
              <UserRoundPlus size={18}/><span>Administrador</span>
            </button>
            <button className="open-school" aria-label={"Abrir colegio "+c.nombre} onClick={()=>mostrar(()=>setActivo(c))}>
              Abrir<ChevronRight size={17}/>
            </button>
          </div>
        </article>)}</div>}
      </>}
    </main>
    <dialog ref={avisoSalida} aria-labelledby="titulo-salida" aria-describedby="detalle-salida" className="discard-school">
      <h2 id="titulo-salida">¿Descartar los cambios?</h2>
      <p id="detalle-salida" className="muted">Si sales ahora, perderás los datos que has escrito en este formulario.</p>
      <div>
        <Button type="button" onClick={()=>avisoSalida.current?.close()}>Seguir editando</Button>
        <Button type="button" variant="outline" onClick={descartar}>Descartar cambios</Button>
      </div>
    </dialog>
  </div>
}
