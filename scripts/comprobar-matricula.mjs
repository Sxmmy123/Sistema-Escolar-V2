// Solo para la comprobación en Chrome. Ninguna dependencia del servidor llega a esta vista.
import assert from "node:assert/strict";
import { build, normalizePath } from "vite";
import { fileURLToPath } from "node:url";

export async function muestraMatricula(html) {
  const ruta = nombre => normalizePath(fileURLToPath(new URL("../src/" + nombre, import.meta.url)));
  const input = ruta("entrada.tsx");
  const dobles = new Map([
    [input, `
      import { AlumnosAdminPanel, bindAlumnosAdmin } from "./modules/admin/AlumnosAdmin";
      import { seleccionarColegio } from "./escuela/contexto";
      seleccionarColegio({id:"prueba", nombre:"Colegio de prueba", color:"#6941b9"});
      window.matriculas = [];
      window.lecturasDelCurso = 0;
      window.cuentas = [];
      document.getElementById("app").innerHTML = '<main style="max-width:980px;margin:auto;padding:12px">' + AlumnosAdminPanel() + '</main>';
      bindAlumnosAdmin();
    `],
    [ruta("firebase/client.js"), 'export const auth={currentUser:{uid:"test"}};'],
    ["\0auth-local", "export const onAuthStateChanged=()=>()=>{};"],
    [ruta("services/auditData.js"), "export const safeAudit=async()=>{};"],
    [ruta("modules/admin/RestablecerClaveAlumno.js"), "export const openStudentPasswordReset=()=>{};"],
    [ruta("services/adminData.js"), `
      export async function importStudents(curso, filas) {
        const alumnos = filas.map(a=>({...a,cursoId:curso.id,activo:true,id:a.ci,alumnoAntiguo:["101","104"].includes(a.ci),authUid:a.ci==="104"?"previo":""}));
        window.matriculas.push(...alumnos);
        return alumnos;
      }
      export async function listStudents(id) {
        window.lecturasDelCurso++;
        return window.matriculas.filter(a=>a.cursoId===id);
      }
    `],
    [ruta("services/studentAccess.js"), `
      export const setStudentAccessActive=()=>{};
      export async function createStudentAuthAccess(alumno) {
        window.cuentas.push(alumno.id);
        const uid = "cuenta-"+alumno.id;
        window.matriculas.find(a=>a.id===alumno.id).authUid = uid;
        return {uid,created:true,usuario:alumno.ci,nombre:alumno.nombre,password:"solo-prueba"};
      }
    `]
  ]);
  const result = await build({
    configFile:false, publicDir:false, logLevel:"error",
    plugins:[{name:"matricula-ficticia", enforce:"pre",
      resolveId:id=>id==="firebase/auth"?"\0auth-local":null,
      load:id=>dobles.get(id)??null
    }],
    build:{write:false,rollupOptions:{input,output:{inlineDynamicImports:true}}}
  });
  const js = result.output.find(asset=>asset.isEntry);
  assert.ok(js && !Object.keys(js.modules).some(id=>id.includes("node_modules/@firebase/") || id.includes("node_modules/firebase/")));
  const css = result.output.filter(asset=>asset.fileName.endsWith(".css")).map(asset=>asset.source).join("\n");
  assert.ok(css.includes("students-enrollment-options"));
  return { html: html.replace("./muestra.js","./matricula.js").replace("</head>","<style>"+css+"</style></head>"), code:js.code };
}

export async function probarMatricula(page,base,captura) {
  await page.goto(base + "?matricula");
  const solo = page.locator("[data-enrollment-only]");
  const crear = page.locator("[data-enrollment-accounts]");
  const curso = page.locator("[data-students-course]");
  const guardar = page.locator("[data-students-save]");
  const confirmar = page.locator(".students-confirm-dialog [data-confirm]");
  const accesos = page.locator("[data-student-access-dialog]");
  const cuentas = () => page.evaluate(()=>window.cuentas);
  assert.ok(await solo.isChecked());
  await crear.check();
  await curso.selectOption("primero_a");
  assert.ok(await solo.isChecked());
  await page.getByLabel("Nombre completo fila 1",{exact:true}).fill("Estudiante Uno");
  await page.getByLabel("CI fila 1",{exact:true}).fill("101");
  await captura("matricula");
  await guardar.click();
  await confirmar.click();
  await page.locator('[data-sheet-row][data-saved="true"]').first().waitFor();
  assert.equal(await accesos.count(),0);
  assert.deepEqual(await cuentas(),[]);
  await page.locator("[data-students-course]:enabled").waitFor();
  assert.equal(await page.evaluate(()=>window.lecturasDelCurso),0);
  assert.match(await page.locator("[data-students-page-status]").innerText(), /1 alumno antiguo\./);
  await page.locator("[data-students-sheet-rows]").getByText("Alumno antiguo",{exact:true}).waitFor();
  await page.locator('[data-students-view="list"]').click();
  const lista = page.locator("[data-students-list-rows]");
  await lista.getByText("Alumno antiguo",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.lecturasDelCurso),1);
  await page.locator('[data-students-view="register"]').click();
  // Fila guardada antes, dos nuevas y una con cuenta previa.
  await page.locator('[data-sheet-cell="nombre"]:not([readonly])').first().evaluate(input=>{
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain","Estudiante Dos\t102\nEstudiante Tres\t103\nEstudiante Cuatro\t104");
    input.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}));
  });
  await crear.check();
  await guardar.click();
  await page.locator(".students-confirm-dialog footer [data-cancel]").click();
  assert.equal(await page.evaluate(()=>window.matriculas.length),1);
  await guardar.click();
  await confirmar.click();
  await accesos.waitFor();
  assert.ok(await solo.isChecked());
  assert.deepEqual(await accesos.locator("[data-access-check]:checked").evaluateAll(nodos=>nodos.map(n=>n.value)),["102","103"]);
  assert.equal(await accesos.locator("[data-access-check]").count(),2);
  assert.deepEqual(await cuentas(),[]);
  await accesos.locator('[value="103"]').uncheck();
  await captura("revisar-accesos");
  await accesos.locator("[data-prepare-access]").click();
  await accesos.locator("[data-access-cancel-confirm]").click();
  assert.deepEqual(await cuentas(),[]);
  await accesos.locator("[data-prepare-access]").click();
  await accesos.locator("[data-access-confirm]").click();
  await accesos.getByText("Cuenta preparada",{exact:true}).waitFor();
  assert.deepEqual(await cuentas(),["102"]);
  await accesos.locator("[data-close-access]").click();
  await accesos.locator("[data-access-confirm]").click();
  await accesos.waitFor({state:"detached"});
  await page.locator('[data-students-view="list"]').click();
  assert.equal(await lista.locator(".students-returning").count(),2);
  for (const nombre of ["Estudiante Uno","Estudiante Cuatro"]) {
    await lista.locator("tr").filter({hasText:nombre}).getByText("Alumno antiguo",{exact:true}).waitFor();
  }
  await captura("alumnos-antiguos");
  await page.locator("[data-students-complete]").click();
  await accesos.locator("[data-access-check]").first().waitFor();
  assert.equal(await accesos.locator("[data-access-check]:checked").count(),0);
  assert.equal(await accesos.locator("[data-access-check]:enabled").count(),2);
  await accesos.locator("[data-close-access]").click();
  assert.deepEqual(await cuentas(),["102"]);
}
