import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { seleccionarColegio, colegioActual, textoColegio } from "../src/escuela/contexto.js";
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
const {borrador,validar,codigo,revisar}=await import("../src/escuela/modelo.ts");
const {Editor,Colegios}=await import("../src/escuela/Colegios.tsx");
const {AdminLocal}=await import("../src/escuela/AdminLocal.tsx");
const {AccesoPortal}=await import("../src/escuela/AccesoPortal.tsx");
const {destinoCuenta,correoDeAcceso}=await import("../src/escuela/acceso.ts");
hooks.deregister();
const colegio={...borrador(),id:"rio",nombre:"Río & Sol", distrito:"Villa Sol"};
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
test("listado multiinstitucional y alta de admin local",()=>{
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,gcTime:Infinity}}});
  client.setQueryData(["colegios"],[colegio,{...colegio,id:"otro",nombre:"Cerro Azul",multigrado:true}]);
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
