import {
  collection,
  doc,
  documentId,
  getCountFromServer,
  getDocFromServer,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch
} from "../firebase/scope.js";
import { auth, firestore } from "../firebase/client.js";
import { COURSES, cursosConHorario, SUBJECTS, periodsForCourse, scheduleCourseId } from "../data/catalog.js";
import { claveActividad } from "./identificadoresActividad.js";
import { coleccionGestion, documentoGestion, gestionActual } from "./rutasFirestore.js";
import { colegioId } from "../escuela/contexto.js";
import { buscarFichas, consultarMatriculas, primeraGestion, esAlumnoAntiguo } from "./consultasMatricula.js";
import { listarAlumnosMatriculados } from "./matriculas.js";
import { validarFechaGestion } from "./registroEscolar.js";
import { parseStudentsBulk } from "./parsearAlumnos.js";
import { normalizeStudentSex } from "./identidadAlumno.js";
import { guardarImportacionHistorica } from "./importacionHistorica.js";
import { normalizarEstadoAsistencia } from "./calculoAcademico.js";
export { parseStudentsBulk } from "./parsearAlumnos.js";

function cleanText(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function attendanceDocId(courseId, date, studentId) {
  return `${date}_${courseId}_${studentId}`.replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
}

function gradeDocId(activityId, studentId) {
  return `${activityId}_${studentId}`.replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
}

function normalizeGrade(value, maximo = 100) {
  const rawValue = Number(value);
  const max = Math.max(Number(maximo) || 100, 1);
  if (!Number.isFinite(rawValue) || !Number.isFinite(max)) return null;
  const raw = Math.max(0, Math.min(max, rawValue));
  const percent = Math.max(0, Math.min(100, Math.round((raw / max) * 100)));
  const nota = percent <= 0 ? 35 : Math.max(35, percent);
  return { valor: raw, porcentaje: percent, nota };
}

export async function importStudents(course, rawText, db = firestore, opciones = {}) {
  const gestionId = opciones.gestionId || gestionActual();
  if (!COURSES.some((item) => item.id === course?.id)) throw new Error("Selecciona un curso valido.");
  const students = Array.isArray(rawText) ? rawText.map((student) => ({
    nombre: cleanText(student.nombre).toUpperCase(), ci: cleanText(student.ci).replace(/\s+/g, "").toUpperCase(),
    correo: String(student.correo || "").trim().toLowerCase(),
    ...(student.sexo ? { sexo: normalizeStudentSex(student.sexo) } : {}), cursoId: course.id
  })) : parseStudentsBulk(rawText, course.id);
  if (!students.length) throw new Error("No hay alumnos para importar.");
  if (students.length > 200) throw new Error("Importa hasta 200 alumnos por carga.");
  const identities = new Set();
  for (const student of students) {
    if (!student.nombre || (student.ci && !/^[a-z0-9._-]+$/i.test(student.ci)) || (Array.isArray(rawText) && !student.ci)) throw new Error("Cada alumno necesita nombre completo y CI valido.");
    if (student.sexo && !["M", "F"].includes(student.sexo)) throw new Error("Selecciona un sexo valido para el alumno.");
    const key = student.ci.toLowerCase() || student.nombre;
    if (identities.has(key)) throw new Error(`CI repetido en la carga: ${student.ci}.`);
    identities.add(key);
  }
  // Fijar las tres rutas antes de la primera espera impide mezclar colegios al cambiar de sesión.
  const colegio = colegioId(), uid = auth.currentUser?.uid;
  const controlRef = doc(db, "configuracion", "sistema");
  const registro = collection(db, "alumnos");
  const anual = coleccionGestion(db, "matriculas", gestionId);
  const comprobar = () => {
    if (colegioId() !== colegio || uid !== auth.currentUser?.uid || gestionActual() !== gestionId) {
      throw new Error("Cambió la sesión, el colegio o la gestión. Vuelve a abrir Alumnos.");
    }
  };
  for (let intento = 0; ; intento++) {
    comprobar();
    // Leer la revisión antes de consultar identidades para detectar incluso una
    // inscripción que termine mientras llegan los resultados de búsqueda.
    const control = await getDocFromServer(controlRef);
    const sistema = control.data();
    if (sistema?.versionModelo !== 2 || sistema.gestionActivaId !== gestionId) {
      throw new Error("Abre el colegio en la gestión actual antes de matricular.");
    }
    comprobar();
    const revision = Number(sistema.revisionAlumnos || 0);
    const fichas = await buscarFichas(registro, students);
    comprobar();
    const consulta = await consultarMatriculas(anual, fichas, course.id, gestionId, sistema);
    let numero = consulta.numero;
    const escrituras = [];
    const resultado = students.map((student, index) => {
      const anterior = fichas[index];
      const ref = anterior ? doc(registro, anterior.id) : doc(registro);
      const id = ref.id;
      const matricula = consulta.matriculas.get(id);
      if (matricula && matricula.cursoId !== course.id) throw new Error(`${student.nombre} ya esta matriculado en otro curso de esta gestion.`);
      if (matricula && matricula.estado !== "activo") throw new Error(`${student.nombre} tiene una matricula retirada. Reactivala primero.`);
      const alumnoAntiguo = esAlumnoAntiguo(anterior, matricula, gestionId);
      if (!anterior) {
        escrituras.push({ ref, data: {
          nombre: student.nombre, ci: student.ci, ...(student.correo ? { correo: student.correo } : {}), ...(student.sexo ? { sexo: student.sexo } : {}),
          primeraGestionId: gestionId, activo: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        } });
      } else if (!primeraGestion(anterior)) {
        // Sin fecha comprobable, registrar la primera matrícula conocida sin inventar antigüedad.
        escrituras.push({ ref, data: { primeraGestionId: gestionId } });
      }
      const numeroAgregacion = matricula?.numeroAgregacion || ++numero;
      if (!matricula || !matricula.numeroAgregacion || matricula.alumnoAntiguo !== alumnoAntiguo) {
        escrituras.push({ ref: doc(anual, id), data: {
          alumnoId: id, cursoId: course.id, numeroAgregacion, estado: "activo", alumnoAntiguo,
          ...(!matricula ? { createdAt: serverTimestamp() } : {}), updatedAt: serverTimestamp()
        } });
      }
      return { ...anterior, ...student, id, numeroLista: numeroAgregacion, numeroAgregacion, activo: true, alumnoAntiguo };
    });
    comprobar();
    // Toda alta o retirada incrementa la revisión. Si cambió durante las consultas,
    // recalcular las coincidencias y los números antes de intentar escribir de nuevo.
    const guardado = await runTransaction(db, async transaction => {
      const actual = (await transaction.get(controlRef)).data();
      comprobar();
      if (actual?.gestionActivaId !== gestionId || actual.versionModelo !== 2) throw new Error("La gestión escolar cambió.");
      if (Number(actual.revisionAlumnos || 0) !== revision) return false;
      if (!escrituras.length) return true;
      for (const item of escrituras) transaction.set(item.ref, item.data, { merge: true });
      transaction.update(controlRef, {
        revisionAlumnos: revision + 1,
        numeracionMatriculas: { gestionId, revision: revision + 1, cursos: { ...consulta.cursos, [course.id]: numero } },
        updatedAt: serverTimestamp()
      });
      return true;
    });
    comprobar();
    if (guardado) return resultado;
    if (intento >= 3) throw Object.assign(new Error("Otra carga de alumnos terminó al mismo tiempo. Vuelve a intentarlo."), { code: "importacion/concurrente" });
  }
}

export async function listStudents(courseId, opciones) {
  return listarAlumnosMatriculados(courseId, opciones);
}

export async function getSchedule(courseId) {
  const localShape = {
    cursoId: courseId,
    periodos: periodsForCourse(courseId),
    clases: {}
  };
  const year = gestionActual();
  const sharedId = scheduleCourseId(courseId);
  let snap = await getDoc(documentoGestion(firestore, "horarios", sharedId, year));
  // Older records may exist only under Inicial; both courses use the same source only in multigrado.
  if (!snap.exists() && sharedId === "preinicial" && scheduleCourseId("inicial") === sharedId) {
    snap = await getDoc(documentoGestion(firestore, "horarios", "inicial", year));
  }
  if (!snap.exists()) return localShape;

  const data = snap.data() || {};
  return {
    ...localShape,
    clases: data.clases || {}
  };
}

export async function saveScheduleCell(courseId, periodId, dayId, subjectId) {
  const sharedId = scheduleCourseId(courseId);
  if (sharedId === "preinicial" && scheduleCourseId("inicial") === sharedId) {
    const year = gestionActual();
    const ref = documentoGestion(firestore, "horarios", sharedId, year);
    await runTransaction(firestore, async (transaction) => {
      const saved = await transaction.get(ref);
      const source = saved.exists() ? saved : await transaction.get(documentoGestion(firestore, "horarios", "inicial", year));
      const classes = source.data()?.clases || {};
      transaction.set(ref, {
        clases: { ...classes, [periodId]: { ...classes[periodId], [dayId]: subjectId || null } },
        updatedAt: serverTimestamp()
      }, { merge: true });
    });
    return;
  }
  await setDoc(documentoGestion(firestore, "horarios", courseId), {
    clases: {
      [periodId]: {
        [dayId]: subjectId || null
      }
    },
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export async function getAllSchedules() {
  const snap = await getDocs(coleccionGestion(firestore, "horarios"));
  const saved = new Map(snap.docs.map((item) => [item.id, item]));
  const schedules = {};
  snap.docs.forEach((item) => {
    const id = scheduleCourseId(item.id);
    const data = (saved.get(id) || item).data() || {};
    schedules[id] = {
      cursoId: id,
      periodos: periodsForCourse(id),
      clases: data.clases || {}
    };
  });
  return schedules;
}

export async function saveFullSchedule(courseId, schedule) {
  await setDoc(documentoGestion(firestore, "horarios", scheduleCourseId(courseId)), {
    clases: schedule?.clases || {},
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export async function importSchedulesPayload(payload) {
  const rawSchedules = payload?.horarios || payload?.schedules || payload;
  if (!rawSchedules || typeof rawSchedules !== "object") {
    throw new Error("El archivo no contiene horarios validos.");
  }

  const courseByName = new Map(COURSES.map((course) => [cleanText(course.nombre).toLowerCase(), course]));
  const courseById = new Map(COURSES.map((course) => [course.id, course]));
  const entries = Object.entries(rawSchedules)
    .map(([key, value]) => {
      const course = courseById.get(key) || courseById.get(value?.cursoId) || courseByName.get(cleanText(value?.cursoNombre || value?.curso || key).toLowerCase());
      if (!course || !value || typeof value !== "object") return null;
      return [course.id, {
        clases: value.clases || value.horario || {}
      }];
    })
    .filter(Boolean);

  if (!entries.length) {
    throw new Error("No se encontraron horarios compatibles para importar.");
  }

  const shared = new Map();
  const signature = (classes) => JSON.stringify(Object.entries(classes).sort(([a], [b]) => a.localeCompare(b))
    .map(([period, days]) => [period, Object.entries(days).sort(([a], [b]) => a.localeCompare(b))]));
  for (const [courseId, schedule] of entries) {
    const id = scheduleCourseId(courseId);
    if (shared.has(id) && signature(shared.get(id).clases) !== signature(schedule.clases)) {
      throw new Error("Inicial y Preinicial comparten un solo horario. El archivo contiene horarios distintos para ambos cursos; unificalos antes de importar.");
    }
    shared.set(id, schedule);
  }
  await Promise.all([...shared].map(([courseId, schedule]) => saveFullSchedule(courseId, schedule)));
  return shared.size;
}

// Importar un día o una actividad no requiere leer el resto del año.
// Agrupar por fecha o actividad mantiene también los registros con ID antiguo.
async function consultarCarga(clients, ref, campo, valores, filtros, vigente) {
  const claves = [...new Set(valores)];
  const encontrados = new Map();
  for (let i = 0; i < claves.length; i += 120) {
    if (!vigente()) throw new Error("La sesion, la gestion o la pantalla cambiaron.");
    const consultas = [];
    for (let j = i; j < Math.min(i + 120, claves.length); j += 30) {
      consultas.push(clients.read(query(ref, ...filtros, where(campo, "in", claves.slice(j, j + 30)))));
    }
    for (const pagina of await Promise.all(consultas)) {
      for (const registro of pagina.docs) encontrados.set(registro.id, registro);
    }
  }
  return [...encontrados.values()];
}

export async function importHistoricalAttendance({ course, rows, trimestreId, onProgress, isCurrent = () => true }, clients = { auth, firestore, read: getDocs, transact: runTransaction }) {
  if (!course?.id) throw new Error("Selecciona un curso valido.");
  if (!Array.isArray(rows) || !rows.length) throw new Error("No hay asistencias para guardar.");
  if (!["t1", "t2", "t3"].includes(trimestreId)) throw new Error("Selecciona un trimestre valido.");
  const year = gestionActual(), uid = clients.auth.currentUser?.uid;
  rows.forEach((row) => validarFechaGestion(row.fecha, year));
  if (!uid) throw new Error("Ingresa como administrador para importar.");
  const current = () => clients.auth.currentUser?.uid === uid && gestionActual() === year && isCurrent();
  const dias = rows.map(row => row.fecha);
  const registros = await consultarCarga(clients, coleccionGestion(clients.firestore, "asistencias", year),
    "fecha", dias, [where("cursoId", "==", course.id)], current);
  const existing = new Map(registros.map((item) => [`asistencias/${item.id}`, item.data()]));
  const requestedAttendance = new Set(rows.map((row) => JSON.stringify([row.fecha, row.student?.id])));
  const attendanceIds = new Map();
  for (const item of registros) {
    const data = item.data(), key = JSON.stringify([data.fecha, data.alumnoId]);
    if (!requestedAttendance.has(key)) continue;
    if (attendanceIds.has(key)) throw new Error("Hay asistencias duplicadas para un alumno y dia. Revisalas antes de importar.");
    attendanceIds.set(key, item.id);
  }
  const entries = new Map();
  rows.forEach((row) => {
    if (!row.student?.id || row.student.id.includes("/") || !["presente", "falta", "atraso", "licencia", "permiso"].includes(row.estado)) throw new Error("La asistencia contiene un alumno o estado invalido.");
    const id = attendanceIds.get(JSON.stringify([row.fecha, row.student.id])) || attendanceDocId(course.id, row.fecha, row.student.id);
    const data = {
        cursoId: course.id,
        alumnoId: row.student.id,
        fecha: row.fecha,
        trimestreId,
        estado: row.estado,
        origen: "carga_historica",
        registradoPorUid: uid,
        registradoPor: clients.auth.currentUser?.email || "admin",
        updatedAt: serverTimestamp()
    };
    const matches = (saved) => saved.cursoId === course.id && saved.alumnoId === row.student.id && saved.fecha === row.fecha && saved.trimestreId === trimestreId && normalizarEstadoAsistencia(saved.estado) === normalizarEstadoAsistencia(row.estado);
    if (entries.has(id) && !matches(entries.get(id).data)) throw new Error("La carga contiene asistencias distintas para el mismo alumno y dia.");
    entries.set(id, { id, collection: "asistencias", data, matches, label: `asistencia del ${row.fecha}` });
  });
  const result = await guardarImportacionHistorica({ groups: [...entries.values()].map((item) => [item]), existing, db: clients.firestore, reference: (item) => documentoGestion(clients.firestore, item.collection, item.id, year), current, transact: clients.transact, onProgress });
  return { total: entries.size, created: result.created, preserved: result.preserved };
}

export async function importHistoricalGrades({ course, materiaId, rows, activities, trimestreId, onProgress, isCurrent = () => true }, clients = { auth, firestore, read: getDocs, transact: runTransaction }) {
  if (!course?.id) throw new Error("Selecciona un curso valido.");
  if (!COURSES.some((item) => item.id === course.id && item.nivel === "primaria")) throw new Error("La carga de notas numericas solo corresponde a Primaria.");
  if (!materiaId) throw new Error("Selecciona una materia.");
  if (!["t1", "t2", "t3"].includes(trimestreId)) throw new Error("Selecciona un trimestre valido.");
  if (!Array.isArray(activities) || !activities.length) throw new Error("No hay actividades para guardar.");
  if (!Array.isArray(rows) || !rows.length) throw new Error("No hay notas para guardar.");
  const year = gestionActual(), uid = clients.auth.currentUser?.uid;
  activities.forEach((activity) => validarFechaGestion(activity.fecha, year, { opcional: true }));
  if (!uid) throw new Error("Ingresa como administrador para importar.");
  const current = () => clients.auth.currentUser?.uid === uid && gestionActual() === year && isCurrent();
  const subject = SUBJECTS.find((item) => item.id === materiaId);
  if (!subject) throw new Error("Selecciona una materia valida.");
  const actividadesRef = coleccionGestion(clients.firestore, "actividades", year);
  const notasRef = coleccionGestion(clients.firestore, "calificaciones", year);
  const existingSnapshot = await clients.read(query(actividadesRef, where("cursoId", "==", course.id),
    where("trimestreId", "==", trimestreId), where("materiaId", "==", materiaId)));
  const existing = new Map(existingSnapshot.docs.map((item) => [`actividades/${item.id}`, item.data()]));
  const existingIds = new Map();
  const requestedActivities = new Set(activities.map((activity) => claveActividad({ ...activity, cursoId: course.id, materiaId, trimestreId })));
  for (const item of existingSnapshot.docs) {
    const key = claveActividad(item.data());
    if (!requestedActivities.has(key)) continue;
    if (existingIds.has(key)) throw new Error("Hay actividades duplicadas en el sistema. Revisa sus registros antes de importar.");
    existingIds.set(key, item.id);
  }
  const activityMap = new Map(), activityKeys = new Set();
  for (const activity of activities) {
    if (!activity.key || activityMap.has(activity.key) || !String(activity.titulo || "").trim() || !Number.isFinite(Number(activity.maximo)) || Number(activity.maximo) <= 0 || Number(activity.maximo) > 100) throw new Error("La carga contiene una actividad duplicada, sin titulo o con puntaje invalido.");
    const key = claveActividad({ ...activity, cursoId: course.id, materiaId, trimestreId });
    if (activityKeys.has(key)) throw new Error("La carga repite la misma actividad. Revisa sus columnas antes de importar.");
    activityKeys.add(key);
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].map((value) => value.toString(16).padStart(2, "0")).join("");
    const id = existingIds.get(key) || `historica_${hash}`;
    existingIds.set(key, id);
    activityMap.set(activity.key, {
      id,
      cursoId: course.id,
      materiaId,
      trimestreId,
      fecha: activity.fecha || "",
      titulo: String(activity.titulo || "").trim(),
      tipo: activity.tipo || "tarea",
      maximo: Number(activity.maximo || 100),
      creadoPorUid: uid,
      creadoPor: clients.auth.currentUser?.email || "admin",
      origen: "carga_historica",
      estadoRevision: "cerrada",
      activo: true,
      updatedAt: serverTimestamp()
    });
  }
  const requestedIds = new Set([...activityMap.values()].map((activity) => activity.id));
  const requestedStudents = new Set(rows.map((row) => row.student?.id));
  const gradeIds = new Map();
  const notas = await consultarCarga(clients, notasRef, "actividadId", requestedIds, [], current);
  for (const item of notas) {
    existing.set(`calificaciones/${item.id}`, item.data());
    const data = item.data();
    if (!requestedIds.has(data.actividadId) || !requestedStudents.has(data.alumnoId)) continue;
    const key = JSON.stringify([data.actividadId, data.alumnoId]);
    if (gradeIds.has(key)) throw new Error("Hay notas duplicadas para un alumno y actividad. Revisalas antes de importar.");
    gradeIds.set(key, item.id);
  }
  const groups = new Map(), gradeKeys = new Set();
  rows.forEach((row) => {
    const activity = activityMap.get(row.activityKey);
    const normalized = normalizeGrade(row.valor, activity?.maximo);
    if (!activity || !row.student?.id || row.student.id.includes("/") || String(row.valor ?? "").trim() === "" || !normalized || Number(row.valor) < 0 || Number(row.valor) > activity.maximo) throw new Error("La carga contiene un alumno, actividad o nota invalida. No se guardo ningun dato.");
    const pair = JSON.stringify([activity.id, row.student.id]);
    if (gradeKeys.has(pair)) throw new Error("La carga repite una nota del mismo alumno y actividad.");
    gradeKeys.add(pair);
    activity.tieneCalificaciones = true;
    if (!groups.has(activity.id)) groups.set(activity.id, [{ id: activity.id, collection: "actividades", data: activity, label: `actividad ${activity.titulo}`, matches: (saved) => claveActividad(saved) === claveActividad(activity) && Number(saved.maximo) === activity.maximo && saved.activo !== false }]);
    const data = {
        actividadId: activity.id,
        cursoId: course.id,
        materiaId,
        trimestreId,
        alumnoId: row.student.id,
        valor: normalized.valor,
        porcentaje: normalized.porcentaje,
        nota: normalized.nota,
        maximo: activity.maximo,
        fecha: activity.fecha || "",
        tipo: activity.tipo,
        origen: "carga_historica",
        calificadoPorUid: uid,
        calificadoPor: clients.auth.currentUser?.email || "admin",
        updatedAt: serverTimestamp()
    };
    groups.get(activity.id).push({ id: gradeIds.get(pair) || gradeDocId(activity.id, row.student.id), collection: "calificaciones", data, label: `nota de ${activity.titulo}`, matches: (saved) => saved.actividadId === activity.id && saved.alumnoId === row.student.id && saved.cursoId === course.id && saved.materiaId === materiaId && saved.trimestreId === trimestreId && Number(saved.valor) === data.valor && Number(saved.nota) === data.nota && Number(saved.maximo) === data.maximo });
  });
  const result = await guardarImportacionHistorica({ groups: [...groups.values()], existing, db: clients.firestore, reference: (item) => documentoGestion(clients.firestore, item.collection, item.id, year), current, transact: clients.transact, onProgress });
  return { activities: groups.size, grades: rows.length, subject: subject.nombre, created: result.created, preserved: result.preserved };
}

export async function saveTeacherAssignments(teacherUid, assignments) {
  if (!teacherUid) throw new Error("Falta el docente para guardar asignaciones.");
  await setDoc(documentoGestion(firestore, "asignaciones", teacherUid), {
    cursos: assignments || {},
    updatedAt: serverTimestamp()
  }, { merge: true });
}
async function contarHorarios(db) {
  const ref = coleccionGestion(db, "horarios");
  const ids = cursosConHorario().map(curso => curso.id);
  const contar = async claves => (await getCountFromServer(query(ref, where(documentId(), "in", claves)))).data().count;
  if (ids.includes("inicial")) return contar(ids);
  // En multigrado puede existir un horario anterior en Inicial y otro compartido.
  const [primaria, inicial] = await Promise.all([
    contar(ids.filter(id => id !== "preinicial")), contar(["preinicial", "inicial"])
  ]);
  return primaria + Math.min(inicial, 1);
}

export async function getAdminCounts(db = firestore) {
  const [students, teachers, schedules] = await Promise.all([
    getCountFromServer(query(coleccionGestion(db, "matriculas"), where("estado", "==", "activo"))),
    getCountFromServer(query(collection(db, "usuarios"), where("rol", "==", "docente"), where("activo", "==", true))),
    contarHorarios(db)
  ]);
  return { students: students.data().count, teachers: teachers.data().count, schedules };
}
