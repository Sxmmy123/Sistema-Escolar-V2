import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { crearCargaPorRol } from "../src/modules/cargaPorRol.js";
import { passwordChangeBlocksAccess } from "../functions/password-policy.js";
import { resolveUserRole } from "../src/services/authSession.js";
import { falloTemporal } from "../src/services/conexion.js";
import { colegioActual, seleccionarColegio } from "../src/escuela/contexto.js";

const roles = ["admin", "docente", "director", "alumno"];
const codigoPrincipal = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

function diferida() {
  let resolver;
  const promesa = new Promise((resolve) => { resolver = resolve; });
  return { promesa, resolver };
}

function aplicacion(importadorEspecial = {}, { bloquearAlmacenamiento = false, leerPerfil, leerConfiguracion } = {}) {
  let html = "";
  let recargas = 0;
  const botones = new Map();
  function querySelector(selector) {
    if (!["[data-retry-session]", "[data-exit]"].includes(selector) || !html.includes(selector.slice(1, -1))) return null;
    return { addEventListener: (_, accion) => botones.set(selector, accion) };
  }
  let autenticar;
  let observar;
  let configuracion = { versionModelo: 2, gestionActivaId: "2026", gestionHabilitada: true };
  const descargados = [];
  const vinculados = [];
  const desmontados = [];
  const errores = [];
  const snapshots = new Map();
  const suscripciones = [];
  const lecturas = [];
  const recordatorios = [];
  const modulos = Object.fromEntries(roles.map((rol) => [rol, {
    rutas: Object.fromEntries([`/${rol}`, `/${rol}/notas`, `/${rol}/asistencia`, `/${rol}/boleta`].map((ruta) => [ruta, () => `Pantalla ${ruta}`])),
    actualizarIconos() {},
    vincular: (ruta) => vinculados.push(ruta),
    desmontar: () => desmontados.push(rol)
  }]));
  const importadores = Object.fromEntries(roles.map((rol) => [rol, () => {
    descargados.push(rol);
    return importadorEspecial[rol]?.(modulos[rol]) ?? modulos[rol];
  }]));
  const auth = { currentUser: null };
  const clases = { remove() {}, toggle() {}, contains: () => false };
  const contexto = vm.createContext({
    AbortController, console: { error: (...args) => errores.push(args), warn() {} },
    window: { location: { hash: "#/", reload() { recargas++; } }, addEventListener() {}, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    document: { body: { classList: clases }, documentElement: { classList: clases }, querySelector, querySelectorAll: () => [], addEventListener() {} },
    sessionStorage: { setItem() {}, removeItem() {}, clear() {} },
    Event, claveCache: (...parts) => parts.join(":"), gestionActual: () => configuracion.gestionActivaId,
    doc: (_, ...parts) => ({ path: parts.join("/") }),
    getDocFromServer: async ref => {
      if (leerPerfil) await leerPerfil(ref);
      const perfil = { ref, data: () => ({}) };
      lecturas.push(perfil);
      return perfil;
    },
    onSnapshot: (ref, callback) => {
      suscripciones.push(ref.path);
      snapshots.set(ref.path, callback);
      return () => snapshots.delete(ref.path);
    },
    auth, firestore: {}, VERSION_MODELO: 2,
    crearCargaPorRol: () => crearCargaPorRol(importadores),
    ADMIN_USER:{uid:"admin"}, montarEstado(){}, createIcons() {}, LogIn: {}, registerServiceWorker() {}, bindRegistroDocente() {}, bindAccountSettings() {}, initializeTheme() {}, bindThemeButtons() {}, limpiarDatosPrivados() {},
    setView: (markup) => { botones.clear(); html = markup; },
    LoginView: () => "Pantalla login", bindLogin() {},
    claveTemporalView: () => "Clave temporal", bindClaveTemporal() {},
    passwordChangeBlocksAccess, mostrarRecordatorioClave: () => recordatorios.push("aviso"),
    homeForRole: (rol) => rol ? `/${rol}` : "/",
    routeRequiredRole: (ruta) => roles.find((rol) => ruta.startsWith(`/${rol}`)) || "",
    resolveUserRole: async (usuario, perfil) => {
      assert.equal(perfil, lecturas.at(-1));
      return usuario.rol;
    },
    falloTemporal,
    cargarConfiguracion: leerConfiguracion ?? (async () => {}),
    configuracionActual: () => configuracion,
    establecerConfiguracion: (valor) => { configuracion = valor; },
    observarConfiguracion: (_, callback) => { observar = callback; return () => {}; },
    gestionDelCalendario: () => "2026",
    gestionAdministrativaDisponible: (config) => config.gestionHabilitada,
    setInterval() {},
    onAuthStateChanged: (_, callback) => { autenticar = callback; },
    signOut: async () => { auth.currentUser = null; await autenticar(null); }
  });
  if (bloquearAlmacenamiento) Object.defineProperty(contexto, "sessionStorage", {
    get() { throw new Error("Almacenamiento restringido"); }
  });
  // Ejecuta el router real sustituyendo solamente sus dependencias externas.
  vm.runInContext(codigoPrincipal.replace(/^import .*;\r?$/gm, ""), contexto);
  return {
    modulos, descargados, vinculados, desmontados, errores, snapshots, recordatorios, lecturas, suscripciones,
    html: () => html,
    usuario: () => auth.currentUser,
    recargas: () => recargas,
    pulsar: (selector) => botones.get(selector)(),
    async sesion(rol, uid = rol) {
      auth.currentUser = rol ? { uid, email: `${rol}@example.test`, rol } : null;
      await autenticar(auth.currentUser);
    },
    render: () => contexto.render(),
    async navegar(ruta) { contexto.window.location.hash = `#${ruta}`; await contexto.render(); },
    fijarRuta: (ruta) => { contexto.window.location.hash = `#${ruta}`; },
    ruta: () => contexto.window.location.hash,
    configurar: (valor) => { configuracion = valor; },
    cambiarAutenticacion: (usuario) => { auth.currentUser = usuario; },
    cambiarGestion: (valor) => observar(valor)
  };
}

for (const [paso, code] of [["leerPerfil", "unavailable"], ["leerConfiguracion", "deadline-exceeded"]]) {
  test(`${paso} sin conexión conserva la cuenta y bloquea las pantallas privadas hasta reintentar`, async () => {
    const app = aplicacion({}, { [paso]: async () => { throw { code }; } });
    app.fijarRuta("/docente/notas");
    await app.sesion("docente");
    assert.match(app.html(), /Reintentar/);
    await app.navegar("/docente/asistencia");
    await app.navegar("/");
    assert.match(app.html(), /Cerrar sesión/);
    assert.equal(app.usuario().uid, "docente");
    assert.deepEqual(app.descargados, []);
    assert.deepEqual(app.suscripciones, []);
    assert.deepEqual(app.vinculados, []);
    app.pulsar("[data-retry-session]");
    assert.equal(app.recargas(), 1);
    await app.pulsar("[data-exit]");
    assert.equal(app.usuario(), null);
    assert.equal(app.html(), "Pantalla login");
  });

  test(`${paso} sin permisos cierra la sesión incluso si falla el almacenamiento`, async () => {
    const app = aplicacion({}, {
      bloquearAlmacenamiento: true,
      [paso]: async () => { throw { code: "permission-denied", message: "Failed to fetch" }; }
    });
    app.fijarRuta("/admin");
    await app.sesion("admin");
    await app.render();
    assert.equal(app.usuario(), null);
    assert.equal(app.html(), "Pantalla login");
    assert.deepEqual(app.descargados, []);
    assert.deepEqual(app.suscripciones, []);
  });
}

test("el error de conexión de una cuenta anterior no interrumpe la sesión nueva", async () => {
  const pendiente = diferida();
  const app = aplicacion({}, {
    leerPerfil: async ({ path }) => {
      if (path !== "usuarios/anterior") return;
      await pendiente.promesa;
      throw { code: "unavailable" };
    }
  });
  const anterior = app.sesion("docente", "anterior");
  app.fijarRuta("/alumno");
  await app.sesion("alumno");
  pendiente.resolver();
  await anterior;
  await app.render();
  assert.equal(app.usuario().uid, "alumno");
  assert.equal(app.html(), "Pantalla /alumno");
  assert.deepEqual(app.descargados, ["alumno"]);
});

test("los módulos abren sin almacenamiento y respetan los trimestres de la asignación", async (t) => {
  for (const nombre of ["sessionStorage", "localStorage"]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, nombre);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, nombre, original);
      else delete globalThis[nombre];
    });
    Object.defineProperty(globalThis, nombre, {
      configurable: true,
      get() { throw new DOMException("Almacenamiento bloqueado", "SecurityError"); }
    });
  }

  const direccion = await crearCargaPorRol().cargar("director");
  assert.equal(typeof direccion.rutas["/director/notas"], "function");
  const guia = await import("../src/modules/admin/InicioRegistroAdmin.js");
  assert.equal(guia.programarGuiaRegistro("admin", "2026"), false);
  assert.equal(guia.tieneGuiaRegistro("admin", "2026"), false);
  const docente = await import("../src/modules/docente/EstadoDocente.js");
  const contexto = { uid: "docente", profile: {}, trimestres: ["t2", "t3"] };
  docente.loadSavedTrimester(contexto);
  assert.equal(docente.teacherState.trimesterId, "t2");
  await assert.rejects(docente.persistActiveTrimester(contexto, "t1", assert.fail), /consulta/);

  const { preferenciasSesion } = await import("../src/services/preferenciasUI.js");
  const sinEspacio = {
    getItem: () => null,
    setItem() { throw new DOMException("Sin espacio", "QuotaExceededError"); }
  };
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: sinEspacio });
  preferenciasSesion.setItem("directorNotasEstudiante", "alumno");
  assert.equal(preferenciasSesion.getItem("directorNotasEstudiante"), null);
  assert.equal(guia.programarGuiaRegistro("admin", "2026"), false);
  await docente.persistActiveTrimester(contexto, "t3", async () => {});
  assert.equal(docente.teacherState.trimesterId, "t3");
  assert.equal(contexto.profile.trimestreActivo, "t3");
});

