import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { prepararServicios } from "../scripts/servicios-firebase.mjs";
import { clientesAdmin, validarDestino, validarProyecto } from "../scripts/configurar-firebase.mjs";
import { firebaseConfig } from "../src/firebase/config.js";

const project = "sistema-escolar-1415f", domain = "sxmmy123.github.io";
const path = `projects/${project}`;
const database = { name: path + "/databases/(default)", locationId: "southamerica-west1", type: "FIRESTORE_NATIVE", databaseEdition: "STANDARD" };
const release = path + "/releases/cloud.firestore";
const source = (await readFile(new URL("../firestore.rules", import.meta.url), "utf8")).replace(/\r?\n/g, "\n");
const deploy = "firestore:rules,firestore:indexes";

test("el asistente exige la aplicación correcta y rechaza alias apuntando a otro proyecto",async()=>{
  const rc = JSON.parse(await readFile(new URL("../.firebaserc",import.meta.url),"utf8"));
  const config = JSON.parse(await readFile(new URL("../firebase.json",import.meta.url),"utf8"));
  validarProyecto(rc,config);
  validarDestino([firebaseConfig]);
  assert.throws(()=>validarDestino([{...firebaseConfig,projectId:"otro"}]));
  assert.throws(()=>validarDestino([{...firebaseConfig,appId:"otra-app"}]));
  rc.projects[project]="otro";
  assert.throws(()=>validarProyecto(rc,config));
});

test("ambos SDK se preparan para el mismo proyecto sin exportar una clave de servicio",async()=>{
  const server=clientesAdmin(class {
    getRequestHeaders(){throw Error("Sin red durante la prueba")}
    getAccessToken(){throw Error("Sin red durante la prueba")}
  });
  try {
    assert.equal(server.db.projectId,project);
    assert.equal(server.auth.app.options.projectId,project);
    assert.equal(typeof server.deleteField,"function");
  } finally {await server.close()}
});

function fixture() {
  const state = {
    bases: [database], before: [{name:"vieja.rules",content:"reglas anteriores"}], after: [{name:"firestore.rules",content:source}],
    config: {signIn:{email:{enabled:false}},authorizedDomains:["anterior.example"]},
    events: [], log: [], backup: null
  };
  const cli = {
    firestore: {
      locations: async () => [{locationId:database.locationId}],
      databases: {
        list:async options=>{assert.equal(options.project,project);return state.bases},
        async create(id,options){
          assert.equal(id,"(default)");
          assert.deepEqual(options,{project,nonInteractive:true,location:database.locationId,edition:"standard"});
          state.events.push("crear");
          state.bases.push(database);
        }
      }
    },
    async deploy(options){
      assert.deepEqual(options,{project,nonInteractive:true,only:options.only});
      assert.ok([deploy,"auth"].includes(options.only));
      state.events.push(options.only);
      if(options.only==="auth") state.config.signIn.email.enabled=true;
    }
  };
  const rules = {
    async listAllReleases(id){
      assert.equal(id,project);
      const version = state.events.includes(deploy) ? "after" : "before";
      const other = {name:release+"/otra-base",rulesetName:path+"/rulesets/otra"};
      return state[version] ? [other,{name:release,rulesetName:path+"/rulesets/"+version}] : [other];
    },
    getRulesetContent:async name=>state[name.split("/").at(-1)]
  };
  const identity = {
    getConfig:async id=>{assert.equal(id,project);return structuredClone(state.config)},
    async updateConfig(id,patch,mask){
      assert.equal(id,project);
      assert.equal(mask,"authorizedDomains");
      assert.deepEqual(patch,{authorizedDomains:["anterior.example",domain]});
      state.events.push("dominio");
      state.config.authorizedDomains=patch.authorizedDomains;
    }
  };
  const api = {ensure:async (id,service)=>{
    assert.equal(id,project);
    assert.ok(["firestore.googleapis.com","firebaserules.googleapis.com","identitytoolkit.googleapis.com"].includes(service));
  }};
  state.deps = {cli,rules,identity,api,preguntar:async()=>assert.fail("No debe solicitar ubicación"),
    log:text=>state.log.push(text),respaldar:async snapshot=>{state.backup=snapshot;state.events.push("respaldo");return ".firebase/prueba.json"}};
  return state;
}

test("respalda solo la base predeterminada, verifica las reglas y añade el dominio sin reemplazar los demás", async()=>{
  const f=fixture();
  await prepararServicios(f.deps);
  assert.deepEqual(f.events,["respaldo",deploy,"auth","dominio"]);
  assert.deepEqual(f.backup.files,f.before);
  assert.doesNotMatch(f.log.join(" "),/reglas anteriores/);
});

test("con correo y dominio configurados se conservan otros métodos de acceso sin cambios",async()=>{
  const f=fixture();
  f.config.signIn.email={enabled:true,passwordRequired:false};
  f.config.authorizedDomains.push(domain);
  f.after[0].content=source.replace(/\n/g,"\r\n");
  await prepararServicios(f.deps);
  assert.deepEqual(f.events,["respaldo",deploy]);
});

test("crea solo la base nativa Standard en una ubicación elegida y habilita Auth si faltaba",async()=>{
  const f=fixture();
  f.bases=[]; f.before=null;
  f.deps.preguntar=async()=>database.locationId;
  const get=f.deps.identity.getConfig;
  f.deps.identity.getConfig=async id=>{
    if(!f.events.includes("auth"))throw Object.assign(Error(),{status:404});
    return get(id);
  };
  await prepararServicios(f.deps);
  assert.deepEqual(f.events,["crear",deploy,"auth","dominio"]);
});

test("cancelar o elegir una ubicación inexistente impide crear la base o publicar",async()=>{
  for (const value of ["","otra"]){
    const f=fixture(); f.bases=[]; f.deps.preguntar=async()=>value;
    await assert.rejects(prepararServicios(f.deps),/cancelada/);
    assert.deepEqual(f.events,[]);
  }
});

test("un modo incompatible o un fallo de respaldo detiene la publicación",async()=>{
  const f=fixture(); f.bases=[{...database,type:"DATASTORE_MODE"}];
  await assert.rejects(prepararServicios(f.deps),/nativo/);
  f.bases=[database]; f.deps.respaldar=async()=>{throw Error("error de escritura")};
  await assert.rejects(prepararServicios(f.deps),/escritura/);
  assert.deepEqual(f.events,[]);
});

test("no confirma reglas alteradas, permisos insuficientes ni dominios sin aplicar",async()=>{
  const f=fixture(); f.after[0].content=source+" ";
  await assert.rejects(prepararServicios(f.deps),/no coinciden/);
  assert.deepEqual(f.events,["respaldo",deploy]);
  const g=fixture(); g.deps.identity.getConfig=async()=>{throw Object.assign(Error("denegado"),{status:403})};
  await assert.rejects(prepararServicios(g.deps),/denegado/);
  assert.deepEqual(g.events,["respaldo",deploy]);
  const h=fixture(); h.deps.identity.updateConfig=async()=>{};
  await assert.rejects(prepararServicios(h.deps),/dominios/);
});
