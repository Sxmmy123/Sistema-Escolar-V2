import {useState,type KeyboardEvent} from "react";
import {Check,Pipette} from "lucide-react";
import {colores,textoSobreColor} from "./color.js";

const muestras=Object.entries(colores);
type Props={
  color:string;
  parcial?:string;
  elegir:(valor:string)=>void;
  error?:string;
};

function mover(e:KeyboardEvent<HTMLButtonElement>,actual:number) {
  const botones=Array.from(e.currentTarget.parentElement!.querySelectorAll("button"));
  const salto=botones.findIndex(b=>b.offsetTop!==botones[0].offsetTop);
  const columnas=salto<0?botones.length:salto;
  const destinos:Record<string,number>={
    ArrowLeft:actual-1,ArrowRight:actual+1,ArrowUp:actual-columnas,ArrowDown:actual+columnas,
    Home:0,End:botones.length-1
  };
  if(!Object.hasOwn(destinos,e.key))return;
  e.preventDefault();
  const destino=botones[(destinos[e.key]+botones.length)%botones.length];
  destino.focus();
  destino.click();
}

export function SelectorColor({color,parcial,elegir,error}:Props) {
  const [tocado,tocar]=useState(false);
  const indice=muestras.findIndex(([,hex])=>hex===color.toLowerCase());
  const aviso=error||(tocado&&parcial!==undefined?"Usa 6 caracteres del 0 al 9 o de la A a la F.":"");
  function seleccionar(hex:string) {
    tocar(false);
    elegir(hex);
  }
  return <div className="color-editor">
    <div className="color-heading">
      <h3 id="titulo-color">Color institucional</h3>
      <span aria-live="polite">{muestras[indice]?.[0]??"Personalizado"}</span>
    </div>
    <div className="swatches" role="group" aria-label="Paleta institucional">
      {muestras.map(([nombre,hex],i)=>
        <button type="button" key={hex} style={{backgroundColor:hex,color:textoSobreColor(hex)}}
          aria-pressed={i===indice} aria-label={nombre} title={nombre}
          tabIndex={i===Math.max(0,indice)?0:-1}
          onKeyDown={e=>mover(e,i)} onClick={()=>seleccionar(hex)}>
          {i===indice&&<Check size={19} aria-hidden="true"/>}
        </button>)}
    </div>
    <div className="color-personal">
      <label className="picker">
        <span className="picker-dot" aria-hidden="true"/><Pipette size={16} aria-hidden="true"/>
        Personalizar
        <input type="color" aria-label="Elegir color personalizado" value={color.toLowerCase()}
          onChange={e=>seleccionar(e.currentTarget.value)}/>
      </label>
      <label className="hex-input">
        <span aria-hidden="true">#</span>
        <input name="color" type="text" aria-label="Código hexadecimal" autoComplete="off"
          autoCapitalize="characters" spellCheck={false} placeholder="RRGGBB"
          aria-invalid={!!aviso} aria-describedby={aviso?"error-color":undefined}
          value={(parcial??color).slice(1)} onFocus={e=>e.target.select()} onBlur={()=>tocar(true)}
          onChange={e=>elegir("#"+e.target.value.trim().replace(/^#/,""))}/>
      </label>
    </div>
    {aviso&&<p className="field-error" role="alert" id="error-color">{aviso}</p>}
  </div>;
}
