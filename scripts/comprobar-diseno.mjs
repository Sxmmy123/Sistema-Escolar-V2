// Ensayo local de las pantallas privadas. No se incluye en la aplicación publicada.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, normalizePath } from "vite";

const { PLAYWRIGHT_PATH, RUNNER_TEMP } = process.env;
assert.ok(PLAYWRIGHT_PATH && isAbsolute(PLAYWRIGHT_PATH) && RUNNER_TEMP,
  "Define PLAYWRIGHT_PATH y RUNNER_TEMP para comprobar el diseño.");
const { chromium } = createRequire(join(PLAYWRIGHT_PATH, "package.json"))("playwright-core");
const base = "http://127.0.0.1/Sistema-Escolar-V2/";
const dist = new URL("../dist/", import.meta.url);

// Escudos PNG de 32 × 32. No dependen de archivos públicos ni de una cuenta.
const escudoVioleta = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAg0lEQVR4nO3QWw6AIAxEUbbmclwiq9NfQkrpY0qq6SR8ibkntFb72u6rP9w5HoSDvEEXKDq+RRRgvjhOG+H+NQGoae8VoAD5ATMiAsDGUwBGBBogilMvsYpIvpniFMB71AAkwhRHIVzxFAAPAhK3IqBxLSIkLkWExneII/EV4mj8V3sBG/3cYN1KQEQAAAAASUVORK5CYII=";
const escudoFrambuesa = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAg0lEQVR4nO3QWw6AIAxEUXblhlwcu9RfQkrpY0qq6SR8ibkntFb72vp1P9w5HoSDvEEXKDq+RRRgvjhOG+H+NQGoae8VoAD5ATMiAsDGUwBGBBogilMvsYpIvpniFMB71AAkwhRHIVzxFAAPAhK3IqBxLSIkLkWExneII/EV4mj8V3sBQK+vIF+teZ4AAAAASUVORK5CYII=";

// Montar los componentes reales con datos precargados. La entrada existe solo en memoria.
const fixture = `
  import { createElement as h } from "react";
  import { createRoot } from "react-dom/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
  import { Colegios } from "./escuela/Colegios";
  import { borrador } from "./escuela/modelo";
  import { seleccionarColegio } from "./escuela/contexto.js";
  import { applyTheme } from "./ui/theme.js";
  import { establecerConfiguracion, VERSION_MODELO } from "./services/rutasFirestore.js";
  import { cursosConHorario } from "./data/catalog.js";
  import { AdminDashboard } from "./modules/admin/AdminDashboard.js";
  import { DirectorDashboard } from "./modules/director/DirectorDashboard.js";
  import { DocenteDashboard } from "./modules/docente/DocenteDashboard.js";
  import { AlumnoDashboard } from "./modules/alumno/AlumnoDashboard.js";
  import { createIcons, icons } from "./ui/icons.js";
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, staleTime: Infinity } } });
  const perfiles = [
    { id: "rio", nombre: "Río del Sol", distrito: "Caranavi", turno: "Mañana", color: "#6941b9", escudo: "${escudoVioleta}" },
    { id: "cerro", nombre: "Cerro Azul", distrito: "Coroico", turno: "Tarde", color: "#a83764", escudo: "${escudoFrambuesa}", multigrado: true },
    { id: "valle", nombre: "Unidad Educativa Los Jardines del Valle", distrito: "La Paz", turno: "Mañana", color: "#1d4ed8" }
  ];
  const paneles = new Map([["?admin",AdminDashboard],["?director",DirectorDashboard],
    ["?docente",DocenteDashboard],["?alumno",AlumnoDashboard]]);
  const render = paneles.get(location.search);
  if (render) {
    // Renderizar la vista sin montar el enrutador, las suscripciones ni la sesión.
    // Esta función pertenece únicamente a la página local de pruebas.
    window.elegirIdentidadDePrueba = (indice, tema) => {
      seleccionarColegio(perfiles[indice]);
      applyTheme(tema);
    };
    window.elegirIdentidadDePrueba(0, "light");
    establecerConfiguracion({ versionModelo: VERSION_MODELO, gestionHabilitada: true });
    const app = document.getElementById("app");
    app.innerHTML = render();
    const ejemplo = {
      "teacher-header-courses":"3.º de Primaria", "teacher-status":"Mañana",
      "student-name":"Estudiante de prueba", "student-course":"3.º de Primaria",
      "student-material-count":"0", "student-programmed-count":"0",
      "student-materials":"Sin materiales pendientes.", "student-programmed":"Sin actividades pendientes."
    };
    for(const [campo,texto] of Object.entries(ejemplo)){
      app.querySelectorAll("[data-"+campo+"]").forEach(n => { n.textContent=texto; });
    }
    const resumen = {students:24, tasks:3, activities:5, subjects:8, classesToday:6};
    for(const nodo of app.querySelectorAll("[data-teacher-count]")){
      nodo.textContent=String(resumen[nodo.dataset.teacherCount] ?? 0);
    }
    const cifras = { students: "186", teachers: "12", schedules: "6/" + cursosConHorario().length };
    for (const nodo of app.querySelectorAll("[data-admin-count]")) {
      nodo.textContent = cifras[nodo.dataset.adminCount];
    }
    app.querySelectorAll("[data-colegios]").forEach(boton => { boton.hidden = false; });
    createIcons({ icons });
  } else {
    client.setQueryData(["colegios"], location.search === "?vacio" ? [] :
      perfiles.map(perfil => ({ ...borrador(), ...perfil })));
    createRoot(document.getElementById("portal")).render(
      h(QueryClientProvider, { client }, h(Colegios, { salir: () => {} })));
  }
`;
const input = normalizePath(fileURLToPath(new URL("../src/entrada.tsx", import.meta.url)));
const result = await build({
  configFile: false, publicDir: false, base: "./", logLevel: "warn",
  plugins: [{ name: "colegios-ficticios", enforce: "pre", load: id => id === input ? fixture : null }],
  build: { write: false, rollupOptions: { input, output: { inlineDynamicImports: true } } }
});
const code = result.output.find(item => item.type === "chunk" && item.isEntry)?.code;
assert.ok(code?.includes("Cerro Azul"), "No se cargó el catálogo ficticio.");
const original = await readFile(new URL("index.html", dist), "utf8");
const html = original.replace(/<script type="module"[^>]*><\/script>/, '<script type="module" src="./muestra.js"></script>')
  .replace(/<link rel="modulepreload"[^>]*>/g, "");
