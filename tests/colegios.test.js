import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { colores, colorLegible, luminancia, textoSobreColor } from "../src/escuela/color.js";
import { seleccionarColegio, colegioActual, textoColegio, variablesColor, normalizarColegio, logoColegio } from "../src/escuela/contexto.js";
import { periodsForCourse, PRIMARY_PERIODS, INITIAL_PERIODS } from "../src/data/catalog.js";
import { firestore } from "../src/firebase/client.js";
import { collection, doc } from "../src/firebase/scope.js";
import { claveCache } from "../src/services/rutasFirestore.js";
import { usernameToAuthEmail } from "../src/services/users.js";
const hooks = registerHooks({
  resolve(id,context,next) {
    if (context.parentURL?.includes("/src/escuela/") && id.startsWith(".") && !/\.[jt]sx?$/.test(id)) {
      for (const ext of [".ts",".tsx"]) { try { return next(id+ext,context) } catch { /* siguiente extensión */ } }
    }
    return next(id,context);
  },
  load(url,context,next) {
    if (!url.endsWith(".ts")&&!url.endsWith(".tsx")) return next(url,context);
    const source=ts.transpileModule(readFileSync(new URL(url),"utf8"),{fileName:url,compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext}}).outputText;
    return {format:"module",shortCircuit:true,source};
  }
});
const {borrador,validar,codigo,revisar,cambiarRecreos,horasBase}=await import("../src/escuela/modelo.ts");
const {Editor,Colegios,borradorModificado}=await import("../src/escuela/Colegios.tsx");
const {AdminLocal}=await import("../src/escuela/AdminLocal.tsx");
const {AccesoPortal}=await import("../src/escuela/AccesoPortal.tsx");
const {destinoCuenta,correoDeAcceso}=await import("../src/escuela/acceso.ts");
const {filtrarColegios}=await import("../src/escuela/useCatalogo.ts");
hooks.deregister();
const colegio={...borrador(),id:"rio",nombre:"Río & Sol", distrito:"Villa Sol"};
test("la identidad conserva las 7 opciones anteriores y admite tonos libres sin cambiar los demás colegios",()=>{
  assert.equal(new Set(Object.values(colores)).size,48);
  for(const tono of ["#1d4ed8","#6941b9","#a83764","#a44913","#364665","#0f766e","#166534"])
    assert.ok(Object.values(colores).includes(tono));
  assert.equal(borrador().color,"#1d4ed8");
  for(const color of ["#FCe850","#ffffff","#000000","#35fbce","#123456"]){
    const perfil={...colegio,color};
    assert.equal(revisar(perfil),undefined);
    assert.equal(normalizarColegio(perfil).color,color);
    assert.equal(borrador(perfil).color,color);
    assert.equal(variablesColor(color)["--school-original"],color);
  }
  assert.equal(colegio.color,"#1d4ed8");
  for(const color of ["rojo","#abc","#12abgg","#ff00ff00","123abc","","#111111;display:none"]){
    assert.equal(revisar({...colegio,color})?.campo,"color");
    assert.equal(normalizarColegio({color}).color,colores.Azul);
  }
});

test("escudos, botones y texto de la paleta mantienen contraste incluso con colores extremos",()=>{
  const contraste=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  const muestras=[...Object.values(colores),"#777777","#767676","#ffff00","#f3f9cf","#11ffff"];
  for(let n=0;n<256;n++)muestras.push("#"+n.toString(16).padStart(2,"0").repeat(3));
  for(const tono of muestras){
    assert.ok(contraste(luminancia(tono),luminancia(textoSobreColor(tono)))>=4.5,tono);
    assert.ok(contraste(luminancia(colorLegible(tono)),1)>=4.5,tono);
    assert.ok(contraste(luminancia(variablesColor(tono)["--school-light-ink"]),luminancia("#1e293b"))>=4.5,tono);
  }
  const anterior=colegioActual();
  try {
    seleccionarColegio({...colegio,color:"#ffe799"});
    assert.match(decodeURIComponent(logoColegio()),/fill="#ffe799".*stroke="#000000"/);
    seleccionarColegio({...colegio,color:"#071743"});
    assert.match(decodeURIComponent(logoColegio()),/fill="#071743".*stroke="#ffffff"/);
  }finally{seleccionarColegio(anterior)}
});

