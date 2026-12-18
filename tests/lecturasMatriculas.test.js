import assert from "node:assert/strict";
import test from "node:test";
import { collection, documentId, query, queryEqual, where } from "firebase/firestore";
import { firestore } from "../src/firebase/client.js";
import { colegioActual, seleccionarColegio } from "../src/escuela/contexto.js";
import { establecerConfiguracion } from "../src/services/rutasFirestore.js";
import { limpiarDatosPrivados } from "../src/services/cachePrivada.js";
import { alumnoConMatricula, listarAlumnosMatriculados } from "../src/services/matriculas.js";

const escuela = { id: "pruebas-listas", nombre: "Colegio de pruebas" };
seleccionarColegio(escuela);
establecerConfiguracion({ gestionActivaId: "2027", versionModelo: 2 });
const registro = collection(firestore, "colegios", escuela.id, "alumnos");
const matriculas = collection(firestore, "colegios", escuela.id, "gestiones", "2027", "matriculas");
const item = (id, data) => ({ id, data: () => data, exists: () => data != null });
const matricula = (id, n = 1, cambios = {}) => item(id, {
  alumnoId: id, cursoId: "cuarto_a", numeroAgregacion: n, estado: "activo", ...cambios
});

test("500 matrículas consultan solo sus fichas en 17 lotes acotados y mantienen el orden", async () => {
  const docs = Array.from({ length: 500 }, (_, i) => matricula("id-" + i, 500 - i));
  let pedidos = 0, pendientes = 0, maximo = 0;
  const lista = await listarAlumnosMatriculados("cuarto_a", {
    soloActivos: true,
    read: async ref => {
      const turno = pedidos++;
      if (!turno) {
        const esperada = query(matriculas, where("cursoId", "==", "cuarto_a"), where("estado", "==", "activo"));
        assert.ok(queryEqual(ref, esperada));
        return { docs };
      }
      const ids = docs.slice((turno - 1) * 30, turno * 30).map(m => m.id);
      assert.ok(queryEqual(ref, query(registro, where(documentId(), "in", ids))));
      maximo = Math.max(maximo, ++pendientes);
      await Promise.resolve();
      pendientes--;
      return { docs: ids.reverse().map(id => item(id, { nombre: "Alumno " + id })) };
    },
    readOne: () => assert.fail("No leer una vez por alumno")
  });
  assert.equal(pedidos, 18);
  assert.ok(maximo <= 6);
  assert.equal(lista.length, 500);
  assert.deepEqual(lista.map(a => a.id), docs.map(m => m.id).reverse());
  assert.equal(lista[0].nombre, "Alumno id-499");
});

test("la marca de antiguo pertenece a la matrícula, se conservan los accesos y se omiten fichas ausentes", async () => {
  const docs = [matricula("a", 1, { alumnoAntiguo: true }), matricula("b"), matricula("sin-ficha"),
    matricula("retirado", 2, { estado: "retirado" })];
  const fichas = [
    item("retirado", { nombre: "R" }), item("b", { nombre: "B", alumnoAntiguo: true }),
    item("a", { nombre: "A", authUid: "usuario-a", ci: "1234" })
  ];
  const lista = await listarAlumnosMatriculados("", { read: async ref => ({ docs: queryEqual(ref, matriculas) ? docs : fichas }) });
  assert.deepEqual(lista.map(a => [a.id, a.alumnoAntiguo, a.activo, a.retirado]), [
    ["a", true, true, false], ["b", false, true, false], ["retirado", false, false, true]
  ]);
  assert.equal(lista[0].authUid, "usuario-a");
  assert.equal(lista[0].ci, "1234");
  assert.equal(alumnoConMatricula("a", {}, { alumnoAntiguo: "false" }).alumnoAntiguo, false);
});

test("sin matrículas no se consultan fichas y un error de permisos no dispara otra estrategia", async () => {
  let pedidos = 0;
  assert.deepEqual(await listarAlumnosMatriculados("vacio", {
    read: async () => { pedidos++; return { docs: [] }; }
  }), []);
  assert.equal(pedidos, 1);
  const error = Object.assign(new Error("denegado"), { code: "permission-denied" });
  await assert.rejects(listarAlumnosMatriculados("cuarto_a", {
    read: async () => { if (++pedidos === 2) return { docs: [matricula("x")] }; throw error; },
    readOne: () => assert.fail("No ignorar errores de consulta")
  }), { code: "permission-denied" });
  assert.equal(pedidos, 3);
});

test("el docente solo solicita las fichas individuales de su curso y excluye deshabilitados", async () => {
  const rutas = [];
  const alumnos = await listarAlumnosMatriculados("cuarto_a", {
    docente: true, soloActivos: true,
    read: async ref => {
      assert.ok(queryEqual(ref, query(matriculas, where("cursoId", "==", "cuarto_a"), where("estado", "==", "activo"))));
      return { docs: [matricula("activo"), matricula("baja"), matricula("ausente")] };
    },
    readOne: async ref => {
      rutas.push(ref.path);
      return item(ref.id, ref.id === "ausente" ? null : { activo: ref.id === "activo" });
    }
  });
  assert.deepEqual(rutas, ["activo", "baja", "ausente"].map(id => registro.path + "/" + id));
  assert.deepEqual(alumnos.map(a => a.id), ["activo"]);
});

test("no cruza fichas si cambia el colegio ni devuelve datos después de cerrar sesión", async () => {
  let peticiones = 0;
  try {
    await assert.rejects(listarAlumnosMatriculados("", {
      read: async () => {
        peticiones++;
        seleccionarColegio({ id: "otro-colegio", nombre: "Otro" });
        return { docs: [matricula("a")] };
      }
    }), /colegio/);
    assert.equal(peticiones, 1);
  } finally {
    seleccionarColegio(escuela);
  }
  assert.equal(colegioActual().id, escuela.id);
  await assert.rejects(listarAlumnosMatriculados("", {
    read: async ref => {
      if (queryEqual(ref, matriculas)) return { docs: [matricula("a")] };
      limpiarDatosPrivados([]);
      return { docs: [item("a", { nombre: "A" })] };
    }
  }), /sesión/);
});
