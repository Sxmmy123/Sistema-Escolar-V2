import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

// Prueba pública posterior al despliegue. Ningún caso rellena ni envía el formulario.
const base = "https://sxmmy123.github.io/Sistema-Escolar-V2/";
assert.equal(process.argv[2], base, "Comprueba la URL de Pages del proyecto.");
const { PLAYWRIGHT_PATH, RUNNER_TEMP } = process.env;
assert.ok(PLAYWRIGHT_PATH && isAbsolute(PLAYWRIGHT_PATH), "Falta la instalación aislada de Playwright.");
const { chromium } = createRequire(join(PLAYWRIGHT_PATH, "package.json"))("playwright-core");
const screens = [
  { name: "escritorio", viewport: { width: 1366, height: 768 } },
  { name: "movil", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
];
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function check(path, {name, ...options}) {
  const label = (path ? "ingreso" : "inicio") + "-" + name;
  const context = await browser.newContext({ ...options, locale: "es-BO" });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  try {
    const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
    assert.equal(response?.status(), 200, "Respuesta de Pages");
    await page.locator("form").first().waitFor({ state: "visible" });
    assert.equal(await page.locator("form").count(), 1, "Se esperaba un único formulario.");
    assert.equal(await page.locator("input, select, textarea").count(), 2, "Se esperaban dos campos.");
    for (const [title, type] of [["Usuario", "text"], ["Contraseña", "password"]]) {
      const field = page.getByLabel(title, { exact: true });
      assert.ok(await field.isVisible(), "Falta el campo " + title);
      assert.equal(await field.getAttribute("type"), type);
    }
    assert.ok(await page.getByRole("button", {name: "Ingresar", exact: true}).isVisible(), "Falta Ingresar.");
    assert.doesNotMatch(await page.locator("body").innerText(), /c[oó]digo (?:del? )?colegio|administra(?:dor|ci[oó]n)/i);
    assert.equal(await page.getByRole("button", {name: /administra/i}).count(), 0, "Hay un selector de administración.");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      "La página se desborda horizontalmente.");
    console.log(label, "OK · Usuario y Contraseña");
  } finally {
    if (RUNNER_TEMP) {
      await page.screenshot({path: join(RUNNER_TEMP, "login-" + label + ".png"), fullPage: true, timeout: 5000})
        .catch(() => console.warn(label, "captura no disponible"));
    }
    await context.close();
  }
}

try {
  let pending = ["", "ingreso.html"].flatMap(path => screens.map(screen => ({path, screen})));
  for (let attempt = 1; pending.length && attempt <= 8; attempt++) {
    if (attempt > 1) await pause(10000);
    const checks = await Promise.allSettled(pending.map(({path,screen}) => check(path,screen)));
    pending = pending.filter(({path,screen}, index) => {
      const result = checks[index];
      if (result.status === "fulfilled") return false;
      const reason = String(result.reason?.message || result.reason).split("\n")[0].slice(0, 130);
      console.warn("Intento", attempt, path || "inicio", screen.name, reason);
      return true;
    });
  }
  assert.equal(pending.length, 0, "Pages aún no sirve el formulario unificado en todas las vistas.");
} finally {
  await browser.close();
}
