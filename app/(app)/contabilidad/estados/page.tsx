import { BotonImprimir } from "@/components/BotonImprimir";
import { CabeceraContabilidad } from "@/components/Contabilidad";
import { BALANCE_INICIAL, FECHA_BALANCE } from "@/lib/balance";
import { contabilidadDe, descuadrados, tieneApertura, type CuentaMayor } from "@/lib/contabilidad";
import { conBalanceInicial, estadosFinancieros, type Masa, type Partida } from "@/lib/estados";
import { fecha, fmt } from "@/lib/formato";

const dia = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

const Filas = ({ partidas }: { partidas: Partida[] }) => <>{partidas.map((x) => <tr key={x.cuenta}><td className="mono">{x.cuenta}</td><td>{x.nombre}</td><td className="num">{fmt(x.importe)}</td></tr>)}</>;
const Masas = ({ masas }: { masas: Masa[] }) => <>{masas.filter((m) => m.partidas.length).map((m) => <tbody key={m.nombre}><tr><th colSpan={2}>{m.nombre}</th><th className="num">{fmt(m.total)}</th></tr><Filas partidas={m.partidas} /></tbody>)}</>;

export default async function EstadosFinancieros({ searchParams }: { searchParams: Promise<{ empresa?: string; hasta?: string }> }) {
  const q = await searchParams;
  const hasta = dia(q.hasta);
  const { s, prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const [{ data, error }, malos, apertura, { data: mod }] = await Promise.all([s.rpc("libro_mayor", { p_empresa: empresa, p_hasta: hasta || null, p_detalle: false }), descuadrados(empresa), tieneApertura(empresa, hasta || undefined), s.from("modulos").select("activo").eq("clave", "cierre").maybeSingle()]);
  // Regla principal de las normas: no se usa lo que no se ha explicado. Se abre con el bloque de fin de ejercicio
  if (!prof && !mod?.activo) return (
    <>
      <CabeceraContabilidad actual="/estados" prof={prof} grupos={grupos} empresa={empresa} texto="Cuenta de pérdidas y ganancias y balance de situación." />
      <div className="note info">Esta parte se abre cuando la profesora active el bloque de fin de ejercicio.</div>
    </>
  );
  const saldos = ((data ?? []) as CuentaMayor[]).map((c) => ({ cuenta: c.cuenta, nombre: c.nombre, debe: Number(c.debe), haber: Number(c.haber) }));
  // Sin asiento de apertura se parte del balance del punto 10, que no está en el diario (decisión 59)
  const inicial = !apertura && BALANCE_INICIAL[empresa];
  const e = estadosFinancieros(inicial ? conBalanceInicial(saldos, inicial) : saldos);
  const cuadra = e.totalActivo.toFixed(2) === e.totalPatrimonioPasivo.toFixed(2);
  return (
    <>
      <CabeceraContabilidad actual="/estados" prof={prof} grupos={grupos} empresa={empresa} texto="Cuenta de pérdidas y ganancias y balance de situación, calculados con vuestros asientos." />
      <form className="correo-filtros no-print" action="/contabilidad/estados">
        {prof && <input type="hidden" name="empresa" value={empresa} />}
        <label>A fecha de<input className="in" type="date" name="hasta" defaultValue={hasta} /></label><button className="btn ghost">Ver</button>
      </form>
      {error ? <div className="note bad">{error.message}</div> : <>
        {prof && !mod?.activo && <div className="note warn">Los grupos todavía no ven esta pestaña: se abre al activar el bloque de fin de ejercicio.</div>}
        <div className="note info">{inicial
          ? <>No hay asiento de apertura, así que se parte del balance inicial del {fecha(FECHA_BALANCE)} que facilita la profesora, y se le suman los asientos.</>
          : <>Se parte de vuestro asiento de apertura. El balance inicial de la profesora no se suma para no contarlo dos veces.</>}
          {" "}El resultado sale de los grupos 6 y 7 sin regularizar. Solo es tan bueno como los asientos: si hay un importe mal, aquí también lo estará.</div>
        {malos.length > 0 && <div className="note bad">Hay {malos.length} {malos.length === 1 ? "asiento que descuadra" : "asientos que descuadran"}, así que el balance no puede cuadrar. Corrígelos en el libro diario.</div>}
        <section className="card"><h3>Cuenta de pérdidas y ganancias</h3><div className="tw"><table className="t">
          <tbody><tr><th colSpan={2}>Ingresos</th><th className="num">{fmt(e.totalIngresos)}</th></tr><Filas partidas={e.ingresos} /></tbody>
          <tbody><tr><th colSpan={2}>Gastos</th><th className="num">{fmt(e.totalGastos)}</th></tr><Filas partidas={e.gastos} /></tbody>
          <tfoot><tr><td colSpan={2}>{e.resultado >= 0 ? "Beneficio" : "Pérdida"} del ejercicio</td><td className="num">{fmt(e.resultado)}</td></tr></tfoot>
        </table></div></section>
        <section className="card"><h3>Balance de situación</h3>
          {!cuadra && <div className="note warn">El activo y el patrimonio neto más el pasivo no coinciden: hay una diferencia de {fmt(Math.abs(e.totalActivo - e.totalPatrimonioPasivo))}.</div>}
          <div className="tw"><table className="t"><thead><tr><th colSpan={3}>Activo</th></tr></thead><Masas masas={e.activo} /><tfoot><tr><td colSpan={2}>Total activo</td><td className="num">{fmt(e.totalActivo)}</td></tr></tfoot></table></div>
          <div className="tw"><table className="t"><thead><tr><th colSpan={3}>Patrimonio neto y pasivo</th></tr></thead><Masas masas={e.patrimonioPasivo} /><tfoot><tr><td colSpan={2}>Total patrimonio neto y pasivo</td><td className="num">{fmt(e.totalPatrimonioPasivo)}</td></tr></tfoot></table></div>
        </section>
        <div className="btns no-print"><BotonImprimir /></div>
      </>}
    </>
  );
}
