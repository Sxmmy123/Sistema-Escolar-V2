import assert from "node:assert/strict";
import test from "node:test";
import { gestionDelCalendario } from "../src/services/fechaEscolar.js";
import { renderGestionEscolar } from "../src/modules/admin/GestionEscolarAdmin.js";

const actual2026 = new Date("2026-10-06T16:00:00Z");
const configurada = { gestionActivaId: "2026", versionModelo: 2, gestionHabilitada: true };

test("el panel de ambos administradores muestra el año vigente sin selector", () => {
  for (const general of [true, false]) {
    const html = renderGestionEscolar(configurada, actual2026, general);
    assert.match(html, /Gestión 2026/);
    assert.doesNotMatch(html, /Cambiar año|<select|<input|no está disponible|data-iniciar-gestion/);
  }
});

test("una gestión guardada desactualizada nunca habilita el panel ni ofrece reactivación", () => {
  for (const id of ["2025","2027"]) {
    const html = renderGestionEscolar({ ...configurada, gestionActivaId: id }, actual2026, false);
    assert.match(html, /gestión 2026 aún no está disponible/);
    assert.doesNotMatch(html, /2025|2027|<select|<button|<input/);
  }
});

test("el cambio de año se produce a medianoche en Bolivia", () => {
  const antes = new Date("2027-01-01T03:59:59Z");
  const despues = new Date("2027-01-01T04:00:00Z");
  assert.equal(gestionDelCalendario(antes), "2026");
  assert.equal(gestionDelCalendario(despues), "2027");
  assert.doesNotMatch(renderGestionEscolar(configurada, antes, true), /no está disponible/);
  assert.match(renderGestionEscolar(configurada, despues, true), /gestión 2027 aún no está disponible/);
});
