import Link from "next/link";
import { redirect } from "next/navigation";
import { AsientoEditor } from "@/components/AsientoEditor";
import { contabilidadDe, planCuentas, tiposAsiento, documentosParaAsiento } from "@/lib/contabilidad";

export default async function NuevoAsiento({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams;
  const { s, prof } = await contabilidadDe();
  if (prof) redirect("/contabilidad");
  const [tipos, cuentas, { data: hoy }] = await Promise.all([tiposAsiento(), planCuentas(), s.rpc("hoy")]);
  return (
    <>
      <div className="head"><Link href={"/contabilidad?vista=" + (vista === "tabla" ? "tabla" : "clasica")}>← Libro diario</Link><h1>Nuevo asiento</h1><p>Elige primero el tipo: así la app sabe qué cuentas esperar. Si dudas con un número, míralo en la <Link href="/contabilidad/leyenda">leyenda</Link>.</p></div>
      <AsientoEditor documentos={await documentosParaAsiento()} tipos={tipos} cuentas={cuentas} hoy={hoy as string} vista={vista ?? ""} />
    </>
  );
}
