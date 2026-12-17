// Cuatro intensidades en el mismo orden de matices, de cálidos a fríos y neutros.
export const colores = {
  Pétalo:"#ffc9d1", Melocotón:"#ffd3ba", Miel:"#ffe29b", Limón:"#fff499",
  Pistacho:"#d9ed9b", Menta:"#a5efc5", Aguamarina:"#98ebe1", Cielo:"#a3e0fc",
  Perla:"#b9cfff", Lavanda:"#d9c5ff", Chicle:"#fabfe8", Blanco:"#ffffff",

  Coral:"#ff5a64", Mandarina:"#ff8533", Ámbar:"#ffb300", Amarillo:"#ffe000",
  Lima:"#9bcd1d", Esmeralda:"#18bf6f", Caribe:"#12c8b7", Celeste:"#22b9f3",
  Aciano:"#5286ff", Lila:"#a775f2", Rosa:"#f355ab", Plata:"#bbc3d2",

  Rojo:"#d62236", Naranja:"#ea550d", Dorado:"#ca8a04", Oliva:"#92830c",
  Pradera:"#5a9027", Jade:"#0f9455", Turquesa:"#0f766e", Océano:"#057eb0",
  Azul:"#1d4ed8", Violeta:"#6941b9", Frambuesa:"#a83764", Pizarra:"#364665",

  Vino:"#81172b", Terracota:"#a44913", Cobre:"#874519", Café:"#563825",
  Musgo:"#3e601c", Verde:"#166534", Pino:"#084d4e", Petróleo:"#0b4664",
  Marino:"#152959", Ciruela:"#462167", Mora:"#701448", Negro:"#000000"
};
export const predeterminado = colores.Azul;
export const colorHex = valor => typeof valor === "string" && /^#[a-f\d]{6}$/i.test(valor);

const componentes = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
const aHex = canales => "#" + canales.map(n => n.toString(16).padStart(2,"0")).join("");

// Luminancia relativa sRGB. Las variantes solo se usan al dibujar la interfaz.
export function luminancia(hex) {
  const [r,g,b] = componentes(hex).map(n => {
    const x = n/255;
    return x <= 0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4;
  });
  return 0.2126*r + 0.7152*g + 0.0722*b;
}

export function textoSobreColor(hex) {
  return luminancia(hex) > Math.sqrt(0.05*1.05)-0.05 ? "#000000" : "#ffffff";
}

// Ajustar solo lo necesario para un contraste de 4.5:1 con blanco.
// El fondo, escudo y la muestra conservan siempre el tono que se guardó.
export function colorLegible(hex) {
  const limite = 1.05/4.5 - 0.05;
  if (luminancia(hex) <= limite) return hex;
  const rgb = componentes(hex);
  let min=0, max=256;
  while (max-min>1) {
    const factor = (min+max)>>1;
    const color = aHex(rgb.map(n => Math.round(n*factor/256)));
    if (luminancia(color) <= limite) min=factor;
    else max=factor;
  }
  return aHex(rgb.map(n => Math.round(n*min/256)));
}

// Para líneas y símbolos sobre los paneles oscuros, no para fondos de botón.
export function colorEnOscuro(hex) {
  if (luminancia(hex) >= 0.46) return hex;
  return aHex(componentes(hex).map(n => Math.round(n*0.32 + 255*0.68)));
}
