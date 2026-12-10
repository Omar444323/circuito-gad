import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonImprimir } from "@/components/BotonImprimir";
import { FacturaSimplificada, type Simplificada } from "@/components/FacturaSimplificada";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";

export default async function VerFactura({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nueva?: string }> }) {
  const { id } = await params;
  const { nueva } = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const yo = await sesionPersonal();
  const s = await sb();
  const { data } = await s.from("gastos_personales").select("*, empresas(nombre, corto), gastos_personales_lineas(*)").eq("id", id).eq("perfil_id", yo.id).maybeSingle();
  if (!data) notFound();
  return (
    <>
      {nueva && <div className="note good no-print" role="status">Pagado. Esta es tu factura simplificada y queda guardada en Mis facturas.</div>}
      <FacturaSimplificada f={data as unknown as Simplificada} />
      <div className="btns no-print"><BotonImprimir /><Link className="btn ghost" href="/personal/facturas" style={{ textDecoration: "none" }}>Mis facturas</Link><Link className="btn ghost" href="/personal/comprar" style={{ textDecoration: "none" }}>Seguir comprando</Link></div>
    </>
  );
}
