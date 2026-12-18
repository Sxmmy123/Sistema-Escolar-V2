import { SUBJECTS } from "../data/catalog.js";
import { identidadImpresion } from "../ui/impresion.js";
import { cartaPDF } from "./pdfCarta.js";

const cifra = new Intl.NumberFormat("es-BO",{maximumFractionDigits:2});
const numero = n => Number.isFinite(n) ? cifra.format(n) : "—";
const porcentaje = n => Number.isFinite(n) ? numero(n)+" %" : "—";
const estado = {aprobado:"Aprobado",reprobado:"Reprobado",pendiente:"Pendiente",retirado:"Retirado",cualitativo:"Cualitativa"};
const nombresArea = {
  matematica:"Matemática", educacion_fisica:"Educación Física", religion:"Religión", musica:"Música",
  artes_plasticas:"Artes Plásticas", tecnica_tecnologica:"Técnica Tecnológica"
};
const gris = "#52627b";

function pagina(doc, colegio, marca, anio, titulo) {
  const hoja = doc.pagina();
  const { rect, texto, lineas, conEscudo } = hoja;
  const x = conEscudo ? 96 : 36;
  rect(36,24,540,4,marca.color);
  rect(486,37,90,40,marca.color);
  texto("GESTIÓN",486,51,90,8,true,marca.tinta,"centro");
  texto(anio,486,69,90,16,true,marca.tinta,"centro");
  const nombre = colegio.nombre.trim().replace(/\s+/g," ");
  let pt = 14;
  while (pt>8 && lineas(nombre,470-x,pt,true).length>3) pt--;
  const filas = lineas(nombre,470-x,pt,true);
  filas.forEach((fila,i)=>texto(fila,x,61+(i-(filas.length-1)/2)*(pt+2),470-x,pt,true));
  rect(36,89,540,1,marca.tonos.medio);
  texto(titulo,36,119,540,20,true,marca.tonos.texto);
  rect(36,748,540,1,marca.tonos.medio);
  texto("Historial académico   /   "+anio,36,765,370,9,false,gris);
  return hoja;
}

function fila(hoja,marca,y,anchos,datos,tipo="normal") {
  const resaltada = tipo==="total" || tipo==="titulo";
  if (tipo!=="normal") hoja.rect(36,y,540,22,resaltada ? marca.tonos.suave : marca.tonos.fila);
  let x = 36;
  datos.forEach((dato,i)=>{
    const w = anchos[i];
    hoja.texto(dato,x+5,y+14,w-10,tipo==="titulo"?9:10,resaltada,
      resaltada ? marca.tonos.texto : "#17283d",i===0?"izquierda":"centro");
    x += w;
  });
  return y+22;
}

function asistencia(hoja,marca,y,filas) {
  hoja.texto("Asistencia",36,y,540,13,true);
  const anchos = [116,72,66,71,59,78,78];
  y = fila(hoja,marca,y+9,anchos,["Período","Presentes","Atrasos","Permisos","Faltas","Registros","Asistencia"],"titulo");
  for (const [etiqueta,datos] of filas) {
    const a = datos ?? {};
    y = fila(hoja,marca,y,anchos,[etiqueta,numero(a.presente),numero(a.atraso),numero(a.permiso),
      numero(a.falta),numero(a.total),porcentaje(a.porcentaje)],etiqueta==="Año completo"?"total":"normal");
  }
  hoja.texto("La asistencia incluye los atrasos y permisos sobre el total de registros disponibles.",36,y+15,540,9,false,gris);
  return y+15;
}

function resumenAnual(nueva,marca,r) {
  const indicadores = [
    ["Matriculados",r.matriculados],["Activos",r.activos],["Retirados",r.retirados],["Docentes",r.docentes],["Promedio",r.promedio],
    ["Aprobados",r.aprobados],["Reprobados",r.reprobados],["Pendientes",r.pendientes],["Cualitativos",r.cualitativos],["Asistencia",r.asistencia?.porcentaje]
  ];
  for (let inicio=0; inicio<Math.max(1,r.cursos.length); inicio+=11) {
    const hoja = nueva("Resumen anual");
    const {texto,rect} = hoja;
    texto([r.distrito, r.turno].filter(Boolean).join("   /   "),36,138,540,10,false,gris);
    indicadores.forEach(([nombre,n],i)=>{
      const x = 36+(i%5)*109, y = 150 + Math.floor(i/5)*57;
      rect(x,y,104,51,marca.tonos.fila);
      texto(nombre,x+8,y+15,88,9,false,gris);
      texto(nombre==="Asistencia"?porcentaje(n):numero(n),x+8,y+38,88,16,true,marca.tonos.texto);
    });
    texto("Resultados por curso",36,287,540,13,true);
    const anchos = [140,60,60,48,48,48,68,68];
    let y = fila(hoja,marca,296,anchos,["Curso","Matrículas","Docentes","Aprob.","Reprob.","Pend.","Promedio","Asistencia"],"titulo");
    if (!r.cursos.length) {
      texto("Sin cursos registrados.",42,y+16,528,10,false,gris);
      y+=22;
    }
    r.cursos.slice(inicio,inicio+11).forEach((c,i)=>{
      const notas = c.cualitativa ? ["—","—","—","—"] : [c.aprobados,c.reprobados,c.pendientes,c.promedio].map(numero);
      y = fila(hoja,marca,y,anchos,[c.nombre,numero(c.matriculados),numero(c.docentes),...notas,porcentaje(c.asistencia?.porcentaje)],i%2?"alterno":"normal");
    });
    y = asistencia(hoja,marca,y+32,[["Año completo",r.asistencia]]);
    texto("El promedio anual de Primaria requiere tres trimestres completos. Inicial y Preinicial tienen evaluación cualitativa.",36,y+25,540,9,false,gris);
    texto("El guion indica que el dato no está disponible o no corresponde.",36,y+40,540,9,false,gris);
  }
}