test("el acceso docente usa una lectura y una escucha del perfil aun con almacenamiento bloqueado", async () => {
  const app = aplicacion({}, { bloquearAlmacenamiento: true });
  app.fijarRuta("/docente");
  await app.sesion("docente", "docente-unico");
  await app.render();
  assert.equal(app.html(), "Pantalla /docente");
  assert.deepEqual(app.lecturas.map(item => item.ref.path), ["usuarios/docente-unico"]);
  assert.deepEqual(app.suscripciones, ["usuarios/docente-unico", "gestiones/2026/asignaciones/docente-unico"]);
  app.snapshots.get("usuarios/docente-unico")({ data: () => ({ activo: true, passwordChangeRequired: true }) });
  await app.render();
  assert.match(app.html(), /Clave temporal/);
  await app.sesion(null);
  assert.equal(app.snapshots.size, 0);
  assert.deepEqual(app.errores, []);
});

test("al reutilizar el perfil se comprueban colegio, usuario, origen, actividad y vinculación del alumno", async () => {
  const anterior = colegioActual();
  seleccionarColegio({ id: "rio" });
  try {
    const usuario = { uid: "usuario-rol" };
    const perfil = {
      ref: { path: "colegios/rio/usuarios/usuario-rol" }, metadata: { fromCache: false },
      exists: () => true, data: () => ({ rol: "docente", activo: true })
    };
    assert.equal(await resolveUserRole(usuario, perfil), "docente");
    for (const cambio of [
      { ref: { path: "colegios/valle/usuarios/usuario-rol" } },
      { ref: { path: "colegios/rio/usuarios/otro" } },
      { metadata: { fromCache: true } }, { exists: () => false },
      { data: () => ({ rol: "docente", activo: false }) },
      { data: () => ({ rol: "alumno", activo: true }) }
    ]) await assert.rejects(resolveUserRole(usuario, { ...perfil, ...cambio }));
  } finally { seleccionarColegio(anterior); }
});

