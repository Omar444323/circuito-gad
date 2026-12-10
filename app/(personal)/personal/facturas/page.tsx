import Link from "next/link";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha, fmt } from "@/lib/formato";

type Fila = { id: number; num: string; fecha: string; descripcion: string; total: number; empresas: { nombre: string } | null };

export default async function MisFacturas() {
  const yo = await sesionPersonal();
  const s = await sb();
  const { data } = await s.from("gastos_personales").select("id, num, fecha, descripcion, total, empresas(nombre)").eq("perfil_id", yo.id).order("id", { ascending: false });
  const facturas = (data ?? []) as unknown as Fila[];
  return (
    <>
      <div className="head"><h1>Mis facturas</h1><p>Cada compra deja su factura simplificada. Ábrela para verla, imprimirla o guardarla como PDF.</p></div>
      <section className="card">
        {facturas.length ? <div className="tw"><table className="t"><thead><tr><th>Factura</th><th>Fecha</th><th>Negocio</th><th>Concepto</th><th className="num">Total</th></tr></thead><tbody>
          {facturas.map((f) => <tr key={f.id}><td><Link className="ref" href={"/personal/facturas/" + f.id}>{f.num}</Link></td><td className="mono">{fecha(f.fecha)}</td><td>{f.empresas?.nombre}</td><td>{f.descripcion}</td><td className="num">{fmt(f.total)}</td></tr>)}
        </tbody></table></div> : <p className="empty">Todavía no has comprado nada. <Link href="/personal/comprar">Ver los negocios</Link></p>}
      </section>
    </>
  );
}