test("la entrada pide solo usuario y contraseña y conserva la recuperación",()=>{
  const page=renderToStaticMarkup(h(AccesoPortal,{error:"",ingresar:async()=>{}}));
  assert.equal((page.match(/<input\b/g)||[]).length,2);
  assert.match(page,/>Usuario<\/label>/);
  assert.match(page,/>Contraseña<\/label>/);
  assert.match(page,/autoComplete="username"/i);
  assert.match(page,/autoComplete="current-password"/i);
  assert.match(page,/Olvidaste tu contraseña/);
  assert.doesNotMatch(page,/Código del colegio|Administración de colegios|type="hidden"/);
});
test("el correo se autentica directamente y el alias o carnet se verifica sin colegio",async()=>{
  const resolver=async (login,options)=>{
    assert.deepEqual(options,{password:"secreto-de-prueba"});
    assert.ok(["ana","4589"].includes(login));
    return "persona@example.test";
  };
  assert.equal(await correoDeAcceso(" Gestor@example.test ","clave",resolver),"gestor@example.test");
  for(const login of [" ana ","4589"]) assert.equal(await correoDeAcceso(login,"secreto-de-prueba",resolver),"persona@example.test");
  await assert.rejects(correoDeAcceso(" ","algo",resolver));
  await assert.rejects(correoDeAcceso("ana@rio.escolar.invalid","algo",resolver));
});
test("solo el UID con permiso de plataforma ve la lista y puede retomar un colegio",async()=>{
  const leer=async(nombre,uid)=>{
    assert.equal(uid,"titular"); assert.equal(nombre,"plataforma");
    return {activo:true};
  };
  assert.deepEqual(await destinoCuenta("titular","",leer),{plataforma:true,id:""});
  assert.deepEqual(await destinoCuenta("titular","rio",leer),{plataforma:true,id:"rio"});
});
test("las cuentas locales ignoran el colegio anterior y exigen un vínculo válido",async()=>{
  const leer=id=>async(nombre,uid)=>{
    assert.equal(uid,"persona");
    if(nombre==="plataforma")return {activo:false};
    assert.equal(nombre,"vinculaciones");return {colegioId:id};
  };
  assert.deepEqual(await destinoCuenta("persona","otro",leer("rio")),{plataforma:false,id:"rio"});
  for(const id of [null,"",undefined,"../otro","a/b"]) await assert.rejects(destinoCuenta("persona","otro",leer(id)),/asignado/);
});
test("alta y edición, sin exponer HTML en nombres",()=>{
  const page=renderToStaticMarkup(h(Editor,{inicial:{...colegio,nombre:'<script>Desconocido</script>'}}));
  assert.doesNotMatch(page,/<script>Desconocido/);
  assert.match(page,/&lt;script&gt;/);
  assert.match(page,/Multigrado de Inicial/);
  assert.equal((page.match(/type="time"/g)||[]).length,16);
  assert.match(page,/Guardar cambios/);
  assert.match(renderToStaticMarkup(h(Editor,{})),/Guardar y elegir gestión/);
});
test("el aviso de salida distingue cambios del colegio y una edición deshecha",()=>{
  const copia=structuredClone(colegio);
  assert.equal(borradorModificado(copia,colegio),false);
  for(const dato of [{nombre:"Otra escuela"},{escudo:"data:image/png;base64,AA=="},{color:"#364665"},{multigrado:true}]){
    assert.ok(borradorModificado({...copia,...dato},colegio));
  }
  const unico={...copia,...cambiarRecreos(copia,4)};
  assert.ok(borradorModificado(unico,colegio));
  const restaurado={...unico,...cambiarRecreos(unico,0)};
  assert.equal(borradorModificado(restaurado,colegio),false);
  copia.horasInicial[0].inicio="07:55";
  assert.ok(borradorModificado(copia,colegio));
  copia.horasInicial=horasBase("horasInicial");
  assert.equal(borradorModificado(copia,colegio),false);
});
test("listado multiinstitucional y alta de admin local",()=>{
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,gcTime:Infinity}}});
  client.setQueryData(["colegios"],{pages:[{items:[colegio,{...colegio,id:"otro",nombre:"Cerro Azul",multigrado:true}],siguiente:null}],pageParams:[null]});
  const page=renderToStaticMarkup(h(QueryClientProvider,{client},h(Colegios,{salir:()=>{}})));
  assert.match(page,/Río &amp; Sol/); assert.match(page,/Cerro Azul/);
  assert.match(page,/Copiar enlace de ingreso/);
  assert.doesNotMatch(page,/Código de ingreso/);
  assert.match(page,/Cursos separados/);assert.match(page,/Inicial y Preinicial multigrado/);
  assert.match(renderToStaticMarkup(h(AdminLocal,{c:colegio})),/Crear acceso de administración/);
  client.clear();
});
test("los códigos aceptan nombres bolivianos y los horarios rechazan cruces y bloques incompletos",()=>{
  assert.equal(codigo(" U.E. Cañada del Río "),"u-e-canada-del-rio");
  validar(colegio);
  for (const id of ["","/otro","otro/escuela","../users","Año"]) assert.throws(()=>validar({...colegio,id}));
  for (const inicio of ["07:39","13:77","08:50",""]) {
    const c=structuredClone(colegio);c.horasPrimaria[1].inicio=inicio;assert.throws(()=>validar(c));
  }
  const c=structuredClone(colegio);c.horasInicial.pop();assert.throws(()=>validar(c));
});
test("la ayuda indica el nivel y la hora que se debe corregir",()=>{
  const c=structuredClone(colegio);
  assert.equal(revisar(c),undefined);
  assert.equal(revisar({...c,nombre:" "}).campo,"nombre");
  assert.equal(revisar({...c,id:""}).campo,"codigo");
  c.horasInicial[1].inicio=c.horasInicial[0].inicio;
  assert.equal(revisar(c).nivel,"horasInicial");
  assert.equal(revisar(c).campo,"inicio-1");
  c.horasPrimaria[0].fin=c.horasPrimaria[0].inicio;
  assert.equal(revisar(c).nivel,"horasPrimaria");
  assert.equal(revisar(c).campo,"fin-0");
});
test("cada colegio puede ubicar un recreo único sin mover las seis asignaciones de Primaria",t=>{
  const previo=colegioActual();
  t.after(()=>seleccionarColegio(previo));
  const materias={p1:"matematica",p2:"lenguaje",p3:"musica",p4:"religion",p5:"artes_plasticas",p6:"tecnica_tecnologica"};
  for(let despues=1;despues<=5;despues++){
    const c={...colegio,...cambiarRecreos(colegio,despues)};
    validar(c);
    assert.deepEqual(c.horasPrimaria,horasBase("horasPrimaria",despues));
    assert.deepEqual(c.horasInicial,horasBase("horasInicial",despues));
    seleccionarColegio(c);
    const filas=periodsForCourse("primero_a");
    assert.equal(filas.length,7);
    assert.equal(filas[despues].recreo,true);
    assert.deepEqual(filas.filter(f=>!f.recreo).map(f=>materias[f.id]),Object.values(materias));
    assert.equal(filas.at(-1).hora,"11:05 - 11:45");
    for(const curso of ["inicial","preinicial"])assert.deepEqual(periodsForCourse(curso),INITIAL_PERIODS);
  }
  seleccionarColegio({...colegio,id:"otro"});
  assert.deepEqual(periodsForCourse("sexto_a"),PRIMARY_PERIODS);
});
test("al mover el recreo se conservan el inicio, las duraciones y los intervalos personalizados",()=>{
  const c=structuredClone(colegio);
  c.horasPrimaria[0]={inicio:"07:00",fin:"07:55"};
  c.horasPrimaria[2].fin="09:00";
  const unRecreo={...c,...cambiarRecreos(c,3)};
  assert.deepEqual(unRecreo.horasPrimaria[0],c.horasPrimaria[0]);
  assert.deepEqual(unRecreo.horasPrimaria[1],c.horasPrimaria[1]);
  assert.deepEqual(unRecreo.horasPrimaria[2],{inicio:"08:55",fin:"09:35"});
  assert.deepEqual(unRecreo.horasPrimaria[3],{inicio:"09:35",fin:"09:45"});
  const movido={...unRecreo,...cambiarRecreos(unRecreo,5)};
  assert.deepEqual(movido.horasPrimaria[5],{inicio:"10:55",fin:"11:05"});
  assert.deepEqual(cambiarRecreos(movido,0).horasPrimaria,c.horasPrimaria);
  assert.equal(c.horasPrimaria.length,8);
});
test("se rechazan horarios incompletos, cruces, recreos fuera del turno y cambios que pasarían de medianoche",()=>{
  const c={...colegio,...cambiarRecreos(colegio,3)};
  assert.equal(revisar({...c,recreoDespues:0}).campo,"restaurar");
  assert.equal(revisar({...c,horasPrimaria:colegio.horasPrimaria}).campo,"restaurar");
  for(const posicion of [6,-1,1.5,"2"]){
    assert.equal(revisar({...c,recreoDespues:posicion}).campo,"recreos");
    assert.throws(()=>cambiarRecreos(c,posicion));
  }
  c.horasPrimaria.at(-1).fin="23:59";
  assert.throws(()=>cambiarRecreos(c,0),/medianoche/);
  c.horasPrimaria[3].inicio="07:00";
  assert.equal(revisar(c).campo,"inicio-3");
  assert.match(revisar(c).mensaje,/Recreo/);
  assert.throws(()=>cambiarRecreos(c,2),/Revisa las horas/);
});
test("las rutas, claves y correos internos varían por colegio, aun si el carnet se repite",()=>{
  seleccionarColegio(null);
  assert.throws(()=>doc(firestore,"alumnos","123"));
  seleccionarColegio(colegio);
  const key=claveCache("registro","docente");const mail=usernameToAuthEmail("123");
  assert.equal(doc(collection(firestore,"alumnos"),"123").path,"colegios/rio/alumnos/123");
  assert.equal(collection(doc(firestore,"alumnos","123"),"avisos").path,"colegios/rio/alumnos/123/avisos");
  assert.equal(textoColegio(),"Río &amp; Sol");
  seleccionarColegio({id:"sur",escudo:'javascript:alert(1)'});
  assert.equal(colegioActual().escudo,"");
  assert.notEqual(key,claveCache("registro","docente")); assert.notEqual(mail,usernameToAuthEmail("123"));
  assert.equal(doc(firestore,"alumnos","123").path,"colegios/sur/alumnos/123");
});

