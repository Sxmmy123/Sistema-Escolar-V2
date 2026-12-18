import test from "node:test";
import assert from "node:assert/strict";
import { collection, documentId, or, query, queryEqual, Timestamp, where } from "firebase/firestore";
import { firestore } from "../src/firebase/client.js";
import { buscarFichas, consultarMatriculas, primeraGestion, esAlumnoAntiguo } from "../src/services/consultasMatricula.js";

const registro = collection(firestore, "colegios", "ejemplo", "alumnos");
const anual = collection(firestore, "colegios", "ejemplo", "gestiones", "2027", "matriculas");
const item = (id, data) => ({ id, data: () => data });
const ana = { ci: "00021-A", nombre: "ANA PEREZ" };
const sistema = { revisionAlumnos: 5, numeracionMatriculas: { gestionId: "2027", revision: 5, cursos: { cuarto_a: 31 } } };

test("reinscripción voluntaria sin promoción, incluso tras una gestión de pausa", () => {
  const ficha = { primeraGestionId: "2026", authUid: "misma-cuenta" };
  assert.equal(esAlumnoAntiguo(ficha, undefined, "2026"), false);
  assert.equal(esAlumnoAntiguo(ficha, undefined, "2027"), true);
  assert.equal(esAlumnoAntiguo(ficha, undefined, "2028"), true);
  assert.equal(esAlumnoAntiguo(ficha, { alumnoAntiguo: false }, "2027"), false);
  assert.equal(esAlumnoAntiguo({}, { alumnoAntiguo: true }, "2027"), true);
  for (const alumno of [null, {}, { createdAt: new Date("invalida") }, { authUid: "antes" }, { primeraGestionId: "2028" }]) {
    assert.equal(esAlumnoAntiguo(alumno, null, "2027"), false);
  }
});

test("las fichas previas utilizan la fecha de creación del servidor según el calendario de Bolivia", () => {
  const antes = { createdAt: Timestamp.fromDate(new Date("2027-01-01T03:59:59Z")) };
  const despues = { createdAt: Timestamp.fromDate(new Date("2027-01-01T04:00:00Z")) };
  assert.equal(primeraGestion(antes), "2026");
  assert.equal(esAlumnoAntiguo(antes, null, "2027"), true);
  assert.equal(esAlumnoAntiguo(despues, null, "2027"), false);
});

test("200 filas consultan solo los CI y nombres solicitados, con hasta cuatro consultas en paralelo", async () => {
  const filas = Array.from({length:200}, (_, i) => ({ ci: "CI-" + i, nombre: "NOMBRE " + i }));
  let llamadas = 0, enCurso = 0, maximo = 0;
  const fichas = await buscarFichas(registro, filas, async peticion => {
    const inicio = llamadas++ * 15, lote = filas.slice(inicio, inicio + 15);
    const esperado = query(registro, or(where("ci", "in", lote.map(a => a.ci)), where("nombre", "in", lote.map(a => a.nombre))));
    assert.ok(queryEqual(peticion, esperado));
    maximo = Math.max(maximo, ++enCurso);
    await Promise.resolve();
    enCurso--;
    return {docs:lote.map(a => item("id-" + a.ci, a)).reverse()};
  });
  assert.equal(llamadas, 14);
  assert.equal(maximo, 4);
  assert.deepEqual(fichas.map(f => f.nombre), filas.map(a => a.nombre));
});

test("un CI ambiguo, incompatible, retirado o un nombre con otro CI no producen otra ficha", async () => {
  const buscar = (...datos) => buscarFichas(registro, [ana], async () => ({docs:datos.map((f,i) => item("p"+i,f))}));
  await assert.rejects(buscar(ana, ana), /ambiguos/);
  await assert.rejects(buscar({...ana, nombre:"OTRO"}), /pertenece/);
  await assert.rejects(buscar({...ana, ci:"0999"}), /otro carnet/);
  await assert.rejects(buscar({...ana, activo:false}), /retirado/);
  assert.equal((await buscar(ana))[0].id, "p0");
});

test("una secuencia vigente evita el barrido del curso y comprueba el ID incluso en otro curso", async () => {
  const nuevo = await consultarMatriculas(anual, [undefined], "cuarto_a", "2027", sistema, () => assert.fail("Consulta innecesaria"));
  assert.equal(nuevo.numero, 31);
  const repetido = await consultarMatriculas(anual, [{id:"a"}], "cuarto_a", "2027", sistema, async peticion => {
    assert.ok(queryEqual(peticion, query(anual, where(documentId(), "in", ["a"]))));
    return {docs:[item("a", {cursoId:"primero_a", numeroAgregacion:99})]};
  });
  assert.equal(repetido.numero, 31);
  assert.equal(repetido.matriculas.get("a").cursoId, "primero_a");
});

test("al cambiar la gestión o la revisión se recupera el último número del curso, incluidos retirados", async () => {
  for (const base of [{}, {...sistema, revisionAlumnos:6}, {...sistema,numeracionMatriculas:{...sistema.numeracionMatriculas,gestionId:"2026"}}]) {
    const datos = await consultarMatriculas(anual, [{id:"a"}], "cuarto_a", "2027", base, async peticion => {
      assert.ok(queryEqual(peticion, query(anual, where("cursoId", "==", "cuarto_a"))));
      return { docs:[item("a",{numeroAgregacion:2}),item("b",{estado:"retirado", numeroAgregacion:7})] };
    });
    assert.equal(datos.numero,7);
  }
});