test("una clave temporal impide cargar cualquier modulo aunque se cambie la URL", async () => {
  const app = aplicacion();
  await app.sesion("alumno");
  app.snapshots.get("usuarios/alumno")({ data: () => ({ passwordChangeRequired: true }) });
  await app.render();
  assert.match(app.html(), /Clave temporal/);
  await app.navegar("/alumno/boleta");
  assert.match(app.html(), /Clave temporal/);
});

test("en demostracion se entra con clave temporal y el aviso no se repite al navegar", async () => {
  const app = aplicacion();
  app.configurar({ gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: true, modoDemostracion: true });
  await app.sesion("alumno");
  app.snapshots.get("usuarios/alumno")({ data: () => ({ passwordChangeRequired: true }) });
  await app.navegar("/alumno");
  assert.equal(app.html(), "Pantalla /alumno");
  assert.equal(app.recordatorios.length, 1);
  await app.navegar("/alumno/notas");
  assert.equal(app.recordatorios.length, 1);
  await app.sesion(null);
  await app.sesion("alumno");
  app.snapshots.get("usuarios/alumno")({ data: () => ({ passwordChangeRequired: true }) });
  await app.render();
  assert.equal(app.recordatorios.length, 2);
});

test("salir de demostracion restablece el bloqueo sin cambiar la clave pendiente", async () => {
  const app = aplicacion();
  app.configurar({ gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: true, modoDemostracion: true });
  await app.sesion("alumno");
  app.snapshots.get("usuarios/alumno")({ data: () => ({ passwordChangeRequired: true }) });
  await app.navegar("/alumno");
  app.cambiarGestion({ gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: true, modoDemostracion: false });
  await app.render();
  assert.match(app.html(), /Clave temporal/);
});

