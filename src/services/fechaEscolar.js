const zonaEscolar = "America/La_Paz";
const schoolDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: zonaEscolar,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

// Firestore exige HH:mm:ss en dígitos latinos y medianoche como 00:00:00.
const relojEscolar = new Intl.DateTimeFormat("es-BO", {
  timeZone: zonaEscolar,
  numberingSystem: "latn",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit"
});

export function horaEscolar(date = new Date()) {
  const parts = Object.fromEntries(relojEscolar.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.hour}:${parts.minute}:${parts.second}`;
}

export function fechaEscolarIso(date = new Date(), offset = 0) {
  const parts = Object.fromEntries(schoolDateFormat.formatToParts(date).map((part) => [part.type, part.value]));
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  if (!offset) return day;
  const shifted = new Date(`${day}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return shifted.toISOString().slice(0, 10);
}

export function gestionDelCalendario(date = new Date()) {
  return fechaEscolarIso(date).slice(0, 4);
}
