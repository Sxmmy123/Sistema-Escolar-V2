import { BookOpen, CalendarDays, ChartColumn, ClipboardCheck, School } from "lucide-react";

export function IconosEscolares({colegio = false}: {colegio?: boolean}) {
  return <div className="school-icons" aria-hidden="true">
    <BookOpen/><span/><CalendarDays/><span/>
    {colegio ? <i><School/></i> : <img src="./images/icon.svg" width="60" height="60" alt=""/>}
    <span/><ClipboardCheck/><span/><ChartColumn/>
  </div>;
}

export function Marca({principal = false}: {principal?: boolean}) {
  if (principal) return <div className="wordmark">
    <IconosEscolares/>
    <h1>Sistema Escolar</h1>
  </div>;
  return <div className="wordmark">
    <img src="./images/icon.svg" alt="" width="35" height="35"/>
    <span>Sistema Escolar</span>
  </div>;
}
