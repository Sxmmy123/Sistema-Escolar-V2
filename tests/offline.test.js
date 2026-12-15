import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { ambito, claveMarca, construirMarca, revisionMarca } from "../src/offline/cola.js";
import { crearGuardadoConPeriodo } from "../src/services/periodosCurso.js";

test("la cola discrimina colegio, cuenta, gestión, alumno y fecha sin persistir fichas ni texto", () => {
  const scope = ambito("alamos", "profe", "2026");
  assert.equal(ambito("", "profe", "2026"), "");
  assert.equal(ambito("alamos", "", "2026"), "");
  const scopes = [scope, ambito("otro", "profe", "2026"), ambito("alamos", "otro", "2026"), ambito("alamos", "profe", "2027")];
  assert.equal(new Set(scopes.map(item => claveMarca(item, "curso", "fecha", "alumno"))).size, 4);
  const payload = {
    student: { id: "est-5", nombre: "Privado", ci: "Privado" },
    course: { id: "cuarto_a", nombre: "Privado" },
    fecha: "2026-09-20", trimestreId: "t2", estado: "atraso", observacion: "Privado"
  };
  const marca = construirMarca(scope, payload, { estado: "falta", observacion: "Privado" });
  assert.doesNotMatch(JSON.stringify(marca), /Privado/);
  assert.equal(marca.id, claveMarca(scope, payload.course.id, payload.fecha, payload.student.id));
  assert.notEqual(marca.id, claveMarca(scope, payload.course.id, payload.fecha, "otro"));
  assert.notEqual(marca.id, claveMarca(scope, payload.course.id, "2026-09-19", payload.student.id));
  assert.throws(() => construirMarca(scope, { ...payload, estado: "no_valido" }));
});

function preparar(data, error) {
  const sourceRef = {}, periodRef = {}, writes = [];
  const guardar = crearGuardadoConPeriodo({
    timestamp: () => 1,
    save: () => assert.fail("No se admite guardado fuera de la transacción"),
    transaction: async (_, run) => {
      if (error) throw error;
      return run({
        get: async ref => ({ exists: () => ref !== sourceRef || Boolean(data), data: () => ref === sourceRef ? data : { asistenciaFecha: "2026-01-01" } }),
        set: (ref, payload, options) => writes.push({ ref, payload, options })
      });
    }
  });
  return { writes, guardar: revisionEsperada => guardar({
    uid: "u", year: "2026", courseId: "cuarto_a", termId: "t2", kind: "asistencia",
    sourceRef, periodRef, payload: { fecha: "2026-09-19", estado: "presente", trimestreId: "t2" },
    revisionEsperada, merge: true
  }) };
}

test("sincronizar una marca nueva no sobrescribe un dato ingresado por otro docente", async () => {
  const { writes, guardar } = preparar({ trimestreId: "t2", estado: "atraso" });
  await assert.rejects(guardar(null), { code: "offline/conflicto", actualizado: "atraso" });
  assert.equal(writes.length, 0);
});

test("la revisión de la asistencia se comprueba dentro de la transacción y preserva observaciones", async () => {
  const registro = { trimestreId: "t2", estado: "atraso", observacion: "Conservar", updatedAt: { seconds: 45, nanoseconds: 50 } };
  const { guardar, writes } = preparar(registro);
  const revision = revisionMarca(registro);
  assert.equal((await guardar(revision)).created, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].options.merge, true);
  assert.equal(Object.hasOwn(writes[0].payload, "observacion"), false);
  registro.updatedAt.nanoseconds++;
  await assert.rejects(guardar(revision), { code: "offline/conflicto" });
  assert.equal(writes.length, 1);
});

test("la sincronización es idempotente y no recurre a escrituras ciegas si faltan permisos", async () => {
  const repetida = preparar({ trimestreId: "t2", estado: "presente" });
  assert.equal((await repetida.guardar(null)).created, false);
  assert.equal(repetida.writes.length, 0);
  const rechazada = preparar(null, Object.assign(new Error("Restringido"), { code: "permission-denied" }));
  await assert.rejects(rechazada.guardar(null), { code: "permission-denied" });
  const nueva = preparar(null);
  assert.equal((await nueva.guardar(null)).created, true);
  assert.equal(nueva.writes.length, 1);
});

test("PWA en subruta sólo intercepta los recursos publicados, nunca documentos o API privados", async () => {
  const script = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
  const origin = "https://example.test", scope = origin + "/Sistema-Escolar-V2/";
  const handlers = {};
  vm.runInNewContext(script, {
    URL, self: { location: { origin }, registration: { scope }, addEventListener: (name, fn) => handlers[name] = fn },
    caches: { open: async () => ({ match: async url => url }) },
    fetch: () => assert.fail("Esta prueba no debe usar la red")
  });
  const request = async (url, mode = "cors", method = "GET") => {
    let answer;
    handlers.fetch({ request: { method, url, mode }, respondWith(res) { answer = res; } });
    return answer;
  };
  assert.equal(await request(scope, "navigate"), scope + "index.html");
  assert.equal(await request(scope + "images/icon-192.png"), scope + "images/icon-192.png");
  assert.equal(await request(scope + "api/colegio"), undefined);
  assert.equal(await request(scope + "images/icon-192.png?key=secreto"), undefined);
  assert.equal(await request(scope + "manifest.json", "cors", "POST"), undefined);
  assert.equal(await request(origin + "/otra-app/", "navigate"), undefined);
  assert.equal(await request("https://firestore.googleapis.com/"), undefined);
});
