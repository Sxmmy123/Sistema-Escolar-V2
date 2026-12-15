// Prueba con la sesión de un usuario normal, sin permisos del SDK Admin.
import { initializeApp, deleteApp } from "firebase/app";
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer,
  collection, query, limit, terminate } from "firebase/firestore";
import { setTimeout as esperar } from "node:timers/promises";
import { firebaseConfig } from "../src/firebase/config.js";
import { SetupError } from "./reiniciar-accesos.mjs";

export function clientePortal() {
  const { GCLOUD_PROJECT, FIRESTORE_EMULATOR_HOST: fs, FIREBASE_AUTH_EMULATOR_HOST: authHost } = process.env;
  const demo = GCLOUD_PROJECT === "demo-reinicio";
  if (fs || authHost || demo) {
    if (!demo || ![fs, authHost].every(host=>/^127\.0\.0\.1:\d+$/.test(host||""))) {
      throw new SetupError("El ensayo requiere ambos emuladores de demo-reinicio.");
    }
  }
  const config = demo ? {projectId:GCLOUD_PROJECT,apiKey:"demo"} : firebaseConfig;
  const app = initializeApp(config, "verificacion-portal");
  const auth = initializeAuth(app, {persistence:inMemoryPersistence});
  const db = getFirestore(app);
  if (demo) {
    connectAuthEmulator(auth, "http://" + authHost, {disableWarnings:true});
    connectFirestoreEmulator(db, "127.0.0.1", Number(fs.split(":")[1]));
  }
  return {
    async verifyPassword(email,password) {
      const {user} = await signInWithEmailAndPassword(auth,email,password);
      return {uid:user.uid};
    },
    async verifyPanel(uid) {
      if (auth.currentUser?.uid !== uid) throw new SetupError("La cuenta autenticada cambió.");
      // Las reglas recién publicadas pueden tardar en propagarse.
      for (let i = 0; ; i++) {
        try {
          const flag = await getDocFromServer(doc(db,"plataforma",uid));
          if (flag.data()?.activo !== true) throw new SetupError("El permiso de plataforma aún no está activo.");
          await getDocsFromServer(query(collection(db,"colegios"),limit(1)));
          return;
        } catch (e) {
          if (demo || e.code !== "permission-denied" || i >= 12) throw e;
          await esperar(5000);
        }
      }
    },
    async close() {
      await terminate(db);
      await deleteApp(app);
    }
  };
}
