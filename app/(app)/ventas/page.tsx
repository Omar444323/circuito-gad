import Link from "next/link";
import { miSesion } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha, fmt } from "@/lib/formato";

type Fila = { id: number; num: string; fecha: string; comprador_nombre: string; descripcion: string; base: number; cuota: number; total: number };
// Los negocios que venden a particulares: el G4 y el G6 a todos, del G1 al G3 solo a la profesora
const VENDEN = [1, 2, 3, 4, 6];

export default async function VentasParticulares({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const q = await searchParams;
  const yo = await miSesion();
  const prof = yo.rol === "profesora";
  const s = await sb();
  const { data: emp } = await s.from("empresas").select("id, corto").in("id", VENDEN).order("id");
  const empresa = prof ? (VENDEN.includes(Number(q.empresa)) ? Number(q.empresa) : 6) : (yo.empresa_id as number);
  const { data } = await s.from("gastos_personales").select("id, num, fecha, comprador_nombre, descripcion, base, cuota, total").eq("proveedor_id", empresa).order("id", { ascending: false });
  const facturas = (data ?? []) as Fila[];
  const suma = (k: "base" | "cuota" | "total") => facturas.reduce((a, f) => a + Number(f[k]), 0);
  return (
    <>
      <div className="head"><h1>Ventas a particulares</h1><p>Cada compra de un particular deja la factura simplificada a los dos: el cliente la tiene en Mis facturas y el negocio, aquí, como factura emitida.</p></div>
      {prof && <section className="card"><form className="correo-filtros" action="/ventas">
        <label>Negocio<select className="in" name="empresa" defaultValue={empresa}>{(emp ?? []).map((e) => <option key={e.id} value={e.id}>{e.corto}</option>)}</select></label>
        <button className="btn ghost">Ver</button>
      </form></section>}
      <section className="card"><h2>{facturas.length} {facturas.length === 1 ? "factura emitida" : "facturas emitidas"}</h2>
        {facturas.length ? <div className="tw"><table className="t"><thead><tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th>Concepto</th><th className="num">Base</th><th className="num">IVA</th><th className="num">Total</th></tr></thead><tbody>
          {facturas.map((f) => <tr key={f.id}><td><Link className="ref" href={"/ventas/" + f.id}>{f.num}</Link></td><td className="mono">{fecha(f.fecha)}</td><td>{f.comprador_nombre}</td><td>{f.descripcion}</td><td className="num">{fmt(f.base)}</td><td className="num">{fmt(f.cuota)}</td><td className="num">{fmt(f.total)}</td></tr>)}
          <tr><td colSpan={4}><strong>Total</strong></td><td className="num"><strong>{fmt(suma("base"))}</strong></td><td className="num"><strong>{fmt(suma("cuota"))}</strong></td><td className="num"><strong>{fmt(suma("total"))}</strong></td></tr>
        </tbody></table></div> : <p className="empty">Ningún particular ha comprado todavía.</p>}
      </section>
    </>
  );
}
