import Link from "next/link";
import { notFound } from "next/navigation";
import { pagarGastoPersonal } from "@/app/acciones-circuito";
import { Catalogo } from "@/components/Catalogo";
import { Form } from "@/components/Form";
import { escaparate } from "@/lib/escaparate";
import { sesionPersonal } from "@/lib/sesion";

export default async function Negocio({ params }: { params: Promise<{ empresa: string }> }) {
  const { empresa } = await params;
  const yo = await sesionPersonal();
  const { productos, activo, saldo } = await escaparate(yo.id);
  const suyos = productos.filter((p) => String(p.empresa_id) === empresa);
  if (!suyos.length) notFound();
  return (
    <>
      <div className="head"><Link href="/personal/comprar">← Todos los negocios</Link><h1>{suyos[0].negocio}</h1><p>{suyos[0].actividad}</p></div>
      {!activo ? <div className="note info">Las compras personales todavía no están activadas por la profesora.</div> : <>
        <Catalogo vendedor={suyos[0].empresa_id} productos={suyos} saldo={saldo} />
        {empresa === "4" && <section className="card"><h2>Pagar un recibo de casa</h2>
          <Form action={pagarGastoPersonal} boton="Pagar el recibo" clase="btn ghost"><div className="row3"><label>Recibo<select className="in" name="tipo"><option value="vivienda">Vivienda</option><option value="suministros">Suministros</option></select></label><label>Concepto<input className="in" name="concepto" maxLength={150} placeholder="Por ejemplo, alquiler de noviembre" required /></label><label>Total del recibo €<input className="in" type="number" min="0.01" step="0.01" name="total" required /></label></div><p className="hint">La vivienda va sin IVA y los suministros con el 21 % incluido.</p></Form>
        </section>}
      </>}
    </>
  );
}
