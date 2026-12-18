import assert from "node:assert/strict";
import test from "node:test";
import { generarHistorialPDF } from "../src/escuela/pdfHistorial.js";

const colegio = {id:"bosque",nombre:"Colegio Bosque",color:"#f0f0f0",distrito:"Yungas",turno:"Tarde",escudo:"https://example.invalid/escudo.png"};
const asistencia = {presente:18,atraso:1,permiso:0,falta:1,total:20,porcentaje:95};
const datos = {matriculados:2,activos:2,retirados:0,docentes:1,aprobados:1,reprobados:0,pendientes:1,cualitativos:0,promedio:84,asistencia};
const ana = {
  id:"ana",nombre:"ANA (UNO)",ci:"001",password:"clave-privada",authUid:"identificador-privado",estado:"aprobado",promedio:84,asistencia,
  trimestres:[1,2,3].map(n=>({id:"t"+n,promedio:82+n,notas:{matematica:91+n},asistencia}))
};
const curso = {...datos,id:"primero",nombre:"Primero A",nombresDocentes:["Docente Uno"],alumnos:[ana,{...ana,id:"luz",nombre:"LUZ DOS",ci:"002",promedio:null,estado:"pendiente"}]};
const resumen = {...datos,anio:"2024",cursos:[curso]};

async function leer(pdf) {
  assert.equal(pdf.type,"application/pdf");
  const raw = Buffer.from(await pdf.arrayBuffer()).toString("latin1");
  assert.ok(raw.startsWith("%PDF-1.4"));
  assert.ok(raw.endsWith("%%EOF\n"));
  assert.doesNotMatch(raw,/NaN|Infinity|undefined/);
  const tabla = Number(raw.match(/startxref\n(\d+)/)[1]);
  assert.equal(raw.slice(tabla,tabla+5),"xref\n");
  const indice = raw.slice(tabla).split("\n");
  const objetos = Number(indice[1].split(" ")[1])-1;
  for (let id=1; id<=objetos; id++) {
    const inicio = Number(indice[id+2].slice(0,10));
    assert.ok(raw.startsWith(id+" 0 obj\n",inicio));
  }
  for (const m of raw.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    assert.ok(raw.startsWith("\nendstream",m.index+m[0].length+Number(m[1])));
  }
  return raw.replace(/\\([0-7]{3})/g,(_,codigo)=>String.fromCharCode(parseInt(codigo,8)));
}

test("el resumen por año usa la identidad elegida y numera los cursos en hojas Carta", async()=>{
  const cursos = Array.from({length:13},(_,i)=>({...curso,id:String(i),nombre:"Curso "+(i+1)}));
  const informe = await leer(await generarHistorialPDF(colegio,{...resumen,cursos}));
  assert.match(informe,/\/Count 2 /);
  assert.match(informe,/Colegio Bosque/);
  assert.match(informe,/Resumen anual/);
  assert.match(informe,/Historial académico   \/   2024/);
  assert.match(informe,/0\.9412 0\.9412 0\.9412 rg/);
  assert.match(informe,/Curso 13/);
  assert.match(informe,/Página 2 de 2/);
  assert.doesNotMatch(informe,/Colegio de pruebas|LUZ DOS|ANA/);
});

test("los boletines se separan por alumno y no incorporan credenciales ni otros cursos",async()=>{
  const todos = await leer(await generarHistorialPDF(colegio,resumen,"primero"));
  assert.match(todos,/\/Count 2 /);
  assert.match(todos,/ANA \(UNO\)/);
  assert.match(todos,/LUZ DOS/);
  assert.match(todos,/Pendiente/);
  assert.doesNotMatch(todos,/clave-privada|identificador-privado/);
  const uno = await leer(await generarHistorialPDF(colegio,resumen,"primero","ana"));
  assert.match(uno,/\/Count 1 /);
  assert.match(uno,/Boletín anual/);
  assert.match(uno,/Trimestre 3/);
  assert.match(uno,/Matemática/);
  assert.match(uno,/\(94\) Tj/);
  assert.match(uno,/95 %/);
  assert.doesNotMatch(uno,/LUZ DOS|Pendiente/);
  await assert.rejects(generarHistorialPDF(colegio,resumen,"primero","otro"),/No hay alumnos/);
  await assert.rejects(generarHistorialPDF(colegio,{...resumen,colegioId:"otro"}),/colegio/);
  await assert.rejects(generarHistorialPDF(colegio,{...resumen,anio:""}),/año/);
});

test("en Inicial se conservan informes aprobados extensos y faltantes sin inventar notas",async()=>{
  const inicial = {...curso,cualitativa:true,id:"inicial",nombre:"Inicial",alumnos:[{
    ...ana,estado:"cualitativo",trimestres:[{id:"t1",informe:"Demuestra interés. ".repeat(500)+"\nFin del informe."}]
  }]};
  const salida = await leer(await generarHistorialPDF(colegio,{...resumen,cursos:[inicial]},"inicial"));
  assert.match(salida,/Informe cualitativo/);
  assert.match(salida,/continuación/);
  assert.match(salida,/Fin del informe\./);
  assert.match(salida,/Sin informe aprobado/);
  assert.doesNotMatch(salida,/Promedio anual|Calificaciones por área|Reprobado/);
});
