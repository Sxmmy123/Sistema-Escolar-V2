import { BookOpen, CalendarDays, ChartColumn, ClipboardCheck, School } from "lucide-react";

export function IconosEscolares() {
  return <div className="school-icons" aria-hidden="true">
    <BookOpen/><span/><CalendarDays/><span/>
    <i><School/></i>
    <span/><ClipboardCheck/><span/><ChartColumn/>
  </div>;
}

export function Marca() {
  return <div className="wordmark">
    <img src="./images/icon.svg" alt="" width="35" height="35"/>
    <span>Sistema Escolar</span>
  </div>;
}
