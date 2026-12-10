import { fecha, fmt } from "@/lib/formato";

type Linea = { id: number; descripcion: string; unidades: number; precio: number; iva: number; base: number; cuota: number; total: number };
export type Simplificada = { num: string; fecha: string; comprador_nombre: string; total: number; justificante: string; empresas: { nombre: string; corto: string } | null; gastos_personales_lineas: Linea[] };
const pc = (v: number) => String(Number(v)).replace(".", ",");

// Precios con el IVA incluido y, debajo, el desglose por tipo
export function FacturaSimplificada({ f }: { f: Simplificada }) {
  const lineas = [...f.gastos_personales_lineas].sort((a, b) => a.id - b.id);
  const tipos = [...new Set(lineas.map((l) => Number(l.iva)))].sort((a, b) => b - a).map((iva) => {
    const suyas = lineas.filter((l) => Number(l.iva) === iva);
    return { iva, base: suyas.reduce((a, l) => a + Number(l.base), 0), cuota: suyas.reduce((a, l) => a + Number(l.cuota), 0) };
  });
  return (
    <article className="doc simplificada"><header className="doc-h"><div><div className="doc-t">Factura simplificada</div><div className="mono doc-n">{f.num}</div></div><span className="stamp good">Pagada</span></header>
      <div className="parties">
        <div><span className="lbl">Emisor</span><strong>{f.empresas?.nombre}</strong><span className="muted">{f.empresas?.corto}</span></div>
        <div><span className="lbl">Cliente</span><strong>{f.comprador_nombre}</strong></div>
        <div><span className="lbl">Fecha</span><strong className="mono">{fecha(f.fecha)}</strong></div>
      </div>
      <div className="tw"><table className="t"><thead><tr><th>Descripción</th><th className="num">Uds</th><th className="num">Precio</th><th className="num">Importe</th></tr></thead><tbody>
        {lineas.map((l) => <tr key={l.id}><td>{l.descripcion}</td><td className="num">{pc(l.unidades)}</td><td className="num">{fmt(l.precio)}</td><td className="num">{fmt(l.total)}</td></tr>)}
      </tbody></table></div>
      <div className="tot"><dl className="dl">
        {tipos.map((t) => <div key={t.iva} style={{ display: "contents" }}><dt>{t.iva ? `Base al ${pc(t.iva)} %` : "Base sin IVA"}</dt><dd>{fmt(t.base)}</dd>{t.iva > 0 && <><dt>IVA {pc(t.iva)} %</dt><dd>{fmt(t.cuota)}</dd></>}</div>)}
        <dt className="grand">{tipos.some((t) => t.iva > 0) ? "Total, IVA incluido" : "Total"}</dt><dd className="grand">{fmt(f.total)}</dd></dl></div>
      <p className="hint">Pagado con la cuenta personal. Justificante del banco <span className="mono">{f.justificante}</span>.</p>
    </article>
  );
}
