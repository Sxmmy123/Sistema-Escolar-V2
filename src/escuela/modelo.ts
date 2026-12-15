import { PRIMARY_PERIODS, INITIAL_PERIODS } from "../data/catalog.js";
import { paleta } from "./contexto.js";

export type Hora = {inicio:string; fin:string};
export type Colegio = {
  id:string; nombre:string; distrito:string; director:string; turno:string;
  color:string; multigrado:boolean; escudo:string; horasPrimaria:Hora[]; horasInicial:Hora[]
};
export const niveles = {horasPrimaria:PRIMARY_PERIODS,horasInicial:INITIAL_PERIODS};
export function horasBase(tipo:keyof typeof niveles) {
  return niveles[tipo].map(periodo=>{
    const [inicio, fin]=periodo.hora.split(" - ");
    return {inicio,fin};
  });
}
export function borrador(base?: Colegio):Colegio {
  return {id:"",nombre:"",distrito:"",director:"",turno:"",color:paleta[0],multigrado:false,escudo:"",...base,
    horasPrimaria:base?.horasPrimaria.length?base.horasPrimaria:horasBase("horasPrimaria"),
    horasInicial:base?.horasInicial.length?base.horasInicial:horasBase("horasInicial")};
}
export const codigo=(s:string)=>s.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,48).replace(/^-|-$/g,"");
export function validar(c:Colegio) {
  if(!c.nombre.trim() || c.nombre.trim().length>180) throw Error("Escribe el nombre del colegio.");
  if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(c.id)) throw Error("Usa letras, números y guiones en el código.");
  for (const tipo of ["horasPrimaria","horasInicial"] as const) {
    const rows=c[tipo], name=tipo==="horasPrimaria"?"Primaria":"Inicial y Preinicial";
    if(rows.length!==niveles[tipo].length) throw Error("Faltan periodos en "+name);
    const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    rows.forEach(({inicio,fin},i)=>{
      if(!time.test(inicio)||!time.test(fin)||inicio>=fin||(i>0 && inicio<rows[i-1].fin))
        throw Error(name+" · Revisa el horario de la fila "+(i+1)+". Los periodos deben ir en orden y sin cruces.");
    });
  }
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

