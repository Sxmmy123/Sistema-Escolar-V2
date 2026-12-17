import {useEffect, useMemo, useState} from "react";
import {useInfiniteQuery} from "@tanstack/react-query";
import {colegios,type CursorColegio} from "./datos";
import type {Colegio} from "./modelo";

export const POR_PAGINA=12;

function normalizar(texto:string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
}

export function filtrarColegios(paginas:{items:Colegio[]}[],termino:string) {
  const vistos=new Set<string>();
  const lista:Colegio[]=[];
  for(const pagina of paginas)for(const c of pagina.items){
    // Un cambio de nombre durante la navegación puede mover una ficha tras el cursor.
    if(vistos.has(c.id))continue;
    vistos.add(c.id);
    if(!termino||[c.nombre,c.id,c.distrito].some(v=>normalizar(v).includes(termino)))lista.push(c);
  }
  return lista;
}

export function useCatalogo(visible:boolean) {
  const [buscar,cambiarTexto]=useState("");
  const [solicitada,ir]=useState(0);
  const termino=normalizar(buscar);
  const [confirmado,confirmar]=useState("");
  useEffect(()=>{
    if(!termino){confirmar("");return}
    const espera=setTimeout(()=>confirmar(termino),250);
    return ()=>clearTimeout(espera);
  },[termino]);

  const consulta=useInfiniteQuery({
    queryKey:["colegios"],
    initialPageParam:null as CursorColegio,
    queryFn:({pageParam})=>colegios(pageParam,pageParam&&termino?POR_PAGINA*5:POR_PAGINA),
    getNextPageParam:ultima=>ultima.siguiente,
    refetchOnWindowFocus:false
  });
  const {data,hasNextPage,isFetching,fetchNextPage,error}=consulta;
  const resultados=useMemo(()=>filtrarColegios(data?.pages||[],termino),[data,termino]);
  const total=resultados.length;
  const pagina=hasNextPage?solicitada:Math.min(solicitada,Math.max(0,Math.ceil(total/POR_PAGINA)-1));
  const inicio=pagina*POR_PAGINA;
  const fin=inicio+POR_PAGINA;
  const lista=resultados.slice(inicio,fin);
  // Se filtra de inmediato lo que ya está en memoria. Una búsqueda global
  // solo pide más bloques hasta encontrar otra página o agotar el catálogo.
  const faltan=hasNextPage&&(total<fin||Boolean(termino&&total===fin));
  useEffect(()=>{
    if(visible&&faltan&&!isFetching&&!error&&(!termino||termino===confirmado))void fetchNextPage();
  },[visible,faltan,isFetching,error,termino,confirmado,fetchNextPage,data]);

  function setBuscar(texto:string){cambiarTexto(texto);ir(0)}
  return {
    buscar,setBuscar,termino,lista,total,pagina,inicio,ir,
    hayColegios:!!data?.pages[0]?.items.length,
    quedan:total>fin||(!termino&&hasNextPage),
    totalConocido:!hasNextPage,
    buscando:!error&&faltan,
    error,isPending:consulta.isPending,isFetching,
    reintentar:()=>consulta.isFetchNextPageError?fetchNextPage():consulta.refetch()
  };
}
