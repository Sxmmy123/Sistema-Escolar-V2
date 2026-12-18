// Con dist generado, ejecutar desde el repositorio con PLAYWRIGHT_PATH como en comprobar-diseno.mjs.
// Los tiempos no incluyen la red, el arranque de Chrome ni la preparación de los datos.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import ts from "typescript";
import { build, normalizePath } from "vite";

const dist = new URL("../dist/", import.meta.url);
const base = "http://127.0.0.1/Sistema-Escolar-V2/";
const vistas = [{width:1366,height:768},{width:360,height:740}];
const csp = "default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
const recursoLocal = /^(assets|images)\/[\w-]+\.(css|woff2?|svg|png)$/;
const fuente = ruta => normalizePath(fileURLToPath(new URL("../src/" + ruta, import.meta.url)));
const input = fuente("entrada.tsx");
const entrada = `
  import {createElement as h} from "react";
  import {createRoot} from "react-dom/client";
  import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
  import {Colegios} from "./escuela/Colegios";
  import {borrador} from "./escuela/modelo";
  import {colores} from "./escuela/color.js";

  window.prepararCatalogo = (cantidad,porPaginas=false) => {
    const cliente = new QueryClient({defaultOptions:{queries:{enabled:porPaginas,staleTime:Infinity,retry:false}}});
    const tonos = Object.values(colores);
    const datos = Array.from({length:cantidad}, (_,i) => ({
      ...borrador(), id:"prueba-"+String(i+1).padStart(4,"0"),
      nombre:"Unidad Educativa Comunitaria Río del Valle "+(i+1),
      distrito:"Distrito "+(i%8+1), turno:i%2?"Mañana":"Tarde",
      color:tonos[i%tonos.length],multigrado:i%3===0
    }));
    const peticiones=[];
    if(porPaginas){
      window.leerPagina=async (cursor,n)=>{
        const inicio=cursor?datos.findIndex(d=>d.id===cursor.id)+1:0;
        peticiones.push([inicio,n]);
        const items=datos.slice(inicio,inicio+n);
        const ultimo=items.at(-1);
        return {items,siguiente:inicio+n<datos.length?{id:ultimo.id,nombre:ultimo.nombre}:null};
      };
    } else cliente.setQueryData(["colegios"],{pages:[{items:datos,siguiente:null}],pageParams:[null]});
    const raiz=createRoot(document.getElementById("portal"));
    return {
      datos,peticiones,
      montar:()=>raiz.render(h(QueryClientProvider,{client:cliente},h(Colegios,{salir:()=>{}}))),
      desmontar:()=>{raiz.unmount();cliente.clear();delete window.leerPagina}
    };
  };
`;
// Los módulos de lectura y escritura no se incluyen ni se inicializa Firebase.
const bloquear = '() => {throw Error("La prueba no permite operaciones de servidor")}';
const simulados = new Map([
  [input, entrada],
  [fuente("escuela/datos.ts"), "export const colegios=(...args)=>window.leerPagina(...args), completarColegio=" + bloquear + ", guardar=async(c)=>{window.altas.push(c.id);return c}, abrir=(c,anio)=>window.simularEntrada(c.id,anio), elegir=completarColegio;"],
  [fuente("escuela/archivo.js"), "export const listarArchivo="+bloquear+", consultarArchivo="+bloquear+";"],
  [fuente("services/users.js"), "export const createSystemUser=" + bloquear + ";"]
]);
const bundle = await build({
  configFile:false, publicDir:false, logLevel:"error", keepProcessEnv:true, esbuild:false,
  resolve:{preserveSymlinks:true},
  plugins:[{
    name:"catalogo-aislado", enforce:"pre",
    load:id => simulados.get(id) ?? null,
    transform(codigo,id) {
      // Compilar en el proceso de Node también en equipos sin ejecutable de esbuild.
      codigo=codigo.replaceAll("process.env.NODE_ENV",'"production"')
        .replaceAll("import.meta.env",'({DEV:false,PROD:true,BASE_URL:"./",MODE:"production"})');
      if(!/\.tsx?$/.test(id)) return codigo;
      return ts.transpileModule(codigo,{fileName:id,compilerOptions:{
        target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX
      }}).outputText;
    }
  }],
  build:{write:false,minify:false,target:"esnext",rollupOptions:{input,output:{inlineDynamicImports:true}}}
});
const js=bundle.output.find(o=>o.type==="chunk" && o.isEntry);
assert.ok(js?.code.includes("prepararCatalogo"));
assert.ok(!Object.keys(js.modules).some(ruta=>ruta.includes("/firebase/")||ruta.includes("/@firebase/")));
const pagina=await readFile(new URL("index.html",dist),"utf8");
const estilos=pagina.match(/<link rel="stylesheet"[^>]*>/g);
assert.ok(estilos?.length);
const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  estilos.join("")+'</head><body><div id="portal"></div><script type="module" src="./prueba.js"></script></body></html>';

