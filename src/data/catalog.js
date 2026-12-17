import { colegioActual } from "../escuela/contexto.js";

export const COURSES = [
  { id: "preinicial", nombre: "Preinicial", corto: "Preinicial", orden: -1, nivel: "inicial", modalidadEvaluacion: "cualitativa" },
  { id: "inicial", nombre: "Inicial", corto: "Inicial", orden: 0, nivel: "inicial", modalidadEvaluacion: "cualitativa" },
  { id: "primero_a", nombre: "Primero A", corto: "1ro", orden: 1 },
  { id: "segundo_a", nombre: "Segundo A", corto: "2do", orden: 2 },
  { id: "tercero_a", nombre: "Tercero A", corto: "3ro", orden: 3 },
  { id: "cuarto_a", nombre: "Cuarto A", corto: "4to", orden: 4 },
  { id: "quinto_a", nombre: "Quinto A", corto: "5to", orden: 5 },
  { id: "sexto_a", nombre: "Sexto A", corto: "6to", orden: 6 }
].map((course) => ({ nivel: "primaria", modalidadEvaluacion: "cuantitativa", ...course }));

export const INITIAL_COURSES = COURSES.filter((course) => course.nivel === "inicial");
export const PRIMARY_COURSES = COURSES.filter((course) => course.nivel === "primaria");
export const LEGACY_INITIAL_COURSE_ID = "preinicial_inicial";
const CURSOS_HORARIO_MULTIGRADO = [
  { ...INITIAL_COURSES[0], nombre: "Inicial y Preinicial", corto: "Inicial y Preinicial" },
  ...PRIMARY_COURSES
];

export function cursosConHorario() {
  return colegioActual().multigrado === true ? CURSOS_HORARIO_MULTIGRADO : COURSES;
}

export function scheduleCourseId(courseId) {
  return colegioActual().multigrado === true && courseId === "inicial" ? "preinicial" : courseId;
}

export function isQualitativeCourse(courseId) {
  return INITIAL_COURSES.some((course) => course.id === courseId);
}

export const SUBJECTS = [
  { id: "matematica", nombre: "Matematica", corto: "Mat", color: "#f8c7c7" },
  { id: "lenguaje", nombre: "Lenguaje", corto: "Leng", color: "#f6d3e6" },
  { id: "ciencias_naturales", nombre: "Ciencias Naturales", corto: "C. Nat", color: "#cfe8c1" },
  { id: "ciencias_sociales", nombre: "Ciencias Sociales", corto: "C. Soc", color: "#c9d8ef" },
  { id: "educacion_fisica", nombre: "Educacion Fisica", corto: "Ed. Fis", color: "#f8dfc2" },
  { id: "religion", nombre: "Religion", corto: "Rel", color: "#eee6bf" },
  { id: "musica", nombre: "Musica", corto: "Mus", color: "#bfe7e3" },
  { id: "artes_plasticas", nombre: "Artes Plasticas", corto: "Artes", color: "#d6cdea" },
  { id: "tecnica_tecnologica", nombre: "Tecnica Tecnologica", corto: "Tec", color: "#d7dbe0" }
];

export const DAYS = [
  { id: "lunes", label: "Lun" },
  { id: "martes", label: "Mar" },
  { id: "miercoles", label: "Mie" },
  { id: "jueves", label: "Jue" },
  { id: "viernes", label: "Vie" }
];

export const PRIMARY_PERIODS = [
  { id: "p1", label: "1", hora: "07:30 - 08:10" },
  { id: "p2", label: "2", hora: "08:10 - 08:50" },
  { id: "r1", label: "R", hora: "08:50 - 09:05", recreo: true },
  { id: "p3", label: "3", hora: "09:05 - 09:45" },
  { id: "p4", label: "4", hora: "09:45 - 10:25" },
  { id: "r2", label: "R", hora: "10:25 - 10:40", recreo: true },
  { id: "p5", label: "5", hora: "10:40 - 11:20" },
  { id: "p6", label: "6", hora: "11:20 - 12:00" }
];

export const INITIAL_PERIODS = [
  { id: "p1", label: "1", hora: "08:00 - 08:40" },
  { id: "p2", label: "2", hora: "08:40 - 09:20" },
  { id: "r1", label: "R", hora: "09:20 - 09:35", recreo: true },
  { id: "p3", label: "3", hora: "09:35 - 10:15" },
  { id: "p4", label: "4", hora: "10:15 - 10:55" },
  { id: "p5", label: "5", hora: "10:55 - 11:35" }
];

const minutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const reloj = (min) => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");

// Las asignaciones se guardan por p1…p6. Solo se mueve el descanso, nunca una clase.
// Cero o ausencia de la opción mantiene el horario original de dos recreos.
export function periodosPrimaria(despues = 0, origen = PRIMARY_PERIODS) {
  const unico = Number.isInteger(despues) && despues >= 1 && despues <= 5;
  if (!unico && origen === PRIMARY_PERIODS) return PRIMARY_PERIODS;
  const filas = unico ? PRIMARY_PERIODS.filter(p => !p.recreo) : PRIMARY_PERIODS;
  if (unico) filas.splice(despues, 0, PRIMARY_PERIODS.find(p => p.id === "r1"));

  // Conservar las duraciones personalizadas y los espacios entre periodos.
  const tiempos = new Map();
  let anterior = minutos(origen[0].hora);
  let cursor = anterior;
  for (const fila of origen) {
    const [inicio, fin] = fila.hora.split(" - ").map(minutos);
    tiempos.set(fila.id, { espera: inicio - anterior, duracion: fin - inicio });
    anterior = fin;
  }
  return filas.map(fila => {
    const [inicio, fin] = fila.hora.split(" - ").map(minutos);
    const { espera, duracion } = tiempos.get(fila.id) ?? { espera: 0, duracion: fin - inicio };
    const desde = cursor + espera;
    cursor = desde + duracion;
    if (cursor >= 24 * 60) throw Error("El horario pasaría de medianoche. Adelanta el inicio o reduce la duración de algún periodo.");
    return { ...fila, hora: reloj(desde) + " - " + reloj(cursor) };
  });
}

export function periodsForCourse(courseId) {
  const initial = isQualitativeCourse(courseId) || courseId === LEGACY_INITIAL_COURSE_ID;
  const { horasPrimaria, horasInicial, recreoDespues } = colegioActual();
  return initial ? aplicarHoras(INITIAL_PERIODS, horasInicial) : aplicarHoras(periodosPrimaria(recreoDespues), horasPrimaria);
}

// Si una edición está incompleta, conservamos el bloque original completo.
export function aplicarHoras(periodos, horas) {
  if (!Array.isArray(horas) || horas.length !== periodos.length) return periodos;
  const horaValida = (valor) => typeof valor === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
  for (const [index, item] of horas.entries()) {
    if (!horaValida(item?.inicio) || !horaValida(item?.fin) || item.inicio >= item.fin ||
        (index && item.inicio < horas[index - 1].fin)) return periodos;
  }
  return periodos.map((periodo, i) => ({ ...periodo, hora: `${horas[i].inicio} - ${horas[i].fin}` }));
}

export function findCourse(courseId) {
  return COURSES.find((course) => course.id === courseId) || {
    id: courseId, nombre: courseId === LEGACY_INITIAL_COURSE_ID ? "Pre Inicial - Inicial (anterior)" : "Curso desconocido",
    corto: "Por revisar", nivel: "pendiente", modalidadEvaluacion: "pendiente", requiereRevision: true
  };
}

export function findSubject(subjectId) {
  return SUBJECTS.find((subject) => subject.id === subjectId) || null;
}
