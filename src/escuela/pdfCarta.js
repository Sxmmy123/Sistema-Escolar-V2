// PDF 1.4, Carta en puntos. El texto se conserva seleccionable. Solo el escudo
// y las líneas que necesitan glifos fuera de WinAnsi pasan por un lienzo pequeño.
const ANCHO = 612, ALTO = 792;
const extras = "€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ";
function rgb(hex) {
  const color = hex.length===4 ? hex.replace(/[\da-f]/gi,c=>c+c) : hex;
  return [1,3,5].map(i => (parseInt(color.slice(i,i+2),16)/255).toFixed(4)).join(" ");
}
const limpiar = valor => String(valor ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f]/g," ").trim();

function literal(texto) {
  let salida = "";
  for (const caracter of texto) {
    let codigo = caracter.codePointAt(0);
    if (codigo > 255) {
      const indice = extras.indexOf(caracter);
      if (indice < 0) return null;
      codigo = 128 + indice;
    }
    salida += codigo > 126 || "()\\".includes(caracter)
      ? "\\" + codigo.toString(8).padStart(3, "0") : caracter;
  }
  return "(" + salida + ")";
}

function empaquetar(objetos) {
  const partes = ["%PDF-1.4\n%","áéíó\n"];
  let posicion = new Blob(partes).size;
  let tabla = "xref\n0 " + (objetos.length+1) + "\n0000000000 65535 f \n";
  objetos.forEach((contenido, i) => {
    tabla += String(posicion).padStart(10, "0") + " 00000 n \n";
    const objeto = [(i+1)+" 0 obj\n", ...contenido, "\nendobj\n"];
    partes.push(...objeto);
    // Todos los comandos y literales ya son ASCII. Los JPEG son Uint8Array.
    for (const parte of objeto) posicion += parte.length;
  });
  partes.push(tabla,"trailer\n<< /Size "+(objetos.length+1)+" /Root 1 0 R >>\nstartxref\n"+posicion+"\n%%EOF\n");
  return new Blob(partes, {type:"application/pdf"});
}

export async function cartaPDF(escudo) {
  const objetos = [];
  const paginas = [];
  const agregar = contenido => objetos.push(contenido);
  const flujo = (datos,campos="") => agregar(["<< "+campos+" /Length "+datos.length+" >>\nstream\n",datos,"\nendstream"]);
  agregar(["<< /Type /Catalog /Pages 2 0 R >>"]);
  agregar([]); // La lista de páginas se completa al terminar.
  for (const fuente of ["Helvetica","Helvetica-Bold"]) {
    agregar(["<< /Type /Font /Subtype /Type1 /BaseFont /"+fuente+" /Encoding /WinAnsiEncoding >>"]);
  }
  const medir = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  function ancho(texto,pt,negrita) {
    if (!medir) return texto.length * pt * .6;
    medir.font = (negrita ? "bold " : "") + pt + "px Arial, sans-serif";
    return medir.measureText(texto).width;
  }
  function imagen(w,h,dibujar) {
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.ceil(w * 3);
    lienzo.height = Math.ceil(h * 3);
    const ctx = lienzo.getContext("2d");
    ctx.scale(3,3);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0,0,w+1,h+1);
    dibujar(ctx);
    const bytes = Uint8Array.from(atob(lienzo.toDataURL("image/jpeg",.96).split(",")[1]),c=>c.charCodeAt(0));
    const id = flujo(bytes, "/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width "+lienzo.width+" /Height "+lienzo.height);
    return {id,w,h};
  }
  let logo = null;
  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(escudo || "")) {
    const img = new Image();
    img.src = escudo;
    await img.decode();
    const k = Math.min(48/img.naturalWidth,46/img.naturalHeight);
    const w = Math.max(1,img.naturalWidth*k), h = Math.max(1,img.naturalHeight*k);
    logo = imagen(w,h,ctx=>ctx.drawImage(img,0,0,w,h));
  }

  function pagina() {
    const comandos = [], imagenes = new Set();
    paginas.push({comandos,imagenes});
    function poner(im,x,y) {
      imagenes.add(im.id);
      comandos.push("q "+im.w.toFixed(2)+" 0 0 "+im.h.toFixed(2)+" "+x.toFixed(2)+" "+(ALTO-y-im.h).toFixed(2)+" cm /I"+im.id+" Do Q");
    }
    function rect(x,y,w,h,color) {
      comandos.push(rgb(color)+" rg "+x+" "+(ALTO-y-h)+" "+w+" "+h+" re f");
    }
    function texto(valor,x,y,w,pt=10,negrita=false,color="#17283d",alinear="izquierda") {
      const t = limpiar(valor);
      if (!t) return;
      const natural = ancho(t,pt,negrita) || 1;
      const escala = Math.min(1,(w-1)/natural);
      const ocupado = natural*escala;
      const inicio = x + (alinear==="centro" ? (w-ocupado)/2 : alinear==="derecha" ? w-ocupado : 0);
      const cadena = literal(t);
      if (cadena === null) {
        const im = imagen(w,pt*1.6,ctx=>{
          ctx.fillStyle = color;
          ctx.font = (negrita ? "bold " : "")+pt+"px Arial, sans-serif";
          ctx.fillText(t,inicio-x,pt*1.15,w-1);
        });
        poner(im,x,y-pt*1.15);
        return;
      }
      comandos.push("BT /F"+(negrita?2:1)+" "+pt+" Tf "+(escala*100).toFixed(2)+" Tz "+rgb(color)+" rg 1 0 0 1 "+inicio.toFixed(2)+" "+(ALTO-y)+" Tm "+cadena+" Tj ET");
    }
    function lineas(valor,w,pt,negrita=false) {
      const filas = [];
      for (const parrafo of String(valor ?? "").split(/\r?\n/)) {
        let fila = "";
        for (const palabra of limpiar(parrafo).split(/\s+/)) {
          const siguiente = fila ? fila+" "+palabra : palabra;
          if (ancho(siguiente,pt,negrita) <= w) { fila = siguiente; continue; }
          if (fila) filas.push(fila);
          fila = "";
          for (const c of palabra) {
            if (ancho(fila+c,pt,negrita)>w) { filas.push(fila); fila = ""; }
            fila += c;
          }
        }
        if (fila) filas.push(fila);
      }
      return filas;
    }
    if (logo) poner(logo,36+(48-logo.w)/2,34+(46-logo.h)/2);
    return {rect,texto,lineas,conEscudo:!!logo};
  }
  function terminar() {
    const ids = paginas.map(({comandos,imagenes})=>{
      const contenido = flujo(comandos.join("\n"));
      const recursos = Array.from(imagenes,id=>"/I"+id+" "+id+" 0 R").join(" ");
      return agregar(["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+ANCHO+" "+ALTO+"] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << "+recursos+" >> >> /Contents "+contenido+" 0 R >>"]);
    });
    objetos[1] = ["<< /Type /Pages /Count "+ids.length+" /Kids [ "+ids.map(id=>id+" 0 R").join(" ")+" ] >>"];
    return empaquetar(objetos);
  }
  return {pagina,terminar};
}
