import { colegioActual } from "../escuela/contexto.js";
import { colorHex, colorLegible, textoSobreColor } from "../escuela/color.js";

// Cada ventana de impresión es autónoma. Nunca solicita una imagen remota ni
// toma estilos del tema de otra sesión.
function texto(valor) {
  return String(valor || "").trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function identidadImpresion(colegio = colegioActual()) {
  const nombre = String(colegio?.nombre || "").trim() || "Unidad educativa";
  const color = colorHex(colegio?.color) ? colegio.color : "#17577b";
  // La franja de título conserva el color elegido, incluso en tonos pastel.
  const tinta = textoSobreColor(color) === "#000000" ? "#000" : "#fff";
  // En las tablas la base debe distinguirse del papel, incluso al elegir blanco.
  const canales = colorLegible(color).slice(1).match(/../g).map(hex => parseInt(hex, 16));
  const matiz = (peso, base = 255) => "#" + canales.map(canal =>
    Math.round(canal * peso + base * (1 - peso)).toString(16).padStart(2, "0")
  ).join("");
  const tonos = {
    fila: matiz(.045), suave: matiz(.09), medio: matiz(.16), fuerte: matiz(.24),
    texto: matiz(.45, 0), alerta: "#ad1621"
  };
  const escudo = String(colegio?.escudo || "");
  const imagen = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(escudo)
    ? `<img src="${escudo}" alt="Escudo del colegio">` : "";
  const etiqueta = /^(?:unidad educativa|u\.?\s*e\.?\s|colegio\b)/i.test(nombre)
    ? "" : "<span>UNIDAD EDUCATIVA</span>";
  const bloque = `<div class="marca-colegio ${nombre.length > 48 ? "marca-larga" : ""}">${etiqueta}${imagen}<strong>${texto(nombre)}</strong></div>`;
  const css = `
    .marca-colegio, .signatures > div { min-width: 0; overflow-wrap: anywhere; }
    .marca-colegio { padding: 1mm; line-height: 1.15; text-transform: uppercase; }
    .marca-colegio span, .marca-colegio strong { display: block; }
    .marca-colegio span { font-size: 7.5pt; }
    .marca-colegio strong { margin-top: .5mm; font-size: 9pt; font-weight: 700; }
    .marca-colegio.marca-larga strong { font-size: 8pt; }
    .marca-colegio.marca-larga img { width: 17mm; height: 17mm; }
    .brand-top, .title-strip { background: ${color}; color: ${tinta}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  `;
  return { nombre: texto(nombre), bloque, imagen, color, tinta, tonos, css,
    director: texto(colegio?.director), distrito: texto(colegio?.distrito) || "—", turno: texto(colegio?.turno) || "—" };
}

export function formatoCarta({ superior = 10, derecho = 10, inferior = 10 } = {}) {
  const izquierdo = 25;
  const margen = `${superior}mm ${derecho}mm ${inferior}mm ${izquierdo}mm`;
  return {
    ancho: Math.round((215.9 - izquierdo - derecho) * 10) / 10,
    alto: Math.round((279.4 - superior - inferior) * 10) / 10,
    margen,
    pagina: `@page { size: letter portrait; margin: ${margen}; }`
  };
}
