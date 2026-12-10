import Link from "next/link";
import { salir } from "../acciones";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha } from "@/lib/formato";
import { menuPersonal } from "@/lib/menu";
import { MenuLateral } from "@/components/MenuLateral";
import { Pie, PieMenu } from "@/components/Pie";
import "../circuito.css";

// La parte de la persona: sin nada de la empresa
export default async function LayoutPersonal({ children }: { children: React.ReactNode }) {
  const yo = await sesionPersonal();
  const prof = yo.rol === "profesora";
  const s = await sb();
  const { data: hoy } = await s.rpc("hoy");
  return (
    <div className="pantalla">
      <header className="top">
        <div className="brand">Circuito <span>GAD</span></div>
        <div className="today">{fecha(hoy as string)}</div>
        <div className="who">
          <div style={{ textAlign: "right" }}><span className="lbl">Cuenta personal</span><strong>{yo.nombre}</strong></div>
          {prof && <Link className="btn ghost sm" href="/" style={{ textDecoration: "none" }}>Volver al panel</Link>}
          <form action={salir}><button className="btn ghost sm">Salir</button></form>
        </div>
      </header>
      <div className="shell">
        <MenuLateral menu={menuPersonal(prof)}><PieMenu /></MenuLateral>
        <main>{children}</main>
      </div>
      <Pie />
    </div>
  );
}
