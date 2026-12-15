// Asistente local para el propietario del proyecto. No forma parte de la web.
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { firebaseConfig } from "../src/firebase/config.js";
import { interactivo, preguntar, SetupError } from "./reiniciar-accesos.mjs";
import { prepararServicios } from "./servicios-firebase.mjs";
import { clientePortal } from "./comprobar-gestor.mjs";

const projectId = "sistema-escolar-1415f";
const raiz = fileURLToPath(new URL("../", import.meta.url));
const sdk = createRequire(new URL("../functions/package.json", import.meta.url));
const require = createRequire(import.meta.url);
const version = "15.29.0";

function herramientas() {
  // Algunos adaptadores de la CLI son internos. Usar exclusivamente la versión probada.
  const dirs = [join(raiz,".firebase","herramientas","node_modules","firebase-tools")];
  if (process.env.APPDATA) dirs.push(join(process.env.APPDATA,"npm","node_modules","firebase-tools"));
  for (const dir of dirs) {
    try {
      if (require(join(dir,"package.json")).version === version) return dir;
    } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
  }
  throw new SetupError("Se necesita firebase-tools " + version + ".");
}

export function validarDestino(apps) {
  if (firebaseConfig.projectId !== projectId ||
    !apps?.some(a => a.appId === firebaseConfig.appId && (!a.projectId || a.projectId === projectId))) {
    throw new SetupError("No se encontró la aplicación web de V2 en el proyecto indicado.");
  }
}

export function validarProyecto(rc, config) {
  if (rc.projects?.default !== projectId || (rc.projects[projectId] && rc.projects[projectId] !== projectId) ||
      config.firestore?.rules !== "firestore.rules" || config.firestore?.indexes !== "firestore.indexes.json" ||
      config.auth?.providers?.emailPassword !== true) {
    throw new SetupError("El proyecto o los archivos de Firebase difieren de la configuración de Sistema Escolar V2.");
  }
}

// La CLI gestiona la sesión de Google. Los SDK de servidor consumen su
// autorización en memoria sin exportar claves o archivos de cuentas de servicio.
export function clientesAdmin(FBToolsAuthClient) {
  const {initializeApp, deleteApp} = sdk("firebase-admin/app");
  const {getAuth} = sdk("firebase-admin/auth");
  const {Firestore, FieldValue} = sdk("@google-cloud/firestore");
  const google = new FBToolsAuthClient();
  const credential = {async getAccessToken() {
    const {token} = await google.getAccessToken();
    if (!token) throw new SetupError("Falta autorización de Google.");
    return {access_token:token, expires_in:300};
  }};
  const authClient = {async getRequestHeaders() {
    const {Authorization} = await google.getRequestHeaders();
    if (!Authorization) throw new SetupError("No se pudo autorizar Firestore.");
    return {authorization:Authorization};
  }};
  const app = initializeApp({projectId,credential},"administracion-local");
  const db = new Firestore({projectId,preferRest:false,authClient});
  return {auth:getAuth(app),db,deleteField:FieldValue.delete,async close(){
    await db.terminate();
    await deleteApp(app);
  }};
}

async function destinoAdmin() {
  const archivo = join(raiz,".firebase","administrador.txt");
  const local = await readFile(archivo,"utf8").catch(e=>{
    if (e.code !== "ENOENT") throw e;
    return "";
  });
  const email = local.trim() || (await preguntar("Correo del administrador general")).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new SetupError("Correo inválido.");
  console.log("Administrador general · " + email);
  return email;
}

let etapa = "inicio";
async function run(mode) {
  process.chdir(raiz);
  const dir = herramientas();
  if (mode === "--herramientas") return;
  if (!["--configurar","--verificar"].includes(mode)) throw new SetupError("Abre Configurar-Firebase.cmd.");
  validarProyecto(JSON.parse(await readFile(".firebaserc","utf8")),JSON.parse(await readFile("firebase.json","utf8")));
  const env = process.env;
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIREBASE_TOKEN ||
      [env.GCLOUD_PROJECT,env.GOOGLE_CLOUD_PROJECT].some(id=>id && id!==projectId)) {
    throw new SetupError("Revisa el proyecto y cierra el entorno de emulación antes de continuar.");
  }
  const cli = require(dir);
  const mod = nombre => require(join(dir,"lib",nombre));
  mod("logger").logger.silent = true;
  const apply = mode === "--configurar";
  if (apply) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new SetupError("Abre el asistente desde una terminal interactiva.");
    etapa = "inicio de sesión de Google";
    console.log("Autoriza Firebase CLI en el navegador con la cuenta propietaria del proyecto.");
    await cli.login("",{interactive:true, reauth:true, localhost:true});
  }
  etapa = "verificación del proyecto";
  validarDestino(await cli.apps.list("WEB",{project:projectId,nonInteractive:true}));
  console.log("Aplicación web verificada en " + projectId + ".");
  if (!apply) {
    const releases = await mod("gcp/rules").listAllReleases(projectId);
    const active = releases.find(r=>r.name==="projects/"+projectId+"/releases/cloud.firestore");
    const files = active ? await mod("gcp/rules").getRulesetContent(active.rulesetName) : [];
    const source = await readFile("firestore.rules","utf8");
    const equal = files?.length === 1 && files[0].content.replace(/\r/g,"") === source.replace(/\r/g,"");
    console.log(equal ? "Reglas de V2 activas." : "No se verificaron las reglas de V2.");
    return;
  }
  etapa = "configuración de Firebase";
  console.log("Comprobando la base de datos y preparando el respaldo de las reglas...");
  await prepararServicios({cli, rules:mod("gcp/rules"), identity:mod("gcp/identityPlatform"),
    api:mod("ensureApiEnabled"), preguntar});
  etapa = "alta y verificación de la cuenta de administración";
  const email = await destinoAdmin();
  const {FBToolsAuthClient} = mod("gcp/cloudsql/fbToolsAuthClient");
  const admin = clientesAdmin(FBToolsAuthClient);
  const web = clientePortal();
  try {
    const listo = await interactivo(email,{...admin,verifyPassword:web.verifyPassword,verifyPanel:web.verifyPanel});
    if (listo) console.log("Ingreso y lectura de colegios verificados. https://sxmmy123.github.io/Sistema-Escolar-V2/ingreso.html");
  } finally { await Promise.all([web.close(),admin.close()]); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv[2]).catch(error=>{
    // La respuesta de Google podría incluir cabeceras de autenticación.
    const code=String(error.code || error.status || "sin código").replace(/[^a-z0-9_ /-]/gi,"").slice(0,55);
    const info = error instanceof SetupError ? error.message : "Revisa la conexión y los permisos del proyecto. Código " + code;
    console.error("No se completó la etapa de " + etapa + ". " + info);
    process.exitCode=1;
  });
}