// Se ejecuta en el navegador. Medir hasta el segundo cuadro tras el cambio del DOM
// para dar al navegador la oportunidad de pintar el resultado. Verificar fuera del reloj.
async function medir(cantidad) {
  const catalogo=window.prepararCatalogo(cantidad);
  const cuadro=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const comprobar=(condicion,detalle)=>{if(!condicion) throw Error("Catálogo de "+cantidad+" colegios. "+detalle)};
  const medirCambio=async (accion,datos,lista=false,mismaCantidad=false)=>{
    const inicio=performance.now();
    accion();
    let contenedor;
    do {
      await cuadro();
      if(performance.now()-inicio>4500) throw Error("El catálogo tardó más de 4500 ms");
      contenedor=document.querySelector(".grid-schools");
    } while(!contenedor || contenedor.childElementCount!==datos.length || contenedor.classList.contains("rows")!==lista ||
      (mismaCantidad && contenedor.querySelector("h2")?.textContent!==datos[0].nombre));
    await cuadro();
    const duracion=performance.now()-inicio;
    comprobar(document.documentElement.scrollWidth<=window.innerWidth+1,"Hay desborde horizontal.");
    const filas=contenedor.querySelectorAll(".school-card");
    comprobar(filas.length===datos.length,"Número de fichas incorrecto.");
    filas.forEach((fila,i)=>{
      comprobar(fila.querySelector("h2")?.textContent===datos[i].nombre,"Nombre incorrecto en ficha "+i);
      comprobar(fila.style.getPropertyValue("--school-original").trim()===datos[i].color,"Color incorrecto en ficha "+i);
      comprobar(fila.scrollWidth<=fila.clientWidth+1,"Desborde en ficha "+i);
    });
    return Number(duracion.toFixed(1));
  };
  try {
    const datos=catalogo.datos;
    const primera=datos.slice(0,12);
    const segunda=datos.slice(12,24);
    const render=await medirCambio(catalogo.montar,primera);
    const entrada=document.querySelector('input[type="search"]');
    const escribir=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;
    const filtrar=()=> {
      escribir.call(entrada,datos.at(-1).id);
      entrada.dispatchEvent(new Event("input",{bubbles:true}));
    };
    const limpiar=()=>document.querySelector(".clear-school").click();
    const busqueda=[],restauracion=[];
    for(let i=0;i<5;i++){
      busqueda.push(await medirCambio(filtrar,datos.slice(-1)));
      restauracion.push(await medirCambio(limpiar,primera));
    }
    const lista=await medirCambio(()=>document.querySelector('[aria-label="Lista"]').click(),primera,true);
    const tarjetas=await medirCambio(()=>document.querySelector('[aria-label="Tarjetas"]').click(),primera);
    // Medir navegación aparte de las cinco búsquedas comparables con la versión sin paginar.
    let paginacion=null;
    if(segunda.length){
      const cambiar=(selector,fichas)=>{
        const boton=document.querySelector(selector);
        comprobar(boton && !boton.disabled,"Falta el control de página "+selector);
        return medirCambio(()=>boton.click(),fichas,false,true);
      };
      const avanzar=()=>cambiar("[data-pagina-siguiente]",segunda);
      const siguiente=await avanzar();
      const anterior=await cambiar("[data-pagina-anterior]",primera);
      await avanzar();
      const buscarDesdeSegunda=await medirCambio(filtrar,datos.slice(-1));
      const volverAPrimera=await medirCambio(limpiar,primera);
      comprobar(entrada.value==="","La búsqueda no se limpió.");
      paginacion={siguiente,anterior,buscarDesdeSegunda,volverAPrimera};
    }
    const resumen=valores=>({mediana:valores.toSorted((a,b)=>a-b)[2],maximo:Math.max(...valores),muestras:valores});
    return {colegios:cantidad,fichas:primera.length,render,busqueda:resumen(busqueda),restauracion:resumen(restauracion),lista,tarjetas,paginacion};
  } finally {catalogo.desmontar()}
}

