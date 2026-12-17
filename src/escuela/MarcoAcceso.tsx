import type { ReactNode } from "react";
import { GraduationCap } from "lucide-react";

/** El acceso público es común a los colegios. El escudo se carga tras validar el perfil. */
export function MarcoAcceso({children}: {children:ReactNode}) {
  return <main className="v2 access">
    <div className="access-frame">
      <div className="access-art">
        <div className="access-brand">
          <span><GraduationCap aria-hidden="true"/></span>
          Sistema Escolar
        </div>
        <img src="./images/escuela-libro.svg" alt="" width="500" height="500" fetchPriority="high"/>
      </div>
      <section className="login-wrap" aria-labelledby="titulo-acceso">
        {children}
      </section>
    </div>
  </main>;
}
