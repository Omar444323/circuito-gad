import Link from "next/link";
import { BotonImprimir } from "@/components/BotonImprimir";
import { CabeceraContabilidad, Cuadre } from "@/components/Contabilidad";
import { BALANCE_INICIAL, FECHA_BALANCE } from "@/lib/balance";
import { contabilidadDe, descuadrados, tieneApertura, type CuentaMayor, type Lado } from "@/lib/contabilidad";
import { mayorConSaldosIniciales } from "@/lib/estados";
import { fecha, fmt } from "@/lib/formato";

export default async function Mayor({ searchParams }: { searchParams: Promise<{ empresa?: string; cuenta?: string }> }) {
  const q = await searchParams;
  const { s, prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const [{ data, error }, malos, apertura] = await Promise.all([s.rpc("libro_mayor", { p_empresa: empresa }), descuadrados(empresa), tieneApertura(empresa)]);
  // Puntos 10 y 11: sin asiento de apertura, cada mayor empieza con el saldo inicial facilitado
  const todas = apertura || !BALANCE_INICIAL[empresa] ? ((data ?? []) as CuentaMayor[]) : mayorConSaldosIniciales((data ?? []) as CuentaMayor[], BALANCE_INICIAL[empresa], FECHA_BALANCE);
  const cuenta = todas.some((c) => c.cuenta === q.cuenta) ? (q.cuenta as string) : "";
  const cuentas = cuenta ? todas.filter((c) => c.cuenta === cuenta) : todas;
  const suma = (k: Lado) => todas.reduce((a, c) => a + Number(c[k]), 0);
  const q2 = prof ? `empresa=${empresa}&` : "";
  const lado = (c: CuentaMayor, l: Lado) => (c.movimientos ?? []).filter((m) => m.lado === l).map((m, i) => (
    <li key={i}>{m.num === 0 ? <span>{m.concepto} <span className="muted">{fecha(m.fecha)}</span></span> : <span><Link href={`/contabilidad?${q2}ver=${m.num}`} title={m.concepto} className={m.con_error ? "neg" : undefined}>{m.con_error && "! "}Asiento {m.num}</Link> <span className="muted">{fecha(m.fecha)}</span></span>}<span className="num">{fmt(m.importe)}</span></li>
  ));
  return (
    <>
      <CabeceraContabilidad actual="/mayor" prof={prof} grupos={grupos} empresa={empresa} texto="Cada cuenta con todos sus apuntes: el saldo inicial facilitado del 01/11/2026 y lo que hay en el diario, sin los asientos anulados." />
      {error ? <div className="note bad">{error.message}</div> : !todas.length ? <p className="empty">Todavía no hay asientos en el diario.</p> : <>
        <Cuadre debe={suma("debe")} haber={suma("haber")} malos={malos} empresa={q2} />
        <form className="correo-filtros no-print" action="/contabilidad/mayor">
          {prof && <input type="hidden" name="empresa" value={empresa} />}
          <label>Cuenta<select className="in" name="cuenta" defaultValue={cuenta} key={cuenta}><option value="">Todas</option>{todas.map((c) => <option key={c.cuenta} value={c.cuenta}>{c.cuenta} · {c.nombre}</option>)}</select></label>
          <button className="btn ghost">Ver</button>
        </form>
        <div className="mayor">{cuentas.map((c) => {
          const saldo = Math.round((Number(c.debe) - Number(c.haber)) * 100) / 100;
          return (
            <section className="card cuenta-t" key={c.cuenta}>
              <h2><span className="ref">{c.cuenta}</span> {c.nombre}</h2>
              <div className="te"><div><h3>Debe</h3><ul>{lado(c, "debe")}</ul></div><div><h3>Haber</h3><ul>{lado(c, "haber")}</ul></div></div>
              <div className="te sumas"><div className="num">{fmt(c.debe)}</div><div className="num">{fmt(c.haber)}</div></div>
              <p><strong>{saldo === 0 ? "Saldada" : `Saldo ${saldo > 0 ? "deudor" : "acreedor"}: ${fmt(Math.abs(saldo))}`}</strong></p>
            </section>
          );
        })}</div>
        <div className="btns no-print"><BotonImprimir /></div>
      </>}
    </>
  );
}