async function medirEscalas(ejecutar,fuentesListas) {
  // Calentar fuentes y controles sin incluir esta pasada en los resultados.
  await ejecutar(3);
  await fuentesListas();
  const escalas=[];
  for(const n of [10,100,500]) escalas.push(await ejecutar(n));
  return escalas;
}

async function probar(browser,viewport) {
  const context=await browser.newContext({viewport,locale:"es-BO",serviceWorkers:"block",isMobile:viewport.width<600});
  const errores=[];
  try {
    await context.routeWebSocket("**/*",ws=>{errores.push("WebSocket");return ws.close()});
    await context.route("**/*",ruta=>{
      const peticion=ruta.request();
      const url=peticion.url();
      if(peticion.method()==="GET" && url.startsWith(base)){
        const recurso=url.slice(base.length);
        if(!recurso) return ruta.fulfill({contentType:"text/html; charset=utf-8",body:html,
          headers:{"Content-Security-Policy":csp}});
        if(recurso==="prueba.js") return ruta.fulfill({contentType:"text/javascript; charset=utf-8",body:js.code});
        if(recursoLocal.test(recurso))
          return ruta.fulfill({path:fileURLToPath(new URL(recurso,dist))});
      }
      errores.push("Solicitud bloqueada "+peticion.resourceType());
      return ruta.abort();
    });
    const page=await context.newPage();
    page.on("pageerror",e=>errores.push(e.message));
    await page.goto(base,{timeout:8000});
    const escalas=await medirEscalas(n=>page.evaluate(medir,n),()=>page.evaluate(()=>document.fonts.ready.then(()=>true)));
    // Caché vacía. Comprobar también la solicitud bajo demanda y una búsqueda remota simulada.
    page.setDefaultTimeout(5000);
    await page.evaluate(()=>{
      window.prueba=window.prepararCatalogo(150,true);
      window.prueba.montar();
    });
    const visible=n=>page.getByRole("heading",{name:"Unidad Educativa Comunitaria Río del Valle "+n,exact:true}).waitFor();
    const solicitudes=()=>page.evaluate(()=>window.prueba.peticiones);
    await visible(12);
    assert.deepEqual(await solicitudes(),[[0,12]]);
    await page.locator("[data-pagina-siguiente]").click();
    await visible(24);
    assert.deepEqual(await solicitudes(),[[0,12],[12,12]]);
    await page.getByRole("searchbox").fill("prueba-0150");
    await visible(150);
    assert.equal(await page.locator(".school-card").count(),1);
    const lecturas=await solicitudes();
    assert.deepEqual(lecturas,[[0,12],[12,12],[24,60],[84,60],[144,60]]);
    await page.getByRole("searchbox").fill("distrito 1");
    await visible(1);
    await page.locator("[data-pagina-siguiente]").click();
    await visible(145);
    assert.equal(await page.locator(".school-card").count(),7);
    await page.getByRole("searchbox").fill("ríO");
    await visible(1);
    assert.equal(await page.locator(".school-card").count(),12);
    assert.deepEqual(await solicitudes(),lecturas);
    // La fecha se calcula al abrir, incluso si el catálogo se montó antes del cambio de año en Bolivia.
    await page.evaluate(()=>{
      window.altas=[];window.entradas=[];
      window.simularEntrada=(id,anio)=>{
        window.entradas.push([id,anio]);
        return new Promise((_,rechazar)=>{window.cancelarEntrada=()=>rechazar(Error("Fallo simulado"))});
      };
    });
    await page.clock.setFixedTime(new Date("2027-01-01T03:59:59Z"));
    await page.locator(".open-school").first().click();
    await page.locator(".opening-school").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.entradas),[["prueba-0001","2026"]]);
    assert.equal(await page.locator("main").evaluate(el=>el.inert),true);
    await page.evaluate(()=>window.cancelarEntrada());
    await page.getByRole("alert").waitFor();
    await page.clock.setFixedTime(new Date("2027-01-01T04:00:00Z"));
    await page.getByRole("button",{name:"Nuevo colegio",exact:true}).click();
    await page.locator('input[name="nombre"]').fill("Nuevo Valle");
    await page.getByRole("button",{name:"Guardar y abrir",exact:true}).click();
    await page.locator(".opening-school").waitFor();
    await page.evaluate(()=>window.cancelarEntrada());
    await page.getByRole("alert").getByText("Reintentar").click();
    await page.locator(".opening-school").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.altas),["nuevo-valle"]);
    assert.deepEqual(await page.evaluate(()=>window.entradas.slice(1)),[["nuevo-valle","2027"],["nuevo-valle","2027"]]);
    await page.evaluate(()=>window.prueba.desmontar());
    assert.deepEqual(errores,[]);
    return {viewport,escalas,lecturas};
  } finally {await context.close()}
}

