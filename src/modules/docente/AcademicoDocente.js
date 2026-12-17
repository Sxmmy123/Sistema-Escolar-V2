import {
  activityHasGrades, calculateStudentTerm, gradeNumber, normalizarEstadoAsistencia,
  prepararAsistencia, prepararNotasPorLote, studentActivityGrade
} from "../../services/calculoAcademico.js";
export * from "../../services/calculoAcademico.js";

export const attendanceStates = [
  { id: "presente", label: "Presente", short: "P", tone: "bg-positive-100 text-positive-800 border-positive-200" },
  { id: "atraso", label: "Atraso", short: "A", tone: "bg-yellow-100 text-yellow-800 border-yellow-200" },
  { id: "permiso", label: "Permiso", short: "L", tone: "bg-purple-100 text-purple-800 border-purple-200" },
  { id: "falta", label: "Falta", short: "F", tone: "bg-red-100 text-red-800 border-red-200" }
];

// La tabla y todas las páginas de impresión comparten un índice por trimestre.
export function prepararBoletinDocente(snapshotsByTerm = {}, termIds = Object.keys(snapshotsByTerm)) {
  const terms = new Map();
  for (const termId of termIds) {
    const snapshot = snapshotsByTerm[termId];
    if (!snapshot) continue;
    const gradesMap = prepararNotasPorLote(snapshot.gradesList || []);
    const attendance = prepararAsistencia(snapshot.attendanceRows || []);
    const subjects = new Map();
    for (const activity of snapshot.activities || []) {
      if (!subjects.has(activity.materiaId)) subjects.set(activity.materiaId, { graded: [], ser: [], auto: null });
      const subject = subjects.get(activity.materiaId);
      if (activity.tipo === "ser") subject.ser.push(activity);
      else if (activity.tipo === "auto") subject.auto ??= activity;
      else if (!activity.interno && activityHasGrades(activity, gradesMap)) subject.graded.push(activity);
    }
    terms.set(termId, { subjects, gradesMap, attendance });
  }

  return (student, subjectId, termId) => {
    const term = terms.get(termId);
    const subject = term?.subjects.get(subjectId);
    if (!subject) return "";
    const { gradesMap, attendance } = term;
    const serExtras = subject.ser
      .filter((item) => gradesMap[item.id]?.[student.id])
      .map((item) => studentActivityGrade(item, student.id, gradesMap));
    const autoGrade = subject.auto ? gradesMap[subject.auto.id]?.[student.id]?.nota : null;
    if (!subject.graded.length && !serExtras.length && autoGrade == null) return "";
    return calculateStudentTerm(student, subject.graded, gradesMap, attendance, serExtras, autoGrade).final;
  };
}

export function attendanceTone(stateId) {
  return attendanceStates.find((item) => item.id === normalizarEstadoAsistencia(stateId))?.tone || "bg-slate-100 text-slate-500 border-slate-200";
}

export function attendanceLabel(stateId) {
  return attendanceStates.find((item) => item.id === normalizarEstadoAsistencia(stateId))?.label || "Falta";
}

export function attendanceShort(stateId) {
  return attendanceStates.find((item) => item.id === normalizarEstadoAsistencia(stateId))?.short || "F";
}

export function gradeTone(value) {
  return gradeNumber(value) <= 50 ? "bg-red-100 text-red-700" : "bg-positive-100 text-positive-800";
}