function boletin(nueva,marca,curso,alumno) {
  const trimestres = ["t1","t2","t3"].map(id=>alumno.trimestres?.find(t=>t.id===id) ?? {});
  const titulo = curso.cualitativa ? "Informe cualitativo" : "Boletín anual";
  function iniciar(continuacion=false) {
    const hoja = nueva(continuacion ? titulo+" · continuación" : titulo);
    const {texto,rect} = hoja;
    texto(curso.nombre,36,140,350,11,true,gris);
    texto(estado[alumno.estado] || "",396,140,180,11,true,marca.tonos.texto,"derecha");
    rect(36,152,540,54,marca.tonos.fila);
    texto(alumno.nombre,46,174,405,13,true);
    texto(alumno.ci ? "CI "+alumno.ci : "",454,174,112,10,false,gris,"derecha");
    const docentes = curso.nombresDocentes?.filter(Boolean).join(", ");
    texto(docentes ? "Docentes · "+docentes : "Sin nombres de docentes registrados",46,194,520,9,false,gris);
    return hoja;
  }
  let hoja = iniciar();
  const asistencias = trimestres.map((t,i)=>["Trimestre "+(i+1),t.asistencia]);
  asistencias.push(["Año completo",alumno.asistencia]);
  if (!curso.cualitativa) {
    hoja.texto("Calificaciones por área",36,235,540,13,true);
    const anchos = [240,100,100,100];
    let y = fila(hoja,marca,244,anchos,["Área de aprendizaje","Trimestre 1","Trimestre 2","Trimestre 3"],"titulo");
    SUBJECTS.forEach((materia,i)=>{
      y = fila(hoja,marca,y,anchos,[nombresArea[materia.id] || materia.nombre,...trimestres.map(t=>numero(t.notas?.[materia.id]))],i%2?"alterno":"normal");
    });
    y = fila(hoja,marca,y,anchos,["Promedio trimestral",...trimestres.map(t=>numero(t.promedio))],"total");
    hoja.texto("Promedio anual",36,y+24,320,12,true);
    hoja.texto(numero(alumno.promedio),476,y+24,100,15,true,marca.tonos.texto,"centro");
    hoja.texto("El guion indica que faltan datos para calcular la nota o que no corresponde.",36,y+44,540,9,false,gris);
    asistencia(hoja,marca,y+76,asistencias);
    return;
  }

  // Inicial se informa por escrito. Continuar los textos largos en otra hoja
  // con la misma identidad, sin mezclar alumnos ni cortar evaluaciones.
  let y = asistencia(hoja,marca,235,asistencias) + 31;
  trimestres.forEach((t,i)=>{
    const parrafo = t.informe?.trim() || "Sin informe aprobado para este trimestre.";
    let lineas = hoja.lineas(parrafo,532,11);
    let sigue = false;
    while (lineas.length) {
      if (y+30>730) { hoja = iniciar(true); y=235; }
      hoja.texto("Trimestre "+(i+1)+(sigue?" · continuación":""),36,y,540,12,true,marca.tonos.texto);
      y+=22;
      const cantidad = Math.floor((730-y)/16)+1;
      for (const linea of lineas.slice(0,cantidad)) {
        hoja.texto(linea,36,y,540,11);
        y+=16;
      }
      lineas = lineas.slice(cantidad);
      sigue = true;
      y+=12;
    }
  });
}

export async function generarHistorialPDF(colegio,resumen,cursoId="",alumnoId="") {
  if (!colegio?.id || !colegio.nombre?.trim() || !/^20\d{2}$/.test(resumen?.anio) ||
      !Array.isArray(resumen?.cursos) || (resumen.colegioId && resumen.colegioId !== colegio.id)) {
    throw new Error("No se pudo identificar el colegio y el año del historial.");
  }
  const marca = identidadImpresion(colegio);
  const doc = await cartaPDF(colegio.escudo);
  const hojas = [];
  const nueva = titulo=>{
    const hoja = pagina(doc,colegio,marca,resumen.anio,titulo);
    hojas.push(hoja);
    return hoja;
  };
  if (!cursoId && !alumnoId) {
    resumenAnual(nueva,marca,{...resumen,distrito:colegio.distrito,turno:colegio.turno});
  } else {
    const curso = resumen.cursos.find(c=>c.id===cursoId);
    const alumnos = (curso?.alumnos||[]).filter(a=>!alumnoId || a.id===alumnoId);
    if (!alumnos.length) throw new Error("No hay alumnos para generar boletines en esta selección.");
    for (const alumno of alumnos) boletin(nueva,marca,curso,alumno);
  }
  hojas.forEach((h,i)=>h.texto("Página "+(i+1)+" de "+hojas.length,406,765,170,9,true,gris,"derecha"));
  return doc.terminar();
}

export async function descargarHistorialPDF(colegio,resumen,cursoId="",alumnoId="") {
  const pdf = await generarHistorialPDF(colegio,resumen,cursoId,alumnoId);
  const tipo = alumnoId ? "boletin" : cursoId ? "boletines" : "resumen";
  const nombre = [tipo,colegio.id,resumen.anio,cursoId].filter(Boolean).join("-").replace(/[^a-zA-Z0-9_-]/g,"-");
  const enlace = document.createElement("a");
  enlace.download = nombre + ".pdf";
  enlace.href = URL.createObjectURL(pdf);
  document.body.appendChild(enlace);
  try { enlace.click(); }
  finally { enlace.remove(); setTimeout(()=>URL.revokeObjectURL(enlace.href),30000); }
}
