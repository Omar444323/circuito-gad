import { CabeceraContabilidad } from "@/components/Contabilidad";
import { LeyendaCuentas } from "@/components/LeyendaCuentas";
import { contabilidadDe, planCuentas, tiposAsiento } from "@/lib/contabilidad";

export default async function Leyenda({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const q = await searchParams;
  const { prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const [tipos, cuentas] = await Promise.all([tiposAsiento(), planCuentas()]);
  return (
    <>
      <CabeceraContabilidad actual="/leyenda" prof={prof} grupos={grupos} empresa={empresa} texto="Las cuentas que puedes usar, según el cuadro del Plan General de Contabilidad. Si quieres separar clientes o bancos, añade cifras detrás: 4300001 cuenta como la 430." />
      <LeyendaCuentas cuentas={cuentas} />
      <section className="card"><h2>Qué cuentas lleva cada tipo de asiento</h2>
        <div className="tw"><table className="t"><thead><tr><th>Tipo</th><th>Debe</th><th>Haber</th></tr></thead><tbody>
          {tipos.map((t) => <tr key={t.clave}><td><span className={"chip " + t.color}>{t.nombre}</span></td><td>{t.ayuda_debe}</td><td>{t.ayuda_haber}</td></tr>)}
        </tbody></table></div>
      </section>
    </>
  );
}