test("el catálogo filtra todas las páginas por nombre, distrito o código sin repetir colegios",()=>{
  const centro={...colegio,id:"norte-72",nombre:"San José",distrito:"Área Norte"};
  const paginas=[{items:[colegio]},{items:[centro,{...colegio,nombre:"Renombrado"}]}];
  assert.deepEqual(filtrarColegios(paginas,""),[colegio,centro]);
  for(const termino of ["jose","area norte","-72"])assert.deepEqual(filtrarColegios(paginas,termino),[centro]);
  assert.deepEqual(filtrarColegios(paginas,"rio"),[colegio]);
  assert.deepEqual(filtrarColegios(paginas,"inexistente"),[]);
});

test("Mis colegios monta como máximo doce fichas, incluso con 500 colegios en memoria",()=>{
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,gcTime:Infinity}}});
  const items=Array.from({length:500},(_,i)=>({...colegio,id:"id-"+i,nombre:"Unidad "+(i+1)}));
  client.setQueryData(["colegios"],{pages:[{items,siguiente:null}],pageParams:[null]});
  const page=renderToStaticMarkup(h(QueryClientProvider,{client},h(Colegios,{salir:()=>{}})));
  client.clear();
  assert.equal(page.match(/aria-label="Abrir colegio /g)?.length,12);
  assert.ok(page.includes("Unidad 12")&&!page.includes("Unidad 13")&&!page.includes("Unidad 500"));
  assert.ok(page.includes("Página 1 de 42")&&page.includes("data-pagina-siguiente"));
});
