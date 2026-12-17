import { PRIMARY_PERIODS, INITIAL_PERIODS, aplicarHoras, periodosPrimaria } from "../data/catalog.js";
import { colorHex, predeterminado } from "./color.js";

export type Hora = {inicio:string; fin:string};
export type Colegio = {
  id:string; nombre:string; distrito:string; director:string; turno:string;
  color:string; multigrado:boolean; escudo:string; horasPrimaria:Hora[]; horasInicial:Hora[]; recreoDespues?:number
};
export const niveles = {horasPrimaria:PRIMARY_PERIODS,horasInicial:INITIAL_PERIODS};
export function filasNivel(tipo:keyof typeof niveles, despues=0) {
  return tipo==="horasPrimaria"?periodosPrimaria(despues):INITIAL_PERIODS;
}
function extraerHoras({hora}:{hora:string}):Hora {
  const [inicio,fin]=hora.split(" - ");
  return {inicio,fin};
}
export function horasBase(tipo:keyof typeof niveles, despues=0) {
  return filasNivel(tipo,despues).map(extraerHoras);
}
const posicionValida=(n:number)=>Number.isInteger(n)&&n>=0&&n<=5;
export function cambiarRecreos(c:Colegio, despues:number) {
  if(!posicionValida(despues))throw Error("Elige una clase entre la primera y la quinta para el recreo.");
  const base=filasNivel("horasPrimaria",c.recreoDespues);
  const actual=aplicarHoras(base,c.horasPrimaria);
  if(actual===base)throw Error("Revisa las horas de Primaria antes de cambiar los recreos. Completa los periodos y evita que se crucen.");
  return {recreoDespues:despues,horasPrimaria:periodosPrimaria(despues,actual).map(extraerHoras)};
}
export function borrador(base?: Colegio):Colegio {
  return {id:"",nombre:"",distrito:"",director:"",turno:"",color:predeterminado,multigrado:false,escudo:"",...base,
    horasPrimaria:base?.horasPrimaria.length?base.horasPrimaria:horasBase("horasPrimaria",base?.recreoDespues),
    horasInicial:base?.horasInicial.length?base.horasInicial:horasBase("horasInicial")};
}
export const codigo=(s:string)=>s.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,48).replace(/^-|-$/g,"");
type Correccion = { campo:string; mensaje:string; nivel?:keyof typeof niveles };
export function revisar(c:Colegio):Correccion|undefined {
  if(!c.nombre.trim() || c.nombre.trim().length>180)
    return {campo:"nombre",mensaje:"Escribe el nombre del colegio."};
  if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(c.id))
    return {campo:"codigo",mensaje:"Usa letras, números y guiones en el código."};
  if(!colorHex(c.color))
    return {campo:"color",mensaje:"Escribe 6 caracteres del 0 al 9 o de la A a la F."};
  if(c.recreoDespues!==undefined&&!posicionValida(c.recreoDespues))
    return {nivel:"horasPrimaria",campo:"recreos",mensaje:"Elige uno o dos recreos para Primaria."};
  const hora=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  for (const nivel of ["horasPrimaria","horasInicial"] as const) {
    const filas=c[nivel], grupo=nivel==="horasPrimaria"?"Primaria":"Inicial y Preinicial";
    const plantilla=filasNivel(nivel,c.recreoDespues);
    if(filas.length!==plantilla.length)
      return {nivel,campo:"restaurar",mensaje:"Faltan periodos en "+grupo+". Restaura las horas de este nivel."};
    for(const [i,fila] of filas.entries()){
      const {inicio,fin}=fila??{};
      const item=plantilla[i];
      const nombre=grupo+" · "+(item.recreo?"Recreo de la fila "+(i+1):"Clase "+item.label);
      if(!hora.test(inicio)) return {nivel,campo:"inicio-"+i,mensaje:nombre+". Completa la hora de inicio."};
      if(!hora.test(fin)||inicio>=fin)
        return {nivel,campo:"fin-"+i,mensaje:nombre+". La hora de fin debe ser posterior al inicio."};
      if(i>0 && inicio<filas[i-1].fin)
        return {nivel,campo:"inicio-"+i,mensaje:nombre+". El periodo anterior termina a las "+filas[i-1].fin+"."};
    }
  }
}
export function validar(c:Colegio) {
  const error=revisar(c);
  if(error) throw Error(error.mensaje);
}
export async function escudoPNG(file:File) {
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>6000000)
    throw Error("Elige un PNG, JPG o WebP de hasta 6 MB.");
  const img=await createImageBitmap(file);
  try {
    for(const limite of [512,384,300,240]){
      const k=Math.min(1,limite/Math.max(img.width,img.height));
      const el=document.createElement("canvas");
      el.width=Math.max(1,Math.round(img.width*k)); el.height=Math.max(1,Math.round(img.height*k));
      el.getContext("2d")!.drawImage(img,0,0,el.width,el.height);
      const png=el.toDataURL("image/png");
      if(png.length<=400000) return png;
    }
    throw Error("El escudo es demasiado complejo. Prueba con una imagen más pequeña.");
  } finally {img.close()}
}