test("crear el cargador no descarga ningun rol y rechaza roles desconocidos", async () => {
  let llamadas = 0;
  const carga = crearCargaPorRol({ docente: () => { llamadas++; } });
  assert.equal(carga.obtener("docente"), undefined);
  await assert.rejects(carga.cargar("director"), /Rol no disponible/);
  await assert.rejects(carga.cargar("toString"), /Rol no disponible/);
  assert.equal(llamadas, 0);
});

test("las solicitudes simultaneas y la navegacion reutilizan la descarga del rol", async () => {
  const pendiente = diferida();
  let llamadas = 0;
  const carga = crearCargaPorRol({ docente: () => { llamadas++; return pendiente.promesa; } });
  const primera = carga.cargar("docente");
  assert.strictEqual(primera, carga.cargar("docente"));
  const modulo = { rutas: {} };
  pendiente.resolver(modulo);
  assert.strictEqual(await primera, modulo);
  assert.strictEqual(carga.obtener("docente"), modulo);
  assert.strictEqual(await carga.cargar("docente"), modulo);
  assert.equal(llamadas, 1);
});

test("una descarga fallida se puede reintentar", async () => {
  let llamadas = 0;
  const modulo = {};
  const carga = crearCargaPorRol({ alumno: () => {
    if (++llamadas === 1) throw new Error("Sin conexion");
    return modulo;
  } });
  await assert.rejects(carga.cargar("alumno"), /Sin conexion/);
  assert.equal(carga.obtener("alumno"), undefined);
  assert.strictEqual(await carga.cargar("alumno"), modulo);
  assert.equal(llamadas, 2);
});

test("el login y una URL de rol sin sesion no descargan pantallas privadas", async () => {
  const app = aplicacion();
  await app.sesion(null);
  await app.navegar("/docente/notas");
  await app.render();
  assert.equal(app.ruta(), "#/");
  assert.equal(app.html(), "Pantalla login");
  assert.deepEqual(app.descargados, []);
});

for (const rol of roles) {
  test(`la sesion ${rol} descarga solamente su rol y conserva la navegacion`, async () => {
    const app = aplicacion();
    app.fijarRuta(`/${rol}`);
    await app.sesion(rol);
    await app.render();
    await app.navegar(`/${rol}/notas`);
    await app.navegar(`/${rol}`);
    assert.deepEqual(app.descargados, [rol]);
    assert.equal(app.html(), `Pantalla /${rol}`);
    assert.deepEqual(app.desmontados, []);
    assert.deepEqual(app.errores, []);
  });
}

