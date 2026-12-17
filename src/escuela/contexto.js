import {colores,predeterminado,colorHex,colorLegible,textoSobreColor,colorEnOscuro} from "./color.js";
export {colores};
const KEY = "colegio.v2";
export const ID_VALIDO = /^[a-z0-9][a-z0-9_-]{0,62}$/;
export const paleta = [predeterminado,...Object.values(colores).filter(c=>c!==predeterminado)];
export function normalizarColegio(input = {}) {
  const {id, nombre, color, escudo, multigrado, horasPrimaria, horasInicial, director, distrito, turno} = input;
  const texto = value => typeof value === "string" ? value.trim() : "";
  return {
    id: typeof id === "string" && ID_VALIDO.test(id) ? id : "",
    nombre: texto(nombre) || "Sistema Escolar",
    color: colorHex(color) ? color : predeterminado,
    escudo: typeof escudo==="string" && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(escudo || "") ? escudo : "",
    director: texto(director), distrito: texto(distrito), turno: texto(turno),
    multigrado: multigrado === true,
    recreoDespues: Number.isInteger(input.recreoDespues) && input.recreoDespues>=1 && input.recreoDespues<=5 ? input.recreoDespues : 0,
    horasPrimaria: Array.isArray(horasPrimaria) ? horasPrimaria : [],
    horasInicial: Array.isArray(horasInicial) ? horasInicial : []
  };
}
let actual = normalizarColegio();
try { actual = normalizarColegio(JSON.parse(sessionStorage.getItem(KEY) || "{}")); } catch { /* sin selección */ }
export function colegioActual() { return actual; }
export function canales(color) {
  return color.slice(1).match(/../g).map(x=>parseInt(x,16)).join(" ");
}
export function variablesColor(hex) {
  const original = colorHex(hex) ? hex : predeterminado;
  const tinta = colorLegible(original);
  return {
    "--school-original":original,
    "--school-on-original":textoSobreColor(original),
    "--school-primary":tinta,
    "--school-rgb":canales(tinta),
    "--school-light-ink":colorEnOscuro(original)
  };
}
export function seleccionarColegio(colegio) {
  actual = normalizarColegio(colegio || {});
  try { if (actual.id) sessionStorage.setItem(KEY,JSON.stringify(actual)); else sessionStorage.removeItem(KEY); } catch { /* solo memoria */ }
  if (typeof document !== "undefined" && document.documentElement?.style) {
    const c=actual.id ? actual.color : "#2855d9";
    for(const [clave,valor] of Object.entries(variablesColor(c))) {
      document.documentElement.style.setProperty(clave,valor);
    }
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',c);
    const logo=logoColegio();
    document.querySelector('link[rel="icon"]')?.setAttribute("href",actual.id?logo:"./images/icon-192.png");
    document.querySelectorAll?.("[data-escudo-colegio]").forEach(img=>{if(img.getAttribute("src")!==logo)img.setAttribute("src",logo)});
    document.querySelectorAll?.("[data-nombre-colegio]").forEach(el=>{el.textContent=actual.nombre});
    document.querySelectorAll?.("[data-titulo-colegio]").forEach(el=>{el.title=actual.nombre});
    document.title = actual.id ? actual.nombre + " · Sistema Escolar" : "Sistema Escolar";
  }
  return actual;
}
export function colegioId() {
  if (!actual.id) throw new Error("Selecciona un colegio para continuar.");
  return actual.id;
}
export function textoColegio() {return actual.nombre.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");}
export function logoColegio() {
  if (actual.escudo) return actual.escudo;
  if (!actual.id) return (import.meta.env?.BASE_URL || "./")+"images/icon.svg";
  // El distintivo genérico también toma el color institucional.
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="17" fill="${actual.color}"/><path fill="none" stroke="${textoSobreColor(actual.color)}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="m11 26 21-10 21 10-21 10zM19 31v10c6 6 20 6 26 0V31M53 26v13"/></svg>`;
  return "data:image/svg+xml,"+encodeURIComponent(svg);
}
