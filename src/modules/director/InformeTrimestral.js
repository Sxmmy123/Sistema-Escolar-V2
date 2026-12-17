import { activeCoursesWithCounts, attendancePercent, attendanceTotals, calculateCourseGrades } from "../../services/directorData.js";
import { gestionActual } from "../../services/rutasFirestore.js";
import { fechaEscolarIso } from "../../services/fechaEscolar.js";
import { identidadImpresion, formatoCarta } from "../../ui/impresion.js";
import { escapeDirectorHtml as escape } from "./DirectorUtils.js";

export function informeTrimestral({ students, activities, grades, attendance, trimesterId }) {
  if (!["t1", "t2", "t3"].includes(trimesterId)) throw new Error("Selecciona un trimestre válido.");
  const cursos = activeCoursesWithCounts(students).map(curso => {
    const asistencias = attendance.filter(registro => registro.cursoId === curso.id);
    const calculo = calculateCourseGrades({ students, activities, grades, attendanceRows: attendance, courseId: curso.id, trimestreId: trimesterId });
    const cualitativo = curso.nivel === "inicial";
    return {
      nombre: curso.nombre, alumnos: curso.total, cualitativo,
      asistencia: asistencias.length ? attendancePercent(asistencias) + "%" : "—",
      faltas: asistencias.length ? String(attendanceTotals(asistencias).falta) : "—",
      promedio: calculo.average || null, evaluados: calculo.approved + calculo.risk,
      riesgo: calculo.risk, pendientes: calculo.pending
    };
  }).filter(curso => curso.alumnos || curso.asistencia !== "—");
  return {
    gestion: gestionActual(), fecha: fechaEscolarIso().split("-").reverse().join("/"),
    trimestre: trimesterId.slice(1), cursos, alumnos: students.length,
    asistencia: attendance.length ? attendancePercent(attendance) + "%" : "—",
    riesgo: cursos.reduce((suma, curso) => suma + curso.riesgo, 0),
    evaluados: cursos.reduce((suma, curso) => suma + curso.evaluados, 0)
  };
}

export const notaTrimestral = "El rendimiento se calcula con las notas registradas de Primaria. El riesgo indica un promedio inferior a 51. Inicial y Preinicial tienen evaluación cualitativa. La asistencia incluye presentes, atrasos y licencias. El guion indica que faltan registros.";

export function impresionTrimestral(datos) {
  const marca = identidadImpresion();
  const { pagina } = formatoCarta();
  const titulo = "Resumen trimestral · " + datos.gestion + " · T" + datos.trimestre;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>${escape(titulo)} · ${marca.nombre}</title>
    <style>
      ${pagina}
      ${marca.css}
      * {box-sizing:border-box}
      body{font:10pt/1.4 Arial,sans-serif;color:#172033;margin:0 auto;max-width:181mm;}
      header{display:flex;align-items:center;justify-content:space-between;gap:5mm;border-bottom:2pt solid ${marca.color};padding:3mm 0}
      header img{width:22mm;height:22mm;object-fit:contain;flex:none}
      header div{flex:1;overflow-wrap:anywhere}
      h1{font-size:15pt;line-height:1.2;margin:0 0 1mm}
      h2{font-size:13pt;margin:7mm 0 2mm}
      table{width:100%;border-collapse:collapse;font-size:9pt;}
      th,td{padding:3mm 1mm;text-align:center;border-bottom:1px solid #bbc5d2}
      th:first-child,td:first-child{text-align:left}
      th{font-weight:600}
      tbody tr:nth-child(even){background:${marca.tonos.fila};print-color-adjust:exact;-webkit-print-color-adjust:exact}
      tr{break-inside:avoid}
      article{display:flex;gap:5mm;margin:4mm 0 6mm}
      article span{flex:1}
      article b{display:block;font-size:14pt;color:${marca.tonos.texto}}
      p{font-size:9pt;color:#445068}
      footer{margin:25mm auto 0;width:80mm;border-top:1px solid #111;text-align:center;break-inside:avoid;overflow-wrap:anywhere}
      @media screen{body{padding:8mm}}
    </style></head><body>
    <header>${marca.imagen}<div><h1>${marca.nombre}</h1>Distrito ${marca.distrito} · Turno ${marca.turno}</div><time>${escape(datos.fecha)}</time></header>
    <h2>${escape(titulo)}</h2>
    <article>
      <span>Estudiantes activos<b>${datos.alumnos}</b></span>
      <span>Asistencia<b>${datos.asistencia}</b></span>
      <span>Evaluados en Primaria<b>${datos.evaluados}</b></span>
      <span>En riesgo<b>${datos.riesgo}</b></span>
    </article>
    <table><thead class="title-strip">
      <tr><th>Curso</th><th>Alumnos</th><th>Asistencia</th><th>Faltas</th><th>Promedio</th><th>En riesgo</th><th>Pendientes</th></tr>
    </thead><tbody>
      ${datos.cursos.map(curso => `<tr>
        <td>${escape(curso.nombre)}</td><td>${curso.alumnos}</td><td>${curso.asistencia}</td><td>${curso.faltas}</td>
        ${curso.cualitativo ? '<td colspan="3">Evaluación cualitativa</td>' :
          `<td>${curso.promedio ?? "—"}</td><td>${curso.evaluados ? curso.riesgo : "—"}</td><td>${curso.evaluados ? curso.pendientes : "—"}</td>`}
      </tr>`).join("")}
    </tbody></table>
    <p>${notaTrimestral}</p>
    <footer>${marca.director || "Firma y sello"}<br>Dirección</footer>
    </body></html>`;
}