test("una ruta de otro rol no descarga sus modulos", async () => {
  const app = aplicacion();
  app.fijarRuta("/director/notas");
  await app.sesion("docente");
  await app.render();
  assert.equal(app.ruta(), "#/docente");
  assert.deepEqual(app.descargados, ["docente"]);
});

test("el bloqueo de gestion se conserva antes de descargar las pantallas del docente", async () => {
  const app = aplicacion();
  app.configurar({ gestionActivaId: "2026", versionModelo: 0, gestionHabilitada: false });
  app.fijarRuta("/docente/notas");
  await app.sesion("docente");
  await app.render();
  assert.match(app.html(), /Gestion escolar pendiente/);
  assert.deepEqual(app.descargados, []);
});

test("sin gestion habilitada el admin vuelve al inicio, no al modulo de registro", async () => {
  const app = aplicacion();
  app.configurar({ gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: false });
  app.fijarRuta("/admin/notas");
  await app.sesion("admin");
  await app.render();
  assert.equal(app.ruta(), "#/admin");
  assert.equal(app.html(), "Pantalla /admin");
  assert.deepEqual(app.descargados, ["admin"]);
});

test("una URL desconocida vuelve al inicio del rol, no al login", async () => {
  const app = aplicacion();
  app.fijarRuta("/docente/inexistente");
  await app.sesion("docente");
  await app.render();
  assert.equal(app.ruta(), "#/docente");
  await app.render();
  assert.equal(app.html(), "Pantalla /docente");
  assert.deepEqual(app.descargados, ["docente"]);
});

test("cerrar sesion mientras se descarga un rol no restaura su pantalla", async () => {
  const pendiente = diferida();
  const app = aplicacion({ docente: () => pendiente.promesa });
  app.fijarRuta("/docente");
  await app.sesion("docente");
  const renderPendiente = app.render();
  await app.sesion(null);
  await app.navegar("/");
  pendiente.resolver(app.modulos.docente);
  await renderPendiente;
  assert.equal(app.html(), "Pantalla login");
  assert.deepEqual(app.vinculados, []);
});

test("si Firebase cambia de usuario antes del callback no se monta la descarga anterior", async () => {
  const pendiente = diferida();
  const app = aplicacion({ docente: () => pendiente.promesa });
  app.fijarRuta("/docente");
  await app.sesion("docente");
  const anterior = app.render();
  app.cambiarAutenticacion({ uid: "otro" });
  pendiente.resolver(app.modulos.docente);
  await anterior;
  assert.deepEqual(app.vinculados, []);
});

test("la ultima ruta prevalece cuando cambia durante la descarga", async () => {
  const pendiente = diferida();
  const app = aplicacion({ docente: () => pendiente.promesa });
  app.fijarRuta("/docente");
  await app.sesion("docente");
  const anterior = app.render();
  const actual = app.navegar("/docente/notas");
  pendiente.resolver(app.modulos.docente);
  await Promise.all([anterior, actual]);
  assert.equal(app.html(), "Pantalla /docente/notas");
  assert.deepEqual(app.vinculados, ["/docente/notas"]);
  assert.deepEqual(app.descargados, ["docente"]);
});

test("una sesion nueva no puede ser sustituida por la descarga de otra", async () => {
  const pendiente = diferida();
  const app = aplicacion({ docente: () => pendiente.promesa });
  app.fijarRuta("/docente");
  await app.sesion("docente", "anterior");
  const anterior = app.render();
  app.fijarRuta("/alumno");
  await app.sesion("alumno", "nuevo");
  await app.render();
  pendiente.resolver(app.modulos.docente);
  await anterior;
  assert.equal(app.html(), "Pantalla /alumno");
  assert.ok(app.vinculados.every((ruta) => ruta.startsWith("/alumno")));
});

