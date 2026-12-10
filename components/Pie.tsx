import Image from "next/image";
import { cookies } from "next/headers";
import { temaDe } from "@/lib/tema";
import { SelectorTema } from "./SelectorTema";
import centro from "./centro.png";

export function Firma() {
  return <p className="firma" lang="en">Made by Omar Ennaji, a student at <Image src={centro} alt="PlanetaFP and UNIE Universidad" unoptimized /></p>;
}
async function Modo() {
  return <SelectorTema inicial={temaDe((await cookies()).get("tema")?.value)} />;
}

// Al final del menú. La firma de aquí solo se ve en el móvil, al abrirlo; en el ordenador va al pie de la página
export function PieMenu() {
  return <div className="pie-menu"><Modo /><Firma /></div>;
}
// Para las pantallas sin menú. En el móvil, de ellas solo el acceso enseña la firma
export function PieSuelto({ acceso }: { acceso?: boolean }) {
  return <footer className={"pie suelto" + (acceso ? " acceso" : "")}><Modo /><Firma /></footer>;
}
export function Pie() {
  return <footer className="pie"><Firma /></footer>;
}
