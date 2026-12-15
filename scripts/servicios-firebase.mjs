import { SetupError } from "./reiniciar-accesos.mjs";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";

const project = "sistema-escolar-1415f";
const domain = "sxmmy123.github.io";
const databasePath = `projects/${project}/databases/(default)`;
const releasePath = `projects/${project}/releases/cloud.firestore`;
// La CLI modifica sus opciones. Nunca reutilizar el objeto ni pasar --force.
const options = () => ({ project, nonInteractive: true });

async function prepararBase(cli, preguntar, log) {
  const databases = await cli.firestore.databases.list(options());
  let current = databases.find(db => db.name === databasePath);
  if (!current) {
    const locations = (await cli.firestore.locations(options())).map(item => item.locationId).filter(Boolean);
    if (!locations.length) throw new SetupError("No hay ubicaciones disponibles para Firestore.");
    log("Falta la base predeterminada. Se creará en modo nativo, edición Standard. La ubicación queda fija.");
    if (databases.length) log("Ya existen otras bases. Una base adicional puede generar cargos.");
    log("Ubicaciones disponibles · " + locations.join(", "));
    const suggestion = locations.includes("southamerica-west1") ? " (Santiago de Chile · southamerica-west1)" : "";
    const location = (await preguntar("Escribe la ubicación para confirmar" + suggestion + " o pulsa Intro para cancelar.")).trim();
    if (!locations.includes(location)) throw new SetupError("Creación cancelada. No se eligió una ubicación válida.");
    try {
      await cli.firestore.databases.create("(default)", { ...options(), location, edition: "standard" });
    } catch (err) {
      // La CLI 15.29 puede no recibir el recurso en la respuesta inicial de una operación larga.
      if (err.message !== "Not found") throw err;
    }
    current = (await cli.firestore.databases.list(options())).find(db => db.name === databasePath);
    if (current?.locationId !== location || current.databaseEdition !== "STANDARD") {
      throw new SetupError("No se pudo comprobar la ubicación y edición de la base creada.");
    }
  }
  if (current.type !== "FIRESTORE_NATIVE" || current.firestoreDataAccessMode === "DATA_ACCESS_MODE_DISABLED") {
    throw new SetupError("La base predeterminada no admite el acceso nativo de Firestore. No se modificó.");
  }
}

async function reglasActuales(rules) {
  // Las bases con nombre también tienen el prefijo cloud.firestore. Solo interesa la predeterminada.
  const release = (await rules.listAllReleases(project)).find(item => item.name === releasePath);
  if (!release) return null;
  if (!release.rulesetName?.startsWith(`projects/${project}/rulesets/`)) throw new SetupError("Referencia de reglas inesperada.");
  const files = await rules.getRulesetContent(release.rulesetName);
  if (!files?.length || files.some(file => typeof file.content !== "string")) {
    throw new SetupError("No se pudieron leer las reglas activas de Firestore.");
  }
  return { rulesetName: release.rulesetName, files };
}

async function guardarRespaldo(estado) {
  const dir = new URL("../.firebase/", import.meta.url);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!(await lstat(new URL("../.firebase", import.meta.url))).isDirectory()) throw new SetupError("La carpeta de respaldo no es segura.");
  const nombre = "firestore-" + randomUUID() + ".json";
  await writeFile(new URL(nombre, dir), JSON.stringify(estado, null, 2), { flag: "wx", mode: 0o600 });
  return ".firebase/" + nombre;
}

async function prepararAuth(cli, identity) {
  let config;
  try {
    config = await identity.getConfig(project);
  } catch (err) {
    const message = err.context?.body?.error?.message;
    if (err.status !== 404 && message !== "CONFIGURATION_NOT_FOUND") throw err;
  }
  const previousDomains = config?.authorizedDomains ?? [];
  if (!Array.isArray(previousDomains)) throw new SetupError("No se pudo leer la lista de dominios autorizados.");
  // Respetar el inicio por enlace si el proveedor ya estaba habilitado.
  if (config?.signIn?.email?.enabled !== true) {
    await cli.deploy({ ...options(), only: "auth" });
    config = await identity.getConfig(project);
  }
  const domains = config.authorizedDomains ?? [];
  if (!Array.isArray(domains)) throw new SetupError("No se pudo leer la lista de dominios autorizados.");
  const required = [...new Set([...domains, ...previousDomains, domain])];
  if (required.some(name => !domains.includes(name))) {
    await identity.updateConfig(project, { authorizedDomains: required }, "authorizedDomains");
    config = await identity.getConfig(project);
  }
  if (config.signIn?.email?.enabled !== true ||
      !required.every(name => config.authorizedDomains?.includes(name))) {
    throw new SetupError("No se confirmó el proveedor de correo y los dominios autorizados de Firebase.");
  }
}

export async function prepararServicios({ cli, rules, identity, api, preguntar, log = console.log, respaldar = guardarRespaldo }) {
  const source = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
  const normalize = value => value.replace(/\r\n?/g, "\n");
  await api.ensure(project, "firestore.googleapis.com", "firestore");
  await prepararBase(cli, preguntar, log);
  await api.ensure(project, "firebaserules.googleapis.com", "rules");
  const before = await reglasActuales(rules);
  if (before) log("Respaldo de reglas · " + await respaldar(before));
  await cli.deploy({ ...options(), only: "firestore:rules,firestore:indexes" });
  const after = await reglasActuales(rules);
  if (after?.files.length !== 1 || normalize(after.files[0].content) !== normalize(source)) {
    throw new SetupError("Las reglas activas de Firestore no coinciden con las de V2.");
  }
  log("Reglas de Firestore verificadas e índices enviados.");
  await api.ensure(project, "identitytoolkit.googleapis.com", "auth");
  await prepararAuth(cli, identity);
  log("Ingreso por correo y dominio de GitHub Pages verificados.");
}
