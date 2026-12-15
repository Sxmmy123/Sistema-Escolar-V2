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

// Montar los componentes reales con datos precargados. La entrada existe solo en memoria.
const fixture = `
  import { createElement as h } from "react";
  import { createRoot } from "react-dom/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
  import { Colegios } from "./escuela/Colegios";
  import { borrador } from "./escuela/modelo";
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, staleTime: Infinity } } });
  const perfiles = [
    { id: "rio", nombre: "Río del Sol", distrito: "Caranavi", turno: "Mañana", color: "#1d4ed8" },
    { id: "cerro", nombre: "Cerro Azul", distrito: "Coroico", turno: "Tarde", color: "#0f766e", multigrado: true },
    { id: "valle", nombre: "Unidad Educativa Los Jardines del Valle", distrito: "La Paz", turno: "Mañana", color: "#6941b9" }
  ];
  client.setQueryData(["colegios"], location.search === "?vacio" ? [] :
    perfiles.map(perfil => ({ ...borrador(), ...perfil })));
  createRoot(document.getElementById("portal")).render(
    h(QueryClientProvider, { client }, h(Colegios, { salir: () => {} })));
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
    await captura("editor");
    console.log("Diseño en " + nombre + " verificado sin conexiones externas.");
  } finally { await context.close(); }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await comprobar(browser, "escritorio", { width: 1366, height: 768 });
  await comprobar(browser, "movil", { width: 390, height: 844 });
} finally { await browser.close(); }
