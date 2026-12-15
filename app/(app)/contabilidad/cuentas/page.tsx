import Link from "next/link";
import { BotonImprimir } from "@/components/BotonImprimir";
import { CabeceraContabilidad, Cuadre } from "@/components/Contabilidad";
import { BALANCE_INICIAL, FECHA_BALANCE } from "@/lib/balance";
import { contabilidadDe, descuadrados, tieneApertura, type CuentaMayor } from "@/lib/contabilidad";
import { mayorConSaldosIniciales } from "@/lib/estados";
import { fmt } from "@/lib/formato";

const dia = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export default async function Saldos({ searchParams }: { searchParams: Promise<{ empresa?: string; hasta?: string }> }) {
  const q = await searchParams;
  const hasta = dia(q.hasta);
  const { s, prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const [{ data, error }, malos, apertura] = await Promise.all([s.rpc("libro_mayor", { p_empresa: empresa, p_hasta: hasta || null, p_detalle: false }), descuadrados(empresa), tieneApertura(empresa, hasta || undefined)]);
  const conInicial = apertura || !BALANCE_INICIAL[empresa] ? ((data ?? []) as CuentaMayor[]) : mayorConSaldosIniciales((data ?? []) as CuentaMayor[], BALANCE_INICIAL[empresa], FECHA_BALANCE);
  const filas = conInicial.map((c) => ({ ...c, debe: Number(c.debe), haber: Number(c.haber), saldo: Math.round((Number(c.debe) - Number(c.haber)) * 100) / 100 }));
  const suma = (f: (c: (typeof filas)[number]) => number) => filas.reduce((a, c) => a + f(c), 0);
  const q2 = prof ? `empresa=${empresa}&` : "";
  const [debe, haber] = [suma((c) => c.debe), suma((c) => c.haber)];
  return (
    <>
      <CabeceraContabilidad actual="/cuentas" prof={prof} grupos={grupos} empresa={empresa} texto="Balance de sumas y saldos: el saldo inicial facilitado más todas las cuentas que habéis usado, y lo que queda en cada una." />
      <form className="correo-filtros no-print" action="/contabilidad/cuentas">
        {prof && <input type="hidden" name="empresa" value={empresa} />}
        <label>Saldos a fecha de<input className="in" type="date" name="hasta" defaultValue={hasta} /></label><button className="btn ghost">Ver</button>
      </form>
      {error ? <div className="note bad">{error.message}</div> : !filas.length ? <p className="empty">No hay asientos {hasta ? "hasta esa fecha" : "en el diario"}.</p> : <>
        <Cuadre debe={debe} haber={haber} malos={hasta && debe.toFixed(2) === haber.toFixed(2) ? [] : malos} empresa={q2} />
        <section className="card"><div className="tw"><table className="t">
          <thead><tr><th>Cuenta</th><th>Nombre</th><th className="num">Suma debe</th><th className="num">Suma haber</th><th className="num">Saldo deudor</th><th className="num">Saldo acreedor</th></tr></thead>
          <tbody>{filas.map((c) => <tr key={c.cuenta}><td><Link className="ref" href={`/contabilidad/mayor?${q2}cuenta=${c.cuenta}`}>{c.cuenta}</Link></td><td>{c.nombre}</td><td className="num">{fmt(c.debe)}</td><td className="num">{fmt(c.haber)}</td><td className="num">{c.saldo > 0 && fmt(c.saldo)}</td><td className="num">{c.saldo < 0 && fmt(-c.saldo)}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={2}>Total</td><td className="num">{fmt(debe)}</td><td className="num">{fmt(haber)}</td><td className="num">{fmt(suma((c) => Math.max(c.saldo, 0)))}</td><td className="num">{fmt(suma((c) => Math.max(-c.saldo, 0)))}</td></tr></tfoot>
        </table></div></section>
        <div className="btns no-print"><BotonImprimir /></div>
      </>}
    </>
  );
}