// Modo manual. Cada muestra se ejecuta en el contexto de su propia ventana
// para que CSS, eventos y requestAnimationFrame usen las dimensiones indicadas.
async function ensayoEnNavegador(tamanos) {
  const salida=document.querySelector("pre");
  const resultados=[];
  for(const viewport of tamanos){
    const medida=viewport.width+" × "+viewport.height;
    salida.textContent="Midiendo "+medida+"… Mantén esta pestaña visible.";
    const marco=document.createElement("iframe");
    marco.width=viewport.width;
    marco.height=viewport.height;
    marco.style.transform="scale("+Math.min(1,(innerWidth-32)/viewport.width)+")";
    const fin=new Promise((_,rechazar)=>{
      marco.limite=setTimeout(()=>rechazar(Error("Tiempo agotado en "+medida)),35000);
    });
    try {
      const cargar=new Promise(resolve=>{marco.onload=resolve});
      marco.src="./catalogo.html";
      document.body.append(marco);
      await Promise.race([cargar,fin]);
      const ventana=marco.contentWindow;
      if(!ventana.medirCatalogo) throw Error("No se pudo cargar la muestra.");
      if(ventana.innerWidth!==viewport.width) throw Error("Ancho de prueba inesperado.");
      const escalas=await Promise.race([medirEscalas(ventana.medirCatalogo,()=>ventana.document.fonts.ready),fin]);
      if(ventana.erroresDeEnsayo.length) throw Error(ventana.erroresDeEnsayo.join(" · "));
      resultados.push({viewport,escalas});
    } catch(error) {
      salida.textContent="Error en "+medida+". "+error.message+"\n"+JSON.stringify(resultados);
      return;
    } finally {clearTimeout(marco.limite);marco.remove()}
  }
  const opciones={hour:"2-digit",minute:"2-digit",second:"2-digit"};
  const hora=new Date("2026-12-17T19:08:23-04:00");
  const reloj={original:hora.toLocaleTimeString("es-BO",opciones),
    corregido:hora.toLocaleTimeString("es-BO",{...opciones,hourCycle:"h23",timeZone:"America/La_Paz"})};
  salida.textContent=JSON.stringify({unidad:"ms",datos:"sintéticos en memoria",reloj,resultados},null,2);
}

