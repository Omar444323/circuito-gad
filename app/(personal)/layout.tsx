import Link from "next/link";
import { salir } from "../acciones";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha } from "@/lib/formato";
import "../circuito.css";

// La parte de la persona: sin nada de la empresa
export default async function LayoutPersonal({ children }: { children: React.ReactNode }) {
  const yo = await sesionPersonal();
  const prof = yo.rol === "profesora";
  const s = await sb();
  const { data: hoy } = await s.rpc("hoy");
  const nav: [string, string][] = [["/personal", "Mi cuenta"], ["/personal/comprar", "Comprar"], ["/personal/facturas", "Mis facturas"]];
  if (!prof) nav.push(["/personal/prestamo", "Préstamo"]);
  nav.push(["/personal/clave", "Mi contraseña"]);
  return (
    <>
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
        <nav className="side" aria-label="Secciones">{nav.map(([h, l]) => <Link key={h} href={h}>{l}</Link>)}</nav>
        <main>{children}</main>
      </div>
    </>
  );
}
