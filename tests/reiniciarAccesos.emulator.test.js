import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { resetAccess } from "../scripts/reiniciar-accesos.mjs";
import { firebasePasswordGateway } from "../functions/access-core.js";
import { clientePortal } from "../scripts/comprobar-gestor.mjs";

const projectId = "demo-reinicio";
const {GCLOUD_PROJECT, FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST} = process.env;
if (GCLOUD_PROJECT !== projectId || ![FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST]
    .every(host => /^127\.0\.0\.1:\d+$/.test(host || ""))) {
  throw Error("Esta prueba requiere los dos emuladores aislados de demo-reinicio.");
}
const require = createRequire(new URL("../functions/package.json",import.meta.url));
const {initializeApp, deleteApp} = require("firebase-admin/app");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {getAuth} = require("firebase-admin/auth");

test("reinicio con Auth y Firestore aislados conserva datos escolares y verifica el ingreso del nuevo gestor",async()=>{
  const app = initializeApp({projectId},"reinicio");
  const web = clientePortal();
  try {
    const db = getFirestore(app), auth = getAuth(app);
    const email = "admin@example.test", password = randomUUID();
    const gateway = firebasePasswordGateway("demo", (url, options) => {
      const path = new URL(url);
      return fetch("http://" + FIREBASE_AUTH_EMULATOR_HOST + "/identitytoolkit.googleapis.com" + path.pathname + path.search, options);
    });
    const deps = {db,auth,deleteField:FieldValue.delete,verifyPassword:web.verifyPassword,verifyPanel:web.verifyPanel};
    const existing = await auth.getUserByEmail(email).catch(e=>{
      if(e.code !== "auth/user-not-found")throw e;
    });
    const old = existing || await auth.createUser({email,password:randomUUID()});
    const pupil = await auth.createUser({email:randomUUID()+"@example.test",password:randomUUID()});
    const school = db.doc("colegios/rio");
    const record = school.collection("alumnos").doc("a");
    const marks = db.doc("colegios/rio/gestiones/2026/notas/a");
    await Promise.all([
      db.doc("plataforma/"+old.uid).set({activo:true}),
      db.doc("vinculaciones/"+pupil.uid).set({colegioId:"rio"}),
      db.doc("alias_acceso/a").set({uid:pupil.uid,colegioId:"rio"}),
      school.set({nombre:"Río"}),
      school.collection("usuarios").doc(pupil.uid).set({activo:true}),
      school.collection("indice_accesos").doc("a").set({uid:pupil.uid}),
      record.set({nombre:"A",authUid:pupil.uid,authEmail:pupil.email}),
      marks.set({calificacion:85})
    ]);
    const preview = await resetAccess({email},deps);
    assert.equal(preview.alumnosADesvincular,1);
    assert.equal((await auth.getUser(pupil.uid)).uid,pupil.uid);
    const result = await resetAccess({email,password,apply:true,preview},deps);
    assert.equal(result.proyecto,projectId);
    assert.equal((await auth.listUsers()).users.length,1);
    const {uid} = await gateway.verifyPassword(email,password);
    assert.notEqual(uid,old.uid);
    assert.equal((await db.doc("plataforma/"+uid).get()).get("activo"),true);
    assert.equal((await db.doc("plataforma/"+old.uid).get()).exists,false);
    assert.equal((await db.doc("alias_acceso/a").get()).exists,false);
    assert.deepEqual((await record.get()).data(),{nombre:"A"});
    assert.equal((await marks.get()).get("calificacion"),85);
    assert.equal((await school.get()).get("nombre"),"Río");
  } finally { await Promise.all([web.close(),deleteApp(app)]); }
});
