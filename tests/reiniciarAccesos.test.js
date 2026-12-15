import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resetAccess } from "../scripts/reiniciar-accesos.mjs";

const projectId = "sistema-escolar-1415f";
const email = "gestor@example.test";
const options = { email, apply: true, password: randomUUID() };
const school = "colegios/a/";
const pupil = school + "alumnos/1";
const lock = "mantenimiento/reiniciar_accesos";
const history = school + "gestiones/2026/notas/1";

function fixture() {
  const users = new Map([
    ["viejo", { uid: "viejo", email, disabled: false, emailVerified: true, providerData: [{ providerId: "google.com" }] }],
    ["otro", { uid: "otro", email: "otro@example.test" }]
  ]);
  const docs = new Map([
    ["plataforma/viejo", { activo: true }], ["alias_acceso/foo", {}], ["vinculaciones/otro", {}],
    [school + "usuarios/otro", {}], [school + "indice_accesos/foo", {}],
    [pupil, { authUid: "otro", authEmail: "otro@example.test", nombre: "A" }],
    [history, { nota: 80 }], ["otra/app/usuarios/c", { activo: true }]
  ]);
  const ref = path => ({
    path,
    async get() { return { get: field => docs.get(path)?.[field], ref: ref(path), updateTime: 1 }; },
    async create(data) { if (docs.has(path)) throw Error("ocupado"); docs.set(path, data); return { writeTime: 1 }; },
    async delete(guard) { assert.equal(guard.lastUpdateTime, 1); docs.delete(path); }
  });
  const query = name => ({ select: () => ({ async get() {
    const paths = [...docs.keys()].filter(path => path.split("/").at(-2) === name);
    return { docs: await Promise.all(paths.map(path => ref(path).get())) };
  } }) });
  const db = {
    projectId, doc: ref, collection: query, collectionGroup: query,
    batch() {
      const operations = [];
      return {
        delete(doc, guard) { operations.push(() => doc.delete(guard)); },
        update(doc, fields, guard) {
          assert.equal(guard.lastUpdateTime, 1);
          operations.push(() => Object.keys(fields).forEach(k => { delete docs.get(doc.path)[k]; }));
        },
        async commit() { for (const operation of operations) await operation(); }
      };
    }
  };
  const auth = {
    app: { options: { projectId } },
    async listUsers(count, token = 0) {
      return { users: [...users.values()].slice(token, token + 1), pageToken: token + 1 < users.size ? token + 1 : null };
    },
    async createUser({ email, password }) {
      assert.equal(password, options.password);
      assert.equal([...users.values()].some(u => u.email === email), false);
      users.set("nuevo", { uid: "nuevo", email, disabled: false, providerData: [{ providerId: "password" }] });
      return users.get("nuevo");
    },
    async updateUser(uid, patch) { return Object.assign(users.get(uid), patch); },
    async getUser(uid) { return users.get(uid); },
    async deleteUser(uid) { users.delete(uid); },
    async deleteUsers(uids) {
      assert.equal(docs.get("plataforma/nuevo").activo, true);
      assert.equal(docs.has("plataforma/viejo"), false);
      assert.equal(docs.has(school + "usuarios/otro"), false);
      uids.forEach(uid => users.delete(uid));
      return { failureCount: 0 };
    }
  };
  return { db, auth, docs, users, deleteField: () => Symbol(), verifyPassword: async () => ({ uid: "nuevo" }) };
}

test("La simulación no cambia cuentas, no imprime datos personales y rechaza otros proyectos", async () => {
  const f = fixture();
  const before = structuredClone([f.users, f.docs]);
  const result = await resetAccess({ email }, f);
  assert.equal(result.cuentasAnteriores, 2);
  assert.equal(result.alumnosADesvincular, 1);
  assert.ok(!JSON.stringify(result).includes(email));
  await assert.rejects(resetAccess({ email, apply: true }, f), /contraseña/);
  f.db.projectId = "otro";
  await assert.rejects(resetAccess(options, f), /Proyecto/);
  assert.deepEqual([f.users, f.docs], before);
});

test("Cambia UID, retira permisos y vínculos y conserva notas, alumnos y datos externos", async () => {
  const f = fixture();
  await resetAccess(options, f);
  assert.deepEqual([...f.users.keys()], ["nuevo"]);
  assert.equal(f.users.get("nuevo").email, email);
  assert.deepEqual(f.docs, new Map([
    ["plataforma/nuevo", { activo: true }], [pupil, { nombre: "A" }],
    [history, { nota: 80 }], ["otra/app/usuarios/c", { activo: true }]
  ]));
});

test("Crea y comprueba el primer gestor aun si el proyecto ya estaba vacío", async () => {
  const f = fixture();
  f.docs.clear();
  f.users.clear();
  const result = await resetAccess(options, f);
  assert.equal(result.cuentasAnteriores, 0);
  assert.deepEqual([...f.users.keys()], ["nuevo"]);
  assert.deepEqual(f.docs, new Map([["plataforma/nuevo", { activo: true }]]));
});

test("Si falla la verificación, restaura la cuenta anterior y conserva los demás accesos", async () => {
  const f = fixture();
  const before = structuredClone([f.users, f.docs]);
  f.verifyPassword = async () => ({ uid: "otro" });
  await assert.rejects(resetAccess(options, f), /comprobar/);
  assert.deepEqual([f.users, f.docs], before);
});

test("Bloquea reinicios simultáneos y no elimina cuentas concurrentes", async () => {
  const f = fixture();
  f.docs.set(lock, {});
  await assert.rejects(resetAccess(options, f), /ocupado/);
  assert.ok(f.docs.has(lock));
  f.docs.delete(lock);
  f.verifyPassword = async () => { f.users.set("alta", { uid: "alta" }); return { uid: "nuevo" }; };
  await assert.rejects(resetAccess(options, f), /cambiaron/);
  assert.ok(f.users.has("alta") && f.users.has("otro") && f.docs.has(school + "usuarios/otro"));
  assert.equal(f.docs.has(lock), false);
});

test("la cuenta anterior sigue operativa si la web nueva no puede abrir Mis colegios", async()=>{
  const f=fixture();
  const before=structuredClone([f.users,f.docs]);
  f.verifyPanel=async uid=>{
    assert.equal(f.docs.get("plataforma/"+uid).activo,true);
    assert.ok(f.users.has("otro"));
    throw new Error("Sin permiso de lectura");
  };
  await assert.rejects(resetAccess(options,f),/Sin permiso/);
  assert.deepEqual([f.users,f.docs],before);
});

test("un cambio después del recuento cancela el reinicio aunque la cantidad siga igual",async()=>{
  const f=fixture();
  const preview=await resetAccess({email},f);
  f.users.delete("otro");
  f.users.set("nuevo-durante-alta",{uid:"nuevo-durante-alta"});
  const before=structuredClone([f.users,f.docs]);
  await assert.rejects(resetAccess({...options,preview},f),/desde la simulación/);
  assert.deepEqual([f.users,f.docs],before);
});

test("Notifica una limpieza parcial y conserva el acceso de plataforma ya validado", async () => {
  const f = fixture();
  f.auth.deleteUsers = async () => ({ failureCount: 1 });
  await assert.rejects(resetAccess(options, f), /pendientes/);
  assert.deepEqual(f.docs.get("plataforma/nuevo"), { activo: true });
  assert.equal(f.docs.has(lock), false);
  assert.equal(f.users.get("nuevo").email, email);
});
