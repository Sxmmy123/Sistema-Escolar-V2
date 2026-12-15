export function Marca({principal = false}: {principal?: boolean}) {
  const Titulo = principal ? "h1" : "span";
  return <div className="wordmark">
    <img src="./images/amanecer.svg" alt="" width="104" height="88"/>
    <Titulo>Sistema <b>Escolar</b></Titulo>
  </div>;
}
