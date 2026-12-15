import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonImprimir } from "@/components/BotonImprimir";
import { FacturaSimplificada, type Simplificada } from "@/components/FacturaSimplificada";
import { miSesion } from "@/lib/sesion";
import { sb } from "@/lib/supabase";

// La misma factura simplificada que tiene el cliente, vista por el negocio que la emitió
export default async function FacturaEmitida({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const yo = await miSesion();
  const s = await sb();
  let q = s.from("gastos_personales").select("*, empresas(nombre, corto), gastos_personales_lineas(*)").eq("id", id);
  if (yo.rol !== "profesora") q = q.eq("proveedor_id", yo.empresa_id as number);
  const { data } = await q.maybeSingle();
  if (!data) notFound();
  return (
    <>
      <div className="note info no-print">Factura emitida a un particular. Es la misma que recibió el cliente: con ella registras la venta y el cobro en tu libro diario.</div>
      <FacturaSimplificada f={data as unknown as Simplificada} />
      <div className="btns no-print"><BotonImprimir /><Link className="btn ghost" href={"/ventas" + (yo.rol === "profesora" ? "?empresa=" + data.proveedor_id : "")} style={{ textDecoration: "none" }}>Ventas a particulares</Link></div>
    </>
  );
}
