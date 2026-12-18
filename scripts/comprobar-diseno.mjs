// Ensayo local de las pantallas privadas. No se incluye en la aplicación publicada.
import assert from "node:assert/strict";
import { muestraMatricula, probarMatricula } from "./comprobar-matricula.mjs";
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
const nombreExtenso = "Unidad Educativa Comunitaria Cerro Azul de San Miguel de los Yungas";
const fixture = `
  import { createElement as h } from "react";
  import { createRoot } from "react-dom/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
  import { Colegios } from "./escuela/Colegios";
  import { borrador } from "./escuela/modelo";
  import { seleccionarColegio } from "./escuela/contexto.js";
  import { applyTheme } from "./ui/theme.js";
  import { vincularMenuLateral } from "./ui/menuLateral.js";
  import { establecerConfiguracion, VERSION_MODELO } from "./services/rutasFirestore.js";
  import { cursosConHorario, periodsForCourse, SUBJECTS } from "./data/catalog.js";
  import { scheduleList } from "./modules/docente/UtilidadesDocente.js";
  import { TRIMESTERS } from "./services/teacherData.js";
  import { AdminDashboard } from "./modules/admin/AdminDashboard.js";
  import { resumenHistorico } from "./services/resumenHistorico.js";
  import { DirectorDashboard } from "./modules/director/DirectorDashboard.js";
  import { DocenteDashboard } from "./modules/docente/DocenteDashboard.js";
  import { AlumnoDashboard } from "./modules/alumno/AlumnoDashboard.js";
  import { createIcons, icons } from "./ui/icons.js";
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, staleTime: Infinity } } });
  const perfiles = [
    { id: "rio", nombre: "Río del Sol", distrito: "Caranavi", turno: "Mañana", color: "#6941b9", escudo: "${escudoVioleta}" },
    { id: "cerro", nombre: "${nombreExtenso}", distrito: "Coroico", turno: "Tarde", color: "#a83764", escudo: "${escudoFrambuesa}", multigrado: true },
    { id: "valle", nombre: "Unidad Educativa Los Jardines del Valle", distrito: "La Paz", turno: "Mañana", color: "#1d4ed8" }
  ];
  const paneles = new Map([["?admin",AdminDashboard],["?director",DirectorDashboard],
    ["?docente",DocenteDashboard],["?alumno",AlumnoDashboard]]);
  const render = paneles.get(location.search);
  if (render) {
    // Renderizar la vista sin montar el enrutador, las suscripciones ni la sesión.
    // Esta función pertenece únicamente a la página local de pruebas.
    window.elegirIdentidadDePrueba = (indice, tema, color) => {
      const perfil=perfiles[indice];
      seleccionarColegio(color?{...perfil,color}:perfil);
      applyTheme(tema);
    };
    window.elegirIdentidadDePrueba(0, "light");
    establecerConfiguracion({ versionModelo: VERSION_MODELO, gestionHabilitada: true });
    const app = document.getElementById("app");
    app.innerHTML = render();
    const ejemplo = {
      "director-dashboard-term":"Trimestre 1", "director-dashboard-updated":"Actualizado a las 08:15",
      "teacher-welcome":"Bienvenida, Andrea Fernández Vargas",
      "teacher-header-courses":"3.º de Primaria", "teacher-status":"Mañana",
      "teacher-courses":"3.º de Primaria",
      "student-name":"María Alejandra Villarroel Quispe", "student-course":"3.º de Primaria",
      "student-attendance-percent":"96 %", "student-missing-count":"0",
      "student-material-count":"0", "student-programmed-count":"0",
      "student-materials":"Sin materiales pendientes.", "student-programmed":"Sin actividades pendientes."
    };
    for(const [campo,texto] of Object.entries(ejemplo)){
      app.querySelectorAll("[data-"+campo+"]").forEach(n => { n.textContent=texto; });
    }
    app.querySelector("[data-student-select-term]")?.setAttribute("aria-pressed","true");
    const trimestres = app.querySelector("[data-teacher-dashboard-trimesters]");
    if (trimestres) {
      trimestres.replaceChildren(...TRIMESTERS.map((trimestre, i) => {
        const boton=document.createElement("button");
        boton.dataset.dashboardTrimester=trimestre.id;
        boton.setAttribute("aria-pressed",String(i===0));
        boton.className="rounded-lg border px-2 py-1 text-xs " + (i===0?"bg-school-green text-white":"bg-white text-slate-600");
        boton.textContent=trimestre.label;
        return boton;
      }));
      const clases=periodsForCourse("tercero_a").filter(p=>!p.recreo);
      for (const [dia, indices] of [["today", [1,0,2]], ["tomorrow", [3,4,7]]]) {
        const filas=indices.map((indice, i) => {
          const materia=SUBJECTS[indice];
          return {cursoId:"tercero_a", materiaId:materia.id, materia:materia.nombre,
            color:materia.color, periodo:clases[i].label, hora:clases[i].hora};
        });
        app.querySelector("[data-teacher-"+dia+"]").innerHTML=scheduleList(filas,"");
      }
    }
    const resumen = {students:24, tasks:3, activities:5, subjects:8, classesToday:3, courses:1};
    for(const nodo of app.querySelectorAll("[data-teacher-count]")){
      nodo.textContent=String(resumen[nodo.dataset.teacherCount] ?? 0);
    }
    const cifras = { students: "186", teachers: "12", schedules: "6/" + cursosConHorario().length };
    for (const nodo of app.querySelectorAll("[data-admin-count]")) {
      nodo.textContent = cifras[nodo.dataset.adminCount];
    }
    app.querySelectorAll("[data-colegios]").forEach(boton => { boton.hidden = false; });
    createIcons({ icons });
    const vida = new AbortController();
    vincularMenuLateral(app.querySelector("[data-sidebar]"), vida.signal);
    window.addEventListener("pagehide", () => vida.abort(), {once:true});
  } else {
    const items=location.search === "?vacio" ? [] : perfiles.map(perfil => ({...borrador(),...perfil}));
    client.setQueryData(["colegios"],{pages:[{items,siguiente:null}],pageParams:[null]});
    client.setQueryData(["archivo","rio"],["2025"]);
    client.setQueryData(["archivo","cerro"],[]);
    client.setQueryData(["archivo","rio","2025"],{...resumenHistorico({anio:"2025",
      matriculas:[{alumnoId:"uno", cursoId:"cuarto_a", estado:"activo", nombre:"Ejemplo académico"}],
      asignaciones:[{id:"docente",cursos:{cuarto_a:{}}}]}),colegioId:"rio"});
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

const matricula = await muestraMatricula(html);

async function comprobar(browser, nombre, viewport) {
  const context = await browser.newContext({ viewport, locale: "es-BO", serviceWorkers: "block",
    isMobile: nombre !== "escritorio", hasTouch: nombre !== "escritorio" });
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
    if (!archivo) return route.fulfill({ contentType: "text/html; charset=utf-8", body: req.url() === base + "?matricula" ? matricula.html : html });
    if (archivo === "matricula.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: matricula.code });
    if (archivo === "muestra.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: code });
    if (!/^[\w./-]+$/.test(archivo) || archivo.includes("..") || extname(archivo) === ".js") {
      errores.push("Recurso inesperado " + archivo);
      return route.abort();
    }
    try { await route.fulfill({ path: fileURLToPath(new URL(archivo, dist)) }); }
    catch { errores.push("Recurso ausente " + archivo); await route.abort(); }
  });
  const page = await context.newPage();
  try {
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
    // Los menús cerrados están intencionalmente fuera de la pantalla. Comprobar
    // únicamente las acciones visibles de la cabecera y del contenido principal.
    const comprobarDistribucion = async etapa => {
      const fallos = await page.evaluate(async () => {
        await document.fonts.ready;
        const errores = [];
        const ancho = document.documentElement.clientWidth;
        for (const zona of document.querySelectorAll("#app > div > header, #app main")) {
          if (!zona.getClientRects().length) continue;
          if (zona.scrollWidth > zona.clientWidth + 2) errores.push(zona.tagName + " con desborde horizontal");
          const controles = [];
          for (const el of zona.querySelectorAll("button, a[href], summary")) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
            const nombre = el.getAttribute("aria-label") || el.innerText.trim().slice(0, 48);
            if (r.left < -1 || r.right > ancho + 1) errores.push(nombre + " fuera del ancho visible");
            for (const otro of controles) {
              if (otro.el.contains(el)) continue;
              const x = Math.min(r.right,otro.r.right) - Math.max(r.left,otro.r.left);
              const y = Math.min(r.bottom,otro.r.bottom) - Math.max(r.top,otro.r.top);
              if (x > 2 && y > 2) errores.push(otro.nombre + " se superpone con " + nombre);
            }
            controles.push({el,r,nombre});
          }
        }
        return errores;
      });
      assert.deepEqual(fallos, [], "Distribución de " + etapa + " en " + nombre + " · " + fallos.join(", "));
    };
    const comprobarPanel = async rol => {
      const panel = page.locator("#app main");
      await panel.waitFor();
      await panel.locator("svg:visible").first().waitFor();
      await comprobarIdentidad(rol, "#6941b9", escudoVioleta);
      await captura(rol);
      await comprobarDistribucion(rol);
      if (rol === "docente" && viewport.width < 640) {
        const grupos = panel.locator("[data-teacher-dashboard-trimesters]");
        const opciones = grupos.locator("button");
        assert.equal(await opciones.count(), 3);
        const medidas = await opciones.evaluateAll(items => items.map(el => el.getBoundingClientRect().width));
        assert.ok(medidas.every(ancho => ancho >= 88), "Cada trimestre necesita espacio para su nombre");
      }
      if (rol === "director") {
        assert.ok(await panel.locator("[data-director-trend-chart] .attendance-empty").isVisible());
        assert.equal(await panel.locator("[data-director-trend-chart] [role='img']").count(), 0);
      }
      const contenido = await panel.innerText();
      const superficie = () => panel.evaluate(el => getComputedStyle(el.parentElement).backgroundColor);
      const clara = await superficie();
      await page.evaluate(() => window.elegirIdentidadDePrueba(1, "light"));
      await comprobarIdentidad(rol, "#a83764", escudoFrambuesa);
      if (rol === "admin" || rol === "docente") await captura(rol + "-nombre-largo");
      await comprobarDistribucion(rol + "-nombre-largo");
      await page.evaluate(() => window.elegirIdentidadDePrueba(1, "dark"));
      await comprobarIdentidad(rol, "#a83764", escudoFrambuesa);
      await page.waitForFunction(fondo => getComputedStyle(document.querySelector("#app main").parentElement)
        .backgroundColor !== fondo, clara);
      await comprobarDistribucion(rol + "-oscuro");
      await page.evaluate(() => window.elegirIdentidadDePrueba(0, "light", "#ffe772"));
      const tonos=await panel.evaluate(el=>{
        const estilos=getComputedStyle(el);
        return ["--school-original","--school-on-original","--school-primary"].map(k=>estilos.getPropertyValue(k).trim());
      });
      assert.equal(tonos[0],"#ffe772");
      assert.equal(tonos[1],"#000000");
      assert.notEqual(tonos[2],tonos[0],"El texto sobre blanco necesita una variante oscura");
      if(rol==="docente"&&nombre==="movil")await captura("docente-amarillo");
      await page.evaluate(() => window.elegirIdentidadDePrueba(0, "dark"));
      await comprobarIdentidad(rol, "#6941b9", escudoVioleta);
      assert.equal(await panel.innerText(), contenido, "El cambio de identidad alteró el panel de " + rol);
      if (rol === "docente") await captura("docente-oscuro");
      if (viewport.width < 1024) {
        const abrir = page.locator('#app [data-action="open-menu"]');
        const menu = page.locator("#app [data-sidebar]");
        await abrir.click();
        assert.equal(await abrir.getAttribute("aria-expanded"), "true");
        assert.ok(await menu.evaluate(n => !n.inert && n.contains(document.activeElement)),
          "El foco debe quedar dentro del menú de " + rol);
        assert.ok(await panel.evaluate(n => n.closest("[inert]") !== null));
        if (rol === "docente" && nombre === "movil") await captura("menu-docente");
        await page.keyboard.press("Escape");
        assert.equal(await abrir.getAttribute("aria-expanded"), "false");
        assert.ok(await abrir.evaluate(n => document.activeElement === n),
          "Escape debe devolver el foco al botón del menú de " + rol);
        assert.ok(await panel.evaluate(n => n.closest("[inert]") === null));
      }
    };
    const titulo = page.getByRole("heading", { name: "Mis colegios", exact: true });
    await page.goto(base + "?vacio");
    await titulo.waitFor();
    assert.equal(await page.getByText("Río del Sol").count(), 0);
    await captura("vacio");
    await page.goto(base + "?perfiles");
    await titulo.waitFor();
    await page.getByText("Río del Sol", { exact: true }).waitFor();
    await page.getByText(nombreExtenso, { exact: true }).waitFor();
    await captura("colegios");
    await page.getByRole("button",{name:"Historial de Río del Sol",exact:true}).click();
    await page.getByText("Solo lectura",{exact:true}).waitFor();
    const archivo=page.getByLabel("Consultar gestión");
    assert.equal(await archivo.inputValue(),"");
    await archivo.selectOption("2025");
    await page.getByRole("heading",{name:"Resumen de 2025"}).waitFor();
    await page.getByText("Boletines individuales",{exact:true}).click();
    await page.getByText("Ejemplo académico",{exact:true}).waitFor();
    await captura("historial");
    for (const [accion,tipo] of [[/^Resumen PDF$/,"resumen"],[/^Boletines PDF de/,"boletines"],[/^Boletín de Ejemplo/,"boletin"]]) {
      const pendiente=page.waitForEvent("download");
      await page.getByRole("button",{name:accion}).click();
      const pdf=await pendiente;
      assert.ok(pdf.suggestedFilename().startsWith(tipo+"-rio-2025"));
      assert.equal((await readFile(await pdf.path())).subarray(0,8).toString(),"%PDF-1.4");
    }
    await page.getByRole("button",{name:"Mis colegios",exact:true}).click();
    await page.getByRole("button",{name:"Historial de "+nombreExtenso,exact:true}).click();
    await page.getByText("Aún no hay gestiones anteriores",{exact:true}).waitFor();
    await captura("sin-historial");
    await page.getByRole("button",{name:"Mis colegios",exact:true}).click();
    await titulo.waitFor();
    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await captura("lista");
    const buscador = page.getByRole("searchbox");
    await buscador.fill("Coroico");
    await page.getByText("Río del Sol", { exact: true }).waitFor({state:"hidden"});
    await page.getByText(nombreExtenso, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Borrar búsqueda", exact: true }).click();
    assert.equal(await buscador.inputValue(), "");
    await buscador.fill("rio");
    await page.getByText(nombreExtenso, { exact: true }).waitFor({state:"hidden"});
    await page.getByText("Río del Sol", { exact: true }).waitFor();
    await buscador.press("Escape");
    assert.equal(await buscador.inputValue(), "");
    await page.getByText(nombreExtenso, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Nuevo colegio", exact: true }).click();
    await page.getByRole("heading", { name: "Nuevo colegio", exact: true }).waitFor();
    await page.getByLabel(/Nombre (de la unidad educativa|del colegio)/i).fill("Escuela del Bosque");
    await page.getByText("Código interno · escuela-del-bosque", {exact:true}).waitFor();
    const guardar = page.getByRole("button", { name: "Guardar y abrir", exact: true });
    if (nombre === "movil") {
      const visible = await guardar.evaluate(b => {
        const r=b.getBoundingClientRect();
        return r.top>=0 && r.bottom<=window.innerHeight;
      });
      assert.ok(visible,"Guardar debe estar al alcance sin desplazar el formulario");
    }
    await captura("editor");
    await page.getByRole("button", { name: "Identidad", exact: true }).click();
    const paleta=page.getByRole("group",{name:"Paleta institucional"});
    assert.equal(await paleta.locator("button").count(),48);
    const hex=page.getByLabel("Código hexadecimal",{exact:true});
    const libre=page.getByLabel("Elegir color personalizado",{exact:true});
    const violeta=paleta.getByRole("button",{name:"Violeta",exact:true});
    await violeta.evaluate(el=>el.scrollIntoView({block:"center"}));
    await violeta.click();
    await page.keyboard.press("ArrowRight");
    assert.equal(await hex.inputValue(),"a83764");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await colorDe("form.editor"), "#6941b9");
    await hex.fill("#FFE772");
    assert.equal(await libre.inputValue(),"#ffe772");
    assert.equal(await guardar.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 231, 114)");
    assert.equal(await guardar.evaluate(el=>getComputedStyle(el).color),"rgb(0, 0, 0)");
    await captura("color-personal");
    await hex.fill("ZZ12");
    await guardar.click();
    await page.locator("#error-color").waitFor();
    assert.equal(await hex.getAttribute("aria-invalid"),"true");
    assert.equal(await libre.inputValue(),"#ffe772");
    await libre.fill("#486157");
    assert.equal(await hex.inputValue(),"486157");
    assert.equal(await colorDe("form.editor"),"#486157");
    const azul=paleta.getByRole("button",{name:"Azul",exact:true});
    await azul.evaluate(el=>el.scrollIntoView({block:"center"}));
    await azul.click();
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

    const cancelar = page.getByRole("button", {name:"Cancelar", exact:true});
    const dialogo = page.getByRole("dialog");
    await cancelar.click();
    await dialogo.getByRole("button", {name:"Seguir editando", exact:true}).click();
    await dialogo.waitFor({state:"hidden"});
    assert.equal(await periodos.count(), 16, "Continuar la edición debe conservar el formulario");
    await cancelar.click();
    await dialogo.getByRole("button", {name:"Descartar cambios", exact:true}).click();
    await titulo.waitFor();
    await page.getByText("Río del Sol", { exact: true }).waitFor();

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
    assert.equal(await panel.locator(".year-picker,[data-iniciar-gestion],[data-seleccionar-gestion]").count(),0);
    assert.match(await panel.locator("[data-admin-gestion] .school-year").innerText(),/Gestión 20[0-9]{2}/);
    await comprobarPanel("admin");
    for(const rol of ["director","docente","alumno"]) {
      await page.goto(base + "?" + rol);
      await comprobarPanel(rol);
    }
    await probarMatricula(page,base,captura);
    assert.deepEqual(errores, []);
    console.log("Diseño en " + nombre + " verificado sin conexiones externas.");
  } catch (error) {
    await page.screenshot({path: join(RUNNER_TEMP, "diseno-error-" + nombre + ".png"),
      fullPage: true, animations: "disabled", timeout: 5000}).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await comprobar(browser, "escritorio", { width: 1366, height: 768 });
  await comprobar(browser, "movil", { width: 390, height: 844 });
  await comprobar(browser, "tableta", { width: 820, height: 1180 });
  await comprobar(browser, "compacto", { width: 360, height: 740 });
} finally { await browser.close(); }

// Comprueba también la navegación del catálogo en equipos grandes y en móvil.
await import("./estres-interfaz.mjs");
