import {useEffect, useState} from "react";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {Colegios} from "./Colegios";

/** La caché del catálogo solo vive en la vista del administrador general. */
export function ListaColegios({salir}:{salir:()=>void}) {
  const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:1,staleTime:30000}}}));
  useEffect(()=>()=>client.clear(),[client]);
  return <QueryClientProvider client={client}>
    <Colegios salir={salir}/>
  </QueryClientProvider>;
}