const panel='<!doctype html><html lang="es"><meta charset="utf-8"><title>Ensayo del catálogo</title>'+
  '<style>body{margin:12px}pre{white-space:pre-wrap}iframe{border:0;transform-origin:top left;pointer-events:none}</style>'+
  '<body><pre>Preparando la muestra…</pre><script src="./medir.js"></script></body></html>';
const iniciar=medirEscalas.toString()+"\n("+ensayoEnNavegador.toString()+")("+JSON.stringify(vistas)+");";
const instrumentar=`
  window.erroresDeEnsayo=[];
  window.addEventListener("error",e=>window.erroresDeEnsayo.push(e.message||"Fallo de un recurso"),true);
  window.addEventListener("unhandledrejection",()=>window.erroresDeEnsayo.push("Promesa rechazada"));
  window.addEventListener("securitypolicyviolation",()=>window.erroresDeEnsayo.push("Solicitud bloqueada"));
  window.medirCatalogo=${medir.toString()};
`;

function servidorLocal(){
  const mime={css:"text/css",woff2:"font/woff2",woff:"font/woff",png:"image/png",svg:"image/svg+xml"};
  const recursos=new Map([
    ["/",["text/html",panel]],
    ["/catalogo.html",["text/html",html]],
    ["/prueba.js",["text/javascript",instrumentar+"\n"+js.code]],
    ["/medir.js",["text/javascript",iniciar]]
  ]);
  const servidor=createServer(async(req,res)=>{
    res.setHeader("Content-Security-Policy",csp);
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    if(req.method!=="GET"||req.headers.host!=="127.0.0.1:"+servidor.address().port)
      return res.writeHead(403).end();
    const recurso=recursos.get(req.url);
    if(recurso) return res.writeHead(200,{"Content-Type":recurso[0]+"; charset=utf-8"}).end(recurso[1]);
    const ruta=req.url.slice(1);
    if(recursoLocal.test(ruta)){
      try {
        const contenido=await readFile(new URL(ruta,dist));
        return res.writeHead(200,{"Content-Type":mime[ruta.split(".").at(-1)]}).end(contenido);
      } catch { /* Responder 404 sin revelar rutas. */ }
    }
    res.writeHead(404).end();
  });
  servidor.listen(0,"127.0.0.1",()=>{
    console.log("http://127.0.0.1:"+servidor.address().port+"/");
    setTimeout(()=>servidor.close(),300000).unref();
  });
}

if(process.argv.includes("--solo-compilar")){
  new Script(iniciar);
  new Script(instrumentar);
  console.log(JSON.stringify({compilado:true,bytes:Buffer.byteLength(js.code)}));
} else if(process.argv.includes("--servidor")){
  servidorLocal();
} else {
  const {PLAYWRIGHT_PATH,CHROME_PATH}=process.env;
  assert.ok(PLAYWRIGHT_PATH && isAbsolute(PLAYWRIGHT_PATH));
  const {chromium}=createRequire(join(PLAYWRIGHT_PATH,"package.json"))("playwright-core");
  const browser=await chromium.launch({headless:true,timeout:8000,
    ...(CHROME_PATH?{executablePath:CHROME_PATH}:{channel:"chrome"})});
  const limite=setTimeout(()=>void browser.close(),50000);
  try {
    const resultados=[];
    for(const vp of vistas) resultados.push(await probar(browser,vp));
    console.log(JSON.stringify({chrome:browser.version(),unidad:"ms",datos:"sintéticos en memoria",resultados}));
  } finally {clearTimeout(limite);await browser.close()}
}