assert.ok(html.includes("./muestra.js") && html.includes('rel="stylesheet"'));

async function comprobar(browser, nombre, viewport) {
  const context = await browser.newContext({ viewport, locale: "es-BO", serviceWorkers: "block",
    isMobile: nombre === "movil", hasTouch: nombre === "movil" });
  const errores = [];
  // Solo servir documentos y recursos estáticos locales. No hay servidor ni salida a Internet.
  await context.routeWebSocket("**/*", ws => { errores.push("WebSocket"); return ws.close(); });
  await context.route("**/*", async route => {
    const req = route.request();
    const ruta = req.url().split("?")[0];
    const archivo = ruta.slice(base.length);
    const tipo = req.resourceType();
    if (!ruta.startsWith(base) || req.method() !== "GET" || ["fetch", "xhr", "eventsource"].includes(tipo)) {
      errores.push("Solicitud bloqueada " + tipo);
      return route.abort();
    }
    if (!archivo) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    if (archivo === "muestra.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: code });
    if (!/^[\w./-]+$/.test(archivo) || archivo.includes("..") || extname(archivo) === ".js") {
      errores.push("Recurso inesperado " + archivo);
      return route.abort();
    }
    try { await route.fulfill({ path: fileURLToPath(new URL(archivo, dist)) }); }
    catch { errores.push("Recurso ausente " + archivo); await route.abort(); }
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errores.push(error.message));
    const captura = async etapa => {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({ path: join(RUNNER_TEMP, "diseno-" + etapa + "-" + nombre + ".png"),
        fullPage: true, animations: "disabled" });
      const exceso = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(exceso <= 1, etapa + " en " + nombre + " excede la pantalla en " + exceso + " px");
      assert.deepEqual(errores, []);
    };
    const colorDe = selector => page.locator(selector).evaluate(
      el => getComputedStyle(el).getPropertyValue("--school-primary").trim().toLowerCase()
    );
    const comprobarIdentidad = async (rol, color, escudo) => {
      assert.equal(await colorDe("html"), color, rol + " no actualizó el color de la página");
      assert.equal(await colorDe("#app main"), color, rol + " no heredó el color del colegio");
      const imagenes = page.locator("#app img[data-escudo-colegio]");
      const logos = await imagenes.evaluateAll(async items => Promise.all(items.map(async img => {
        await img.decode();
        const r = img.getBoundingClientRect();
        return { src: img.getAttribute("src"), ancho: img.naturalWidth,
          visible: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth };
      })));
      assert.ok(logos.some(logo => logo.visible), "Falta un escudo visible en " + rol);
      assert.ok(logos.every(logo => logo.src === escudo && logo.ancho === 32),
        "Alguna cabecera de " + rol + " conserva otro escudo");
    };
    const comprobarPanel = async rol => {
      const panel = page.locator("#app main");
      await panel.waitFor();
      await panel.locator("svg:visible").first().waitFor();
      await comprobarIdentidad(rol, "#6941b9", escudoVioleta);
      await captura(rol);
      const contenido = await panel.innerText();
      const superficie = () => panel.evaluate(el => getComputedStyle(el.parentElement).backgroundColor);
      const clara = await superficie();
      await page.evaluate(() => window.elegirIdentidadDePrueba(1, "light"));
      await comprobarIdentidad(rol, "#a83764", escudoFrambuesa);
      await page.evaluate(() => window.elegirIdentidadDePrueba(1, "dark"));
      await comprobarIdentidad(rol, "#a83764", escudoFrambuesa);
      await page.waitForFunction(fondo => getComputedStyle(document.querySelector("#app main").parentElement)
        .backgroundColor !== fondo, clara);
      await page.evaluate(() => window.elegirIdentidadDePrueba(0, "dark"));
      await comprobarIdentidad(rol, "#6941b9", escudoVioleta);
      assert.equal(await panel.innerText(), contenido, "El cambio de identidad alteró el panel de " + rol);
      if (rol === "docente") await captura("docente-oscuro");
    };
    const titulo = page.getByRole("heading", { name: "Mis colegios", exact: true });
    await page.goto(base + "?vacio");
    await titulo.waitFor();
    assert.equal(await page.getByText("Río del Sol").count(), 0);
    await captura("vacio");
    await page.goto(base + "?perfiles");
    await titulo.waitFor();
    await page.getByText("Río del Sol", { exact: true }).waitFor();
    await page.getByText("Cerro Azul", { exact: true }).waitFor();
    await captura("colegios");
    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await captura("lista");
    await page.getByRole("searchbox").fill("Coroico");
    await page.getByText("Río del Sol", { exact: true }).waitFor({state:"hidden"});
    await page.getByText("Cerro Azul", { exact: true }).waitFor();
    await page.getByRole("searchbox").fill("");
    await page.getByRole("button", { name: "Nuevo colegio", exact: true }).click();
    await page.getByRole("heading", { name: "Nuevo colegio", exact: true }).waitFor();
    await page.getByLabel(/Nombre (de la unidad educativa|del colegio)/i).fill("Escuela del Bosque");
    await page.getByText("Código interno · escuela-del-bosque", {exact:true}).waitFor();
    const guardar = page.getByRole("button", { name: "Guardar y elegir gestión", exact: true });
    if (nombre === "movil") {
      const visible = await guardar.evaluate(b => {
        const r=b.getBoundingClientRect();
        return r.top>=0 && r.bottom<=window.innerHeight;
      });
      assert.ok(visible,"Guardar debe estar al alcance sin desplazar el formulario");
    }
    await captura("editor");
    await page.getByRole("button", { name: "Identidad", exact: true }).click();
    await page.getByRole("button", { name: "Violeta", exact: true }).click();
    assert.equal(await colorDe("form.editor"), "#6941b9");
    await page.getByRole("button", { name: "Azul", exact: true }).click();
    assert.equal(await colorDe("form.editor"), "#1d4ed8");
    await captura("identidad");
    await page.getByRole("button", { name: /Horarios/i }).click();
    const periodos = page.locator('input[type="time"]:visible');
    await periodos.first().waitFor();
    assert.equal(await periodos.count(), 16, "Faltan horas de inicio o fin en Primaria.");
    await captura("horarios");
    await periodos.nth(2).fill(await periodos.first().inputValue());
    await page.getByRole("button", { name: "Datos", exact: true }).click();
    await guardar.click();
    await page.getByRole("alert").waitFor();
    await page.locator('input[name="inicio-1"][aria-invalid="true"]:focus').waitFor();
    await captura("correccion");
    await page.getByRole("button", { name: "Restaurar horas de este nivel", exact: true }).click();
    await page.getByRole("alert").waitFor({state:"hidden"});
    await page.getByRole("button", { name: "1 recreo", exact: true }).click();
    assert.equal(await periodos.count(), 14);
    const posicion = page.getByLabel("Recreo después de", {exact:true});
    await posicion.selectOption("4");
    assert.equal(await posicion.inputValue(), "4");
    assert.equal(await periodos.count(), 14);
    assert.equal(await page.locator("#seccion-horarios .hours strong").nth(4).innerText(), "Recreo");
    await captura("recreo-unico");
    await page.getByRole("button", { name: "2 recreos", exact: true }).click();
    assert.equal(await periodos.count(), 16);

    await page.goto(base + "?admin");
    const panel = page.locator("#app main");
    await panel.waitFor();
    assert.ok((await panel.innerText()).includes("Río del Sol"));
    assert.equal(await panel.locator('[data-admin-count="students"]').innerText(), "186");
    assert.equal(await panel.locator('[data-admin-count="teachers"]').innerText(), "12");
    assert.equal(await panel.locator('[data-admin-count="schedules"]').innerText(), "6/8");
    for (const ruta of ["alumnos", "docentes", "horarios"]) {
      assert.ok(await panel.locator('a[href="#/admin/' + ruta + '"] svg:visible').count() > 0,
        "Falta un acceso con icono a " + ruta);
    }
    await comprobarPanel("admin");
    for(const rol of ["director","docente","alumno"]) {
      await page.goto(base + "?" + rol);
      await comprobarPanel(rol);
    }
    console.log("Diseño en " + nombre + " verificado sin conexiones externas.");
  } finally { await context.close(); }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await comprobar(browser, "escritorio", { width: 1366, height: 768 });
  await comprobar(browser, "movil", { width: 390, height: 844 });
} finally { await browser.close(); }
