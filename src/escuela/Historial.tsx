import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarDays, CheckCircle2, CircleDashed, Download, FileText, History, LoaderCircle, LockKeyhole, UsersRound } from "lucide-react";
import { Button } from "../components/ui/button";
import type { Colegio } from "./modelo";

const consultas = { retry: false, gcTime: 0, staleTime: Infinity, networkMode: "always" as const };
const nota = (n:number|null) => n == null ? "—" : String(n);
const porcentaje = (n:number|null) => n == null ? "—" : n + " %";
type Resumen = Awaited<ReturnType<typeof import("./archivo.js").consultarArchivo>>;

function Cargando({texto}:{texto:string}) {
  return <p className="loading-schools" role="status"><LoaderCircle className="animate-spin" size={20}/>{texto}</p>;
}
function ErrorDeLectura({reintentar}:{reintentar:()=>void}) {
  return <p className="problem" role="alert">No se pudo leer el historial. Revisa tu conexión y tus permisos.{" "}
    <button className="link" onClick={reintentar}>Reintentar</button></p>;
}

export function Historial({colegio}:{colegio:Colegio}) {
  const [anio,elegir]=useState("");
  const lista=useQuery<string[]>({
    ...consultas, queryKey:["archivo",colegio.id],
    queryFn:async ({signal})=>(await import("./archivo.js")).listarArchivo(colegio.id,signal)
  });
  if(lista.isPending)return <Cargando texto="Buscando gestiones anteriores…"/>;
  if(lista.isError)return <ErrorDeLectura reintentar={()=>lista.refetch()}/>;
  if(!lista.data.length)return <div className="panel archive-empty">
    <History size={32}/><h2>Aún no hay gestiones anteriores</h2>
    <p>La primera gestión de {colegio.nombre} aparecerá aquí cuando termine el año.</p>
  </div>;
  return <section className="archive" aria-label="Gestiones cerradas">
    <div className="archive-tools">
      <label><CalendarDays size={18}/>Gestión
        <select value={anio} onChange={e=>elegir(e.target.value)} aria-label="Consultar gestión">
          <option value="">Elige un año</option>
          {lista.data.map(id=><option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <span><LockKeyhole size={15}/>Solo lectura</span>
    </div>
    {anio?<Consulta key={anio} colegio={colegio} anio={anio}/>:
      <p className="muted">Elige una gestión cerrada para ver el resumen y descargar boletines. La gestión actual seguirá activa.</p>}
  </section>;
}

function Consulta({colegio,anio}:{colegio:Colegio;anio:string}) {
  const resumen=useQuery<Resumen>({
    ...consultas, queryKey:["archivo",colegio.id,anio],
    queryFn:async ({signal})=>(await import("./archivo.js")).consultarArchivo(colegio.id,anio,signal)
  });
  const [ocupado,setOcupado]=useState(false);
  const [fallo,setFallo]=useState(false);
  const r=resumen.data;
  async function pdf(curso="",alumno="") {
    if(!r||ocupado)return;
    setOcupado(true);setFallo(false);
    try {
      const {descargarHistorialPDF}=await import("./pdfHistorial.js");
      await descargarHistorialPDF(colegio,r,curso,alumno);
    }catch{setFallo(true)}
    finally{setOcupado(false)}
  }
  if(resumen.isError)return <ErrorDeLectura reintentar={()=>resumen.refetch()}/>;
  if(!r)return <Cargando texto={"Preparando el resumen de "+anio+"…"}/>;
  if(!r.cursos.length)return <p role="status" className="panel">No hay matrículas ni docentes asignados en {anio}.</p>;
  const indicadores=[
    {titulo:"Matriculados",valor:r.matriculados,Icono:UsersRound},
    {titulo:"Docentes",valor:r.docentes,Icono:BookOpen},
    {titulo:"Aprobados",valor:r.aprobados,Icono:CheckCircle2},
    {titulo:"Reprobados",valor:r.reprobados,Icono:CircleDashed},
    {titulo:"Promedio anual",valor:nota(r.promedio),Icono:FileText},
    {titulo:"Asistencia",valor:porcentaje(r.asistencia.porcentaje),Icono:CalendarDays}
  ];
  return <div aria-busy={ocupado}>
    <div className="archive-heading">
      <h2>Resumen de {anio}</h2>
      <Button disabled={ocupado} onClick={()=>pdf()}><Download size={17}/>Resumen PDF</Button>
    </div>
    {ocupado&&<p role="status">Preparando PDF…</p>}
    {fallo&&<p role="alert" className="problem">No se pudo generar el PDF. Vuelve a intentarlo.</p>}
    <dl className="archive-metrics">{indicadores.map(({titulo,valor,Icono})=>
      <div key={titulo} className="panel"><dt><Icono size={16}/>{titulo}</dt><dd>{valor}</dd></div>)}
    </dl>
    <p className="archive-note">{r.pendientes} pendientes · {r.cualitativos} con evaluación cualitativa · {r.retirados} retirados</p>
    <p className="archive-note">El promedio y la promoción incluyen solo resultados completos de Primaria. La asistencia incluye atrasos y permisos. El guion indica que faltan datos o que el indicador no corresponde.</p>
    <section className="archive-courses">
      <h2>Cursos y boletines</h2>
      {r.cursos.map(c=><div className="panel archive-course" key={c.id}>
        <div className="archive-heading">
          <div><h3>{c.nombre}</h3><p>{c.matriculados} matriculados · Asistencia {porcentaje(c.asistencia.porcentaje)} · {c.cualitativa?"Evaluación cualitativa":"Promedio "+nota(c.promedio)}</p></div>
          {c.matriculados>0&&<button className="link" disabled={ocupado} onClick={()=>pdf(c.id)} aria-label={"Boletines PDF de "+c.nombre}><Download size={16}/>Boletines PDF</button>}
        </div>
        {c.matriculados>0&&<details>
          <summary>Boletines individuales</summary>
          <ul>{c.alumnos.map(a=><li key={a.id}>
            <span>{a.nombre}</span>
            <button className="link" disabled={ocupado} onClick={()=>pdf(c.id,a.id)} aria-label={"Boletín de "+a.nombre}><FileText size={15}/>PDF</button>
          </li>)}</ul>
        </details>}
      </div>)}
    </section>
    <p className="archive-note">Los boletines usan los nombres y el escudo registrados actualmente en el colegio.</p>
  </div>;
}
