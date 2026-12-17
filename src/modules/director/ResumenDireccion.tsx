import { preferenciasSesion } from "../../services/preferenciasUI.js";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Printer, RefreshCw } from "lucide-react";
import { Button } from "../../components/ui/button";
import { colegioActual, logoColegio } from "../../escuela/contexto.js";
import { direccion } from "../../services/directorData.js";
import { informeTrimestral, impresionTrimestral, notaTrimestral } from "./InformeTrimestral.js";

type Informe = ReturnType<typeof informeTrimestral>;

export function VistaPrevia({ informe }: { informe: Informe }) {
  const colegio = colegioActual();
  const cifras = [
    ["Estudiantes activos", informe.alumnos],
    ["Asistencia", informe.asistencia],
    ["Evaluados en Primaria", informe.evaluados],
    ["En riesgo", informe.riesgo]
  ];
  return <>
    <header className="flex flex-wrap items-center gap-3">
      <img data-escudo-colegio="" src={logoColegio()} alt="Escudo del colegio" className="h-14 w-14 object-contain" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-school-green">Gestión {informe.gestion} · Trimestre {informe.trimestre}</p>
        <h2 data-nombre-colegio="" className="break-words text-lg font-semibold text-slate-900">{colegio.nombre}</h2>
      </div>
      <p className="text-xs text-slate-500">{informe.fecha}</p>
    </header>
    <dl className="my-5 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-4">
      {cifras.map(([etiqueta, valor]) => <div key={etiqueta}>
        <dt className="text-xs font-medium text-slate-600">{etiqueta}</dt>
        <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{valor}</dd>
      </div>)}
    </dl>
    {informe.cursos.length ? <>
      <table className="hidden w-full text-right text-sm lg:table">
        <thead><tr className="text-xs font-semibold text-slate-600">
          {["Curso", "Alumnos", "Asistencia", "Faltas", "Promedio", "En riesgo", "Pendientes"].map(texto =>
            <th key={texto} className="px-1 py-2 first:text-left">{texto}</th>)}
        </tr></thead>
        <tbody className="tabular-nums">
          {informe.cursos.map(c => <tr key={c.nombre} className="border-t border-slate-200 [&>td]:px-1 [&>td]:py-3">
            <th className="px-1 text-left font-medium">{c.nombre}</th>
            <td>{c.alumnos}</td><td>{c.asistencia}</td><td>{c.faltas}</td>
            {c.cualitativo ? <td colSpan={3} className="text-xs text-slate-500">Evaluación cualitativa</td> : <>
              <td>{c.promedio ?? "—"}</td>
              <td className={c.riesgo ? "font-semibold text-rose-700" : ""}>{c.evaluados ? c.riesgo : "—"}</td>
              <td>{c.evaluados ? c.pendientes : "—"}</td>
            </>}
          </tr>)}
        </tbody>
      </table>
      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
        {informe.cursos.map(c => <article key={c.nombre} className="rounded-xl border border-slate-200 p-3">
          <h3 className="text-sm font-semibold">{c.nombre} · {c.alumnos} {c.alumnos === 1 ? "alumno" : "alumnos"}</h3>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {[["Asistencia", c.asistencia], ["Faltas", c.faltas], ...(
              c.cualitativo ? [] : [["Promedio", c.promedio ?? "—"], ["En riesgo", c.evaluados ? c.riesgo : "—"], ["Pendientes", c.evaluados ? c.pendientes : "—"]]
            )].map(([nombre, valor]) => <div key={nombre}>
              <dt className="text-slate-500">{nombre}</dt>
              <dd className="text-sm font-medium">{valor}</dd>
            </div>)}
          </dl>
          {c.cualitativo && <p className="mt-2 text-xs text-slate-500">Evaluación cualitativa</p>}
        </article>)}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">{notaTrimestral}</p>
    </> : <p className="text-sm">No hay cursos con estudiantes activos ni asistencia registrada.</p>}
  </>;
}

function ResumenDireccion() {
  const [periodo, cambiarPeriodo] = useState(() => preferenciasSesion.getItem("directorNotasTrimestre") || "");
  const [actualizacion, actualizar] = useState(0);
  const [informe, mostrar] = useState<Informe | null>(null);
  const [error, avisar] = useState("");
  useEffect(() => {
    let vigente = true;
    mostrar(null);
    avisar("");
    direccion.resumen(periodo, actualizacion > 0)
      .then(datos => { if (vigente) mostrar(informeTrimestral(datos)); })
      .catch(() => { if (vigente) avisar("No se pudo consultar el informe. Comprueba tu conexión y vuelve a intentarlo."); });
    return () => { vigente = false; };
  }, [periodo, actualizacion]);
  async function imprimir() {
    if (!informe) return;
    const ventana = window.open("", "_blank");
    if (!ventana) return avisar("Permite las ventanas emergentes para imprimir el resumen.");
    avisar("");
    ventana.opener = null;
    ventana.document.open();
    ventana.document.write(impresionTrimestral(informe));
    ventana.document.close();
    await Promise.allSettled(Array.from(ventana.document.images, img => img.decode()));
    if (ventana.closed) return;
    ventana.focus();
    ventana.print();
  }
  const cargando = !informe && !error;
  return <section aria-label="Resumen trimestral" className="rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 sm:p-4">
      <select className="mr-auto min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium" value={periodo || (informe ? "t" + informe.trimestre : "")} onChange={e => { mostrar(null); cambiarPeriodo(e.target.value); actualizar(0); }} aria-label="Trimestre del informe">
        <option value="" disabled>Trimestre</option>
        <option value="t1">1.er trimestre</option>
        <option value="t2">2.º trimestre</option>
        <option value="t3">3.er trimestre</option>
      </select>
      <Button variant="outline" aria-label="Actualizar" disabled={cargando} onClick={() => { mostrar(null); actualizar(n => n + 1); }}>
        <RefreshCw className={cargando ? "animate-spin" : ""} size={16} />
        <span className="hidden md:inline">Actualizar</span>
      </Button>
      <Button disabled={!informe?.cursos.length} onClick={imprimir} className="w-full sm:w-auto">
        <Printer size={16} />Imprimir o guardar PDF
      </Button>
    </div>
    <div className="p-4 sm:p-6">
      {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      {informe && <VistaPrevia informe={informe} />}
      {cargando && <p role="status" className="py-12 text-center text-sm text-slate-500">Preparando resumen trimestral…</p>}
    </div>
  </section>;
}

export function montarResumen(contenedor: HTMLElement) {
  const raiz = createRoot(contenedor);
  raiz.render(<ResumenDireccion />);
  return () => raiz.unmount();
}
