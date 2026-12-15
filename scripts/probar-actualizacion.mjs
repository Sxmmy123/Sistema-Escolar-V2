import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";

const { chromium } = createRequire(join(process.env.PLAYWRIGHT_PATH, "package.json"))("playwright-core");
const prefix = "/Sistema-Escolar-V2/";
const chunk = "assets/docente-abc12345.js";
const oldWorker = `
  const scope = self.registration.scope;
  const name = "escolar-v2:" + scope + ":legacy";
  const index = scope + "index.html";
  const chunk = scope + "${chunk}";
  self.oninstall = e => e.waitUntil(caches.open(name).then(c => c.addAll([index, chunk])));
  self.onactivate = e => e.waitUntil(self.clients.claim());
  self.onfetch = e => {
    const { origin, pathname } = new URL(e.request.url);
    const key = origin + pathname;
    if ([scope, index, chunk].includes(key)) {
      e.respondWith(caches.open(name).then(c => c.match(key === chunk ? chunk : index)));
    }
  };
`;
const types = {
  ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp"
};
let upgraded = false, offline = false;
const server = createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  const {pathname, search} = new URL(req.url, "http://127.0.0.1");
  const path = pathname.slice(prefix.length) || "index.html";
  if (!pathname.startsWith(prefix) || !/^[\w./-]+$/.test(path) || path.includes("..")) return res.writeHead(404).end();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", (types[extname(path)] || "application/octet-stream") + "; charset=utf-8");
  res.setHeader("Content-Security-Policy", "connect-src 'self'");
  // Simular una copia antigua de la URL original incluso durante la actualización.
  if (path === "service-worker.js" && !search) return res.end(oldWorker);
  if (!upgraded) {
    if (path === chunk) return res.end("export const version = 'legacy';");
    return res.end("<!doctype html><label>Código del colegio<input></label><button>Administración de colegios</button>");
  }
  try { res.end(await readFile(new URL("../dist/" + path, import.meta.url))); }
  catch { res.writeHead(404).end(); }
});

async function login(page) {
  await page.getByLabel("Usuario", {exact:true}).waitFor();
  assert.ok(await page.getByLabel("Contraseña", {exact:true}).isVisible());
  assert.equal(await page.locator("input").count(), 2);
  assert.doesNotMatch(await page.locator("body").innerText(), /Código del colegio|Administración de colegios/i);
}

const browser = await chromium.launch({channel:"chrome", headless:true});
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + prefix;
  const context = await browser.newContext();
  context.setDefaultTimeout(20000);
  const teacher = await context.newPage();
  await teacher.goto(base + "#/docente");
  await teacher.evaluate(() => navigator.serviceWorker.register("./service-worker.js", {updateViaCache:"none"}).then(() => true));
  await teacher.waitForFunction(() => !!navigator.serviceWorker.controller);
  const entry = await context.newPage();
  const previous = await entry.goto(base + "?version=nueva");
  assert.ok(previous.fromServiceWorker());
  assert.ok(await entry.getByLabel("Código del colegio").isVisible());
  await teacher.evaluate(() => {
    document.body.innerHTML = "<main>Asistencia pendiente</main>";
    const old = navigator.serviceWorker.controller;
    navigator.serviceWorker.oncontrollerchange = () => {
      const current = navigator.serviceWorker.controller;
      window.actualizada = !!current && current.scriptURL !== old.scriptURL;
    };
  });

  upgraded = true;
  await entry.goto(base + "ingreso.html", {waitUntil:"commit"});
  // controllerchange puede ocurrir mientras el evento activate todavía
  // está retirando la portada anterior. Esperar a que termine waitUntil.
  await teacher.waitForFunction(() => {
    const worker = navigator.serviceWorker.controller;
    return window.actualizada && worker?.state === "activated" &&
      new URL(worker.scriptURL).searchParams.get("ingreso") === "2";
  }, null, {polling:100});
  await login(entry);
  const previousFiles = await teacher.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const old = await caches.open("escolar-v2:" + registration.scope + ":legacy");
    return (await old.keys()).map(item => new URL(item.url).pathname);
  });
  assert.deepEqual(previousFiles, [prefix + chunk], "La versión anterior solo debe conservar el módulo del aula.");
  const root = await context.newPage();
  await root.goto(base);
  await login(root);
  console.log("Ingreso unificado y cambio de controlador con la pestaña docente abierta.");

  offline = true;
  await context.setOffline(true);
  const saved = await root.reload();
  assert.ok(saved.fromServiceWorker());
  await login(root);
  assert.equal(teacher.url(), base + "#/docente");
  assert.equal(await teacher.locator("main").innerText(), "Asistencia pendiente");
  assert.equal(await teacher.evaluate(async path => (await import(new URL(path, location.href).href)).version, chunk), "legacy");
  console.log("Portada actual sin red y sesión visual del docente conservada.");
} finally {
  await browser.close();
  server.close();
}
