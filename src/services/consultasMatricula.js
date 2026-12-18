import { documentId, getDocsFromServer, or, query, where } from "../firebase/scope.js";
import { gestionDelCalendario } from "./fechaEscolar.js";

// Una ficha de V2 se crea junto a la primera matrícula. Las fichas anteriores
// al campo primeraGestionId conservan la fecha del servidor, en hora de Bolivia.
export function primeraGestion(ficha) {
  if (/^20\d{2}$/.test(String(ficha?.primeraGestionId))) return String(ficha.primeraGestionId);
  const fecha = ficha?.createdAt?.toDate?.() ?? ficha?.createdAt;
  if (!(fecha instanceof Date) || !Number.isFinite(fecha.getTime())) return "";
  const anio = gestionDelCalendario(fecha);
  return /^20\d{2}$/.test(anio) ? anio : "";
}

export function esAlumnoAntiguo(ficha, matricula, gestionId) {
  if (typeof matricula?.alumnoAntiguo === "boolean") return matricula.alumnoAntiguo;
  const primera = primeraGestion(ficha);
  return Boolean(primera && primera < gestionId);
}

// Se limitan las solicitudes simultáneas y se agrupan valores sin exceder
// las 30 alternativas por consulta. Un mismo alumno puede coincidir por CI y nombre.
async function leerLotes(valores, tamano, consulta, leer) {
  const resultado = new Map();
  for (let base = 0; base < valores.length; base += 4 * tamano) {
    const grupo = valores.slice(base, base + 4 * tamano);
    const tareas = [];
    for (let inicio = 0; inicio < grupo.length; inicio += tamano) {
      tareas.push(leer(consulta(grupo.slice(inicio, inicio + tamano))));
    }
    for (const pagina of await Promise.all(tareas)) {
      for (const item of pagina.docs) resultado.set(item.id, item.data());
    }
  }
  return resultado;
}

function indexar(mapa, clave, alumno) {
  if (!clave) return;
  if (!mapa.has(clave)) mapa.set(clave, []);
  mapa.get(clave).push(alumno);
}

export async function buscarFichas(ref, estudiantes, leer = getDocsFromServer) {
  const fichas = await leerLotes(estudiantes, 15, lote => {
    const carnets = [...new Set(lote.map(a => a.ci).filter(Boolean))];
    const nombres = [...new Set(lote.map(a => a.nombre))];
    const porNombre = where("nombre", "in", nombres);
    return query(ref, carnets.length ? or(where("ci", "in", carnets), porNombre) : porNombre);
  }, leer);
  const porCi = new Map(), porNombre = new Map();
  for (const [id, datos] of fichas) {
    const ficha = { ...datos, id };
    indexar(porCi, ficha.ci, ficha);
    indexar(porNombre, ficha.nombre, ficha);
  }
  const vistos = new Set();
  return estudiantes.map(({ nombre, ci }) => {
    const posibles = (ci ? porCi.get(ci) : porNombre.get(nombre)) || [];
    if (posibles.length > 1) throw new Error(`Hay registros ambiguos para ${nombre}. Revisa el carnet.`);
    const ficha = posibles[0];
    if (!ficha && ci && porNombre.has(nombre)) throw new Error(`${nombre} ya existe con otro carnet. Revisa su identidad antes de importar.`);
    if (ficha && ficha.nombre !== nombre) throw new Error(`El carnet ${ci} pertenece a ${ficha.nombre}. No se guardo la carga.`);
    if (ficha?.activo === false) throw new Error(`${nombre} esta retirado. Reactivalo expresamente antes de matricularlo.`);
    if (ficha && vistos.has(ficha.id)) throw new Error(`Alumno repetido en la carga: ${nombre}.`);
    if (ficha) vistos.add(ficha.id);
    return ficha;
  });
}

// La numeración se actualiza en la misma transacción que la matrícula.
// Si cambia la gestión o una versión anterior de la aplicación modifica
// la revisión, se reconstruye únicamente el curso solicitado, incluidos retirados.
export async function consultarMatriculas(ref, fichas, cursoId, gestionId, sistema, leer = getDocsFromServer) {
  const secuencia = sistema.numeracionMatriculas;
  const vigente = secuencia?.gestionId === gestionId && secuencia.revision === Number(sistema.revisionAlumnos || 0);
  const cursos = vigente ? { ...secuencia.cursos } : {};
  const matriculas = new Map();
  let numero = cursos[cursoId];
  if (!Number.isSafeInteger(numero) || numero < 0) {
    numero = 0;
    const curso = await leer(query(ref, where("cursoId", "==", cursoId)));
    for (const item of curso.docs) {
      const data = item.data();
      matriculas.set(item.id, data);
      numero = Math.max(numero, Number(data.numeroAgregacion) || 0);
    }
  }
  // Incluye las coincidencias de otro curso para impedir la doble matrícula.
  const ids = fichas.filter(ficha => ficha && !matriculas.has(ficha.id)).map(ficha => ficha.id);
  const adicionales = await leerLotes(ids, 30, lote => query(ref, where(documentId(), "in", lote)), leer);
  for (const [id, data] of adicionales) {
    matriculas.set(id, data);
    if (data.cursoId === cursoId) numero = Math.max(numero, Number(data.numeroAgregacion) || 0);
  }
  return { matriculas, cursos, numero };
}
