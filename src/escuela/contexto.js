const KEY = "colegio.v2";
export const ID_VALIDO = /^[a-z0-9][a-z0-9_-]{0,62}$/;
export const paleta = ["#0f766e","#1d4ed8","#6941b9","#a83764","#a44913","#166534","#364665"];
export function normalizarColegio(input = {}) {
  const {id, nombre, color, escudo, multigrado, horasPrimaria, horasInicial, director, distrito, turno} = input;
  const texto = value => typeof value === "string" ? value.trim() : "";
  return {
    id: typeof id === "string" && ID_VALIDO.test(id) ? id : "",
    nombre: texto(nombre) || "Sistema Escolar",
    color: /^#[a-fA-F0-9]{6}$/.test(color || "") ? color : paleta[0],
    escudo: /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(escudo || "") ? escudo : "",
    director: texto(director), distrito: texto(distrito), turno: texto(turno),
    multigrado: multigrado === true,
    horasPrimaria: Array.isArray(horasPrimaria) ? horasPrimaria : [],
    horasInicial: Array.isArray(horasInicial) ? horasInicial : []
  };
}
let actual = normalizarColegio();
try { actual = normalizarColegio(JSON.parse(sessionStorage.getItem(KEY) || "{}")); } catch { /* sin selección */ }
export function colegioActual() { return actual; }
export function seleccionarColegio(colegio) {
  actual = normalizarColegio(colegio || {});
  try { if (actual.id) sessionStorage.setItem(KEY,JSON.stringify(actual)); else sessionStorage.removeItem(KEY); } catch { /* solo memoria */ }
  if (typeof document !== "undefined" && document.documentElement?.style) {
    let c=actual.id ? actual.color : "#2255d7";
    const rgb = c.slice(1).match(/../g).map(x=>parseInt(x,16));
    document.documentElement.style.setProperty("--school-primary",c);
    document.documentElement.style.setProperty("--school-rgb",rgb.join(" "));
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',c);
    document.title = actual.id ? actual.nombre + " · Sistema Escolar" : "Sistema Escolar";
  }
  return actual;
}
export function colegioId() {
  if (!actual.id) throw new Error("Selecciona un colegio para continuar.");
  return actual.id;
}
export function textoColegio() {return actual.nombre.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");}
export const logoColegio = () => actual.escudo || (import.meta.env?.BASE_URL || "./")+"images/icon.svg";

