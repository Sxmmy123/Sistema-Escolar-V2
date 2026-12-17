// Ejecutar con el emulador de Firestore y las reglas del repositorio. No usa cuentas ni servicios reales.
// firebase emulators:exec --only firestore --project demo-escolar-estres --config firebase.seguridad.test.json "node scripts/estres-firestore.mjs"
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import {initializeApp,deleteApp} from "firebase/app";
import {getFirestore, connectFirestoreEmulator, terminate, setLogLevel, getDocsFromServer, getDocFromServer,
  query, where, serverTimestamp, addDoc, doc, collection} from "firebase/firestore";

const projectId="demo-escolar-estres";
const host=process.env.FIRESTORE_EMULATOR_HOST;
assert.equal(process.env.GCLOUD_PROJECT,projectId,"Solo proyecto demo-escolar-estres");
assert.match(host||"",/^127\.0\.0\.1:\d{4,5}$/,"Se requiere un emulador local");
const port=Number(host.split(":")[1]);
assert.ok(port>1023 && port<=65535);
const prueba=process.argv.includes("--breve");
let horaEjemplo;
let auditoriasFallidas=0;
async function auditar(evento,profe) {
  try {
    await logAudit(evento,{...profe,write:async(ref,data)=>{
      horaEjemplo??=data.hora;
      await addDoc(ref,data);
    }});
  } catch(e) {
    // Como safeAudit en producción, el fallo de auditoría no anula una nota guardada.
    if(++auditoriasFallidas===1)console.error("Auditoría",e.code,horaEjemplo,e.message.slice(0,128));
  }
}
const pico=process.argv.includes("--pico");
const escalas=prueba?[1,3]:pico?[100]:[1,10,30,60];
const max=Math.max(...escalas);
const colegio="ensayo-"+randomUUID().slice(0,8);
const config={projectId,apiKey:"emulador-local"};
const apps=[];
const cortes=[];
const limite=setTimeout(()=>{console.error("Prueba interrumpida a los 180 segundos");process.exit(2)},180000);
setLogLevel("silent");
function cliente(nombre,uid) {
  const app=initializeApp(config,nombre);
  const db=getFirestore(app);
  connectFirestoreEmulator(db,"127.0.0.1",port,uid?{mockUserToken:{sub:uid,email:uid+"@example.test"}}:{});
  apps.push({db,app});
  return {uid,db,auth:{currentUser:{uid,email:uid+"@example.test"}}};
}
// Los servicios de la aplicación reutilizan estas dos instancias al importarse.
cliente("[DEFAULT]");
cliente("user-creator");
const {saveGrade,gradeDocId,attendanceDocId}=await import("../src/services/teacherData.js");
const {gestionDelCalendario}=await import("../src/services/fechaEscolar.js");
const {establecerConfiguracion}=await import("../src/services/rutasFirestore.js");
const {seleccionarColegio}=await import("../src/escuela/contexto.js");
const {crearGuardadoConPeriodo, periodosCurso}=await import("../src/services/periodosCurso.js");
const {logAudit}=await import("../src/services/auditData.js");
const require=createRequire(new URL("../functions/package.json",import.meta.url));
const admin=require("firebase-admin/app");
const {getFirestore:adminFirestore}=require("firebase-admin/firestore");
const servidor=admin.initializeApp({projectId},"simulador");
const root=adminFirestore(servidor);
const year=gestionDelCalendario();
const base="colegios/"+colegio;
const anual=base+"/gestiones/"+year;
const cursos=["primero_a","segundo_a","tercero_a","cuarto_a","quinto_a","sexto_a"];
const tam=36;
const alumnos=cursos.map(cursoId=>Array.from({length:tam},(_,i)=>({cursoId,id:cursoId+"-alumno-"+i,nombre:"Estudiante "+i})));
const coleccion=(db,nombre)=>collection(db,anual+"/"+nombre);
const esperadas={calificaciones:new Map(),asistencias:new Map()};
const ahora=()=>performance.now();
const duracion=t=>+(ahora()-t).toFixed(2);
function estadisticas(tiempos) {
  const orden=[...tiempos].sort((a,b)=>a-b);
  const p=f=>orden[Math.ceil(f*orden.length)-1]??null;
  return {n:orden.length,p50:p(.50),p95:p(.95),max:p(1)};
}
seleccionarColegio({id:colegio,nombre:"Colegio de ensayo"});
establecerConfiguracion({gestionActivaId:year,versionModelo:2,gestionHabilitada:true});
const docentes=Array.from({length:max},(_,i)=>{
  const uid="docente-"+i;
  const c=i%cursos.length;
  const cursoId=cursos[c];
  return {...cliente("sesion-"+i,uid),c,i,cursoId,guardar:crearGuardadoConPeriodo(),
    tarea:{id:"tarea-"+i,cursoId, materiaId:"matematica",trimestreId:"t1",creadoPorUid:uid,maximo:100,titulo:"Ejercicios",
      fecha:year+"-03-02",tipo:"tarea",activo:true,estadoRevision:"sin_iniciar"}};
});
async function preparar() {
  const docs=[];
  const preparar=(ruta,dato)=>docs.push([root.doc(ruta),dato]);
  preparar(base,{nombre:"Ensayo",multigrado:false,color:"#203a51",escudo:"",horasInicial:[],horasPrimaria:[]});
  preparar(base+"/configuracion/sistema",{gestionActivaId:year,versionModelo:2});
  preparar(anual,{ano:Number(year)});
  for(const grupo of alumnos)grupo.forEach(({id,cursoId,nombre},i)=>{
    preparar(base+"/alumnos/"+id,{nombre,activo:true});
    preparar(anual+"/matriculas/"+id,{alumnoId:id,cursoId,estado:"activo",numeroAgregacion:i+1});
  });
  for(const {uid,tarea,cursoId} of docentes){
    preparar(base+"/usuarios/"+uid,{rol:"docente",activo:true,nombre:"Docente "+uid});
    preparar(anual+"/asignaciones/"+uid,{cursos:{[cursoId]:{materias:["matematica"]}}});
    const {id,...data}=tarea;
    preparar(anual+"/actividades/"+id,data);
  }
  for(let j=0;j<docs.length;j+=150) {
    const lote=root.batch();
    for(const [ref,data] of docs.slice(j,j+150)) lote.set(ref,data);
    await lote.commit();
  }
}
async function asistencia(profe,alumno,fecha,soloFaltantes=false) {
  const {uid,db,cursoId,guardar}=profe;
  const id=attendanceDocId(cursoId,fecha,alumno.id);
  const payload={cursoId,alumnoId:alumno.id,fecha,trimestreId:"t1",estado:"presente",registradoPorUid:uid,updatedAt:serverTimestamp()};
  if(!soloFaltantes)assert.ok(!esperadas.asistencias.has(id),"Marca repetida en la muestra");
  if(!soloFaltantes)esperadas.asistencias.set(id,{alumnoId:alumno.id,registradoPorUid:uid,estado:"presente",cursoId,fecha});
  return guardar({db,uid,year,courseId:cursoId,termId:"t1",kind:"asistencia",sourceRef:doc(coleccion(db,"asistencias"),id),
    periodRef:doc(periodosCurso(db,cursoId),"t1"),payload,merge:true,onlyIfMissing:soloFaltantes});
}
async function medir(n,rondas,inicio) {
  const grupo=docentes.slice(0,n);
  const muestras={matricula:[],notaConAuditoria:[],asistencia:[]};
  let fallos=0;
  const errores={};
  async function registrar(tipo,accion) {
    const t=ahora();
    try {await accion();muestras[tipo].push(duracion(t))}
    catch(error) {
      fallos++;
      const codigo=tipo+"/"+(error?.code||error.name);
      errores[codigo]=(errores[codigo]||0)+1;
      if(fallos===1)console.error("Primer error",codigo,error.message.slice(0,280));
    }
  }
  // Cada usuario sigue la misma secuencia y espera respuesta antes de continuar.
  const t0=ahora();
  await Promise.all(grupo.map(async profe=>{
    const {db,uid,cursoId,tarea,i,c}=profe;
    for(let j=inicio;j<inicio+rondas;j++){
      const alumno=alumnos[c][(j+Math.floor(i/cursos.length))%tam];
      const valor=40+(i+j)%61;
      const fecha=year+"-04-"+String(j+1).padStart(2,"0");
      await registrar("matricula",async()=>{
        const snap=await getDocsFromServer(query(coleccion(db,"matriculas"),where("cursoId","==",cursoId)));
        assert.equal(snap.size,tam);
        assert.ok(snap.docs.every(d=>d.data().cursoId===cursoId));
      });
      await registrar("notaConAuditoria",async()=>{
        const id=gradeDocId(tarea.id,alumno.id);
        assert.ok(!esperadas.calificaciones.has(id));
        esperadas.calificaciones.set(id,{alumnoId:alumno.id,actividadId:tarea.id,calificadoPorUid:uid,valor,nota:valor,cursoId});
        const nota=await saveGrade({activity:tarea,student:alumno,value:valor,estadoEntrega:"a_tiempo",fechaEntrega:tarea.fecha},
          {db,uid,audit:evento=>auditar(evento,profe)});
        assert.equal(nota.nota,valor);
      });
      await registrar("asistencia",()=>asistencia(profe,alumno,fecha));
    }
  }));
  const ms=duracion(t0);
  const total=n*rondas*3;
  const res={clientes:n,rondas,operaciones:total,fallos,errores,ms,operacionesCorrectasPorSegundo:+((total-fallos)*1000/ms).toFixed(1),
    tiemposMs:Object.fromEntries(Object.entries(muestras).map(([k,v])=>[k,estadisticas(v)]))};
  cortes.push(res);
  console.error(JSON.stringify(res));
  if(fallos>total/4)throw Error("Se interrumpe la prueba por errores frecuentes");
}
async function contencion(){
  const grupo=docentes.filter(p=>p.c===0);
  const fecha=year+"-05-20";
  const alumno=alumnos[0][0];
  const id=attendanceDocId(cursos[0],fecha,alumno.id);
  const t=ahora();
  const envios=await Promise.allSettled(grupo.map(p=>asistencia(p,alumno,fecha,true)));
  const ms=duracion(t);
  const creados=envios.filter(r=>r.status==="fulfilled"&&r.value?.created).length;
  const fallos=envios.filter(r=>r.status==="rejected").length;
  const docFinal=await root.doc(anual+"/asistencias/"+id).get();
  const autor=docFinal.data()?.registradoPorUid;
  assert.ok(grupo.some(p=>p.uid===autor));
  esperadas.asistencias.set(id,{alumnoId:alumno.id,cursoId:cursos[0],fecha,estado:"presente",registradoPorUid:autor});
  return {intentos:grupo.length,creados,fallos,ms};
}
// El cursor debe distinguir hasta colegios con el mismo nombre en páginas contiguas.
async function verificarCatalogo(){
  const {paginaColegios}=await import("../src/escuela/paginaColegios.js");
  const usuario=cliente("plataforma",colegio+"-admin");
  const lote=root.batch();
  lote.set(root.doc("plataforma/"+usuario.uid),{activo:true});
  const ids=Array.from({length:36},(_,i)=>colegio+"-"+String(i+1).padStart(2,"0"));
  for(const id of ids)lote.set(root.doc("colegios/"+id),{nombre:"Unidad repetida"});
  await lote.commit();
  const t=ahora();
  const encontrados=[];
  const tamanos=[];
  let cursor=null;
  do {
    const pagina=await paginaColegios(usuario.db,cursor,12);
    assert.ok(pagina.items.length>0&&pagina.items.length<=12);
    tamanos.push(pagina.items.length);
    encontrados.push(...pagina.items.map(c=>c.id));
    cursor=pagina.siguiente;
    assert.ok(tamanos.length<100,"El cursor del catálogo no avanza");
  } while(cursor);
  const ms=duracion(t);
  assert.equal(encontrados.length,new Set(encontrados).size);
  assert.deepEqual(encontrados.filter(id=>ids.includes(id)),ids);
  assert.ok(encontrados.includes(colegio));
  await assert.rejects(paginaColegios(docentes[0].db,null,12),e=>e.code==="permission-denied");
  return {tamanos,ms};
}
async function verificar(){
  const verificacion={};
  for(const [tabla,lista] of Object.entries(esperadas)) {
    const datos=await root.collection(anual+"/"+tabla).get();
    let correctos=0;
    for(const d of datos.docs) {
      const campos=lista.get(d.id);
      if(campos&&Object.entries(campos).every(([k,v])=>d.get(k)===v))correctos++;
    }
    verificacion[tabla]={esperados:lista.size,guardados:datos.size,correctos};
  }
  const registros=await root.collection(base+"/auditoria").get();
  const unicos=new Set();
  for(const r of registros.docs) {
    const {datos,usuarioUid}=r.data();
    const id=gradeDocId(datos.actividadId,datos.alumnoId);
    const esperado=esperadas.calificaciones.get(id);
    if(esperado&&esperado.nota===datos.nota&&usuarioUid===esperado.calificadoPorUid)unicos.add(id);
  }
  verificacion.auditoria={esperados:esperadas.calificaciones.size,guardados:registros.size,correctos:unicos.size};
  return verificacion;
}
try{
  await preparar();
  const inicio=ahora();
  await Promise.all(docentes.map(async ({db,uid})=>assert.equal((await getDocFromServer(doc(db,base+"/usuarios/"+uid))).get("rol"),"docente")));
  const preparacionSesionesMs=duracion(inicio);
  let paso=0;
  for(const n of escalas) {
    const rondas=prueba?2:pico?20:n===1?12:6;
    await medir(n,rondas,paso);
    paso+=rondas;
  }
  const simultaneos=await contencion();
  const verificacion=await verificar();
  const catalogo=await verificarCatalogo();
  console.log(JSON.stringify({projectId,year,catalogo,horaEjemplo,auditoriasFallidas,alumnos:alumnos.flat().length,preparacionSesionesMs,cortes,simultaneos,verificacion}));
  assert.ok(cortes.every(c=>!c.fallos));
  assert.equal(auditoriasFallidas,0,"Faltan movimientos de auditoría");
  assert.ok(Object.values(verificacion).every(f=>f.correctos===f.esperados&&f.guardados===f.esperados));
  assert.equal(simultaneos.creados,1);
  assert.equal(simultaneos.fallos,0);
}finally {
  await Promise.all(apps.map(async({db,app})=>{await terminate(db);await deleteApp(app)}));
  await root.terminate();
  await admin.deleteApp(servidor);
  clearTimeout(limite);
}