test("el cambio de gestion invalida la pantalla que se estaba descargando", async () => {
  const pendiente = diferida();
  const app = aplicacion({ docente: () => pendiente.promesa });
  app.fijarRuta("/docente");
  await app.sesion("docente");
  const anterior = app.render();
  app.cambiarGestion({ gestionActivaId: "2027", versionModelo: 2, gestionHabilitada: true });
  pendiente.resolver(app.modulos.docente);
  await anterior;
  assert.match(app.html(), /La gestion escolar cambio/);
  assert.deepEqual(app.vinculados, []);
});

test("el cambio de sesion desmonta los listeners del rol anterior", async () => {
  const app = aplicacion();
  app.fijarRuta("/docente");
  await app.sesion("docente");
  await app.render();
  await app.sesion(null);
  await app.navegar("/");
  assert.deepEqual(app.desmontados, ["docente"]);
});

test("el router espera a identificar la modalidad antes de elegir las rutas docentes", async () => {
  const app = aplicacion();
  app.modulos.docente.rutas = {};
  app.modulos.docente.preparar = async () => {
    app.modulos.docente.rutas = { "/docente": () => "Panel cualitativo" };
  };
  app.fijarRuta("/docente");
  await app.sesion("docente");
  await app.render();
  assert.equal(app.html(), "Panel cualitativo");
  assert.deepEqual(app.errores, []);
});

test("cerrar sesion durante la preparacion de modalidad no muestra el panel anterior", async () => {
  const pending = diferida();
  const app = aplicacion();
  app.modulos.docente.preparar = () => pending.promesa;
  app.fijarRuta("/docente");
  await app.sesion("docente");
  const loading = app.render();
  await app.sesion(null);
  await app.navegar("/");
  pending.resolver();
  await loading;
  assert.equal(app.html(), "Pantalla login");
  assert.deepEqual(app.vinculados, []);
});

test("el router muestra reintento sin expulsar al usuario por un error de descarga", async () => {
  let intentos = 0;
  const app = aplicacion({ alumno: (modulo) => {
    if (++intentos === 1) throw new Error("Sin conexion");
    return modulo;
  } });
  app.fijarRuta("/alumno");
  await app.sesion("alumno");
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(app.html(), /data-retry-module/);
  await app.render();
  assert.equal(app.html(), "Pantalla /alumno");
  assert.equal(app.ruta(), "#/alumno");
});

test("deshabilitar un docente cierra su sesion abierta y retira las suscripciones privadas", async () => {
  const app = aplicacion();
  app.fijarRuta("/docente");
  await app.sesion("docente", "docente-a");
  assert.equal(app.snapshots.size, 2);
  app.snapshots.get("usuarios/docente-a")({ exists: () => true, data: () => ({ activo: false }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.html(), "Pantalla login");
  assert.equal(app.snapshots.size, 0);
});

test("la primera lectura de asignacion no reconstruye la pantalla abierta", async () => {
  const app = aplicacion();
  app.fijarRuta("/docente/notas");
  await app.sesion("docente", "docente-a");
  await new Promise((resolve) => setImmediate(resolve));
  const before = app.vinculados.length;
  app.snapshots.get("gestiones/2026/asignaciones/docente-a")({ data: () => ({ trimestres: ["t1"] }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.vinculados.length, before);
  assert.equal(app.html(), "Pantalla /docente/notas");
});

test("los cambios de asignacion actualizan la pantalla sin descargar otro rol", async () => {
  const app = aplicacion();
  let preparations = 0;
  app.modulos.docente.preparar = async () => { preparations++; };
  app.fijarRuta("/docente");
  await app.sesion("docente", "docente-a");
  const before = preparations;
  const callback = app.snapshots.get("gestiones/2026/asignaciones/docente-a");
  callback({ data: () => ({ trimestres: ["t1", "t2", "t3"] }) });
  callback({ data: () => ({ trimestres: ["t1"] }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(preparations, before + 1);
  callback({ data: () => ({ trimestres: ["t1"] }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(preparations, before + 1);
  assert.deepEqual(app.descargados, ["docente"]);
  assert.deepEqual(app.errores, []);
});
