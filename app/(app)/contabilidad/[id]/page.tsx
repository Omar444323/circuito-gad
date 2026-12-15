import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AsientoEditor } from "@/components/AsientoEditor";
import { Revisiones } from "@/components/Contabilidad";
import { contabilidadDe, planCuentas, tiposAsiento, type Asiento, documentosParaAsiento } from "@/lib/contabilidad";

export default async function EditarAsiento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vista?: string }> }) {
  const { id } = await params;
  const { vista } = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { s, prof, empresa } = await contabilidadDe();
  if (prof) redirect("/contabilidad");
  const [{ data }, tipos, cuentas, { data: hoy }] = await Promise.all([
    s.from("asientos").select("*, apuntes(*)").eq("id", id).eq("empresa_id", empresa).is("anulado_en", null).maybeSingle(),
    tiposAsiento(), planCuentas(), s.rpc("hoy"),
  ]);
  if (!data) notFound();
  const a = data as unknown as Asiento;
  return (
    <>
      <div className="head"><Link href={"/contabilidad?vista=" + (vista === "tabla" ? "tabla" : "clasica")}>← Libro diario</Link><h1>Asiento {a.num}</h1></div>
      {a.avisos.length > 0 && <section className="card stack"><h2>Cómo quedó guardado</h2><Revisiones avisos={a.avisos} /></section>}
      <AsientoEditor documentos={await documentosParaAsiento()} tipos={tipos} cuentas={cuentas} hoy={hoy as string} vista={vista ?? ""} asiento={a} />
    </>
  );
}
