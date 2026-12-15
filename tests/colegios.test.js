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
const {borrador,validar,codigo}=await import("../src/escuela/modelo.ts");
const {Editor,Colegios}=await import("../src/escuela/Colegios.tsx");
const {AdminLocal}=await import("../src/escuela/AdminLocal.tsx");
hooks.deregister();
const colegio={...borrador(),id:"rio",nombre:"Río & Sol", distrito:"Villa Sol"};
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
