import Link from "next/link";
import { fecha, fmt } from "@/lib/formato";
import type { Asiento, Revision, TipoAsiento } from "@/lib/contabilidad";

const PESTANAS: [string, string][] = [["", "Libro diario"], ["/mayor", "Libro mayor"], ["/cuentas", "Cuentas y saldos"], ["/estados", "Resultado y balance"], ["/cierre", "Cierre del ejercicio"], ["/leyenda", "Leyenda de cuentas"]];

// Título, pestañas y, para la profesora, la empresa que está mirando
export function CabeceraContabilidad({ actual, texto, prof, grupos, empresa }: { actual: string; texto: string; prof: boolean; grupos: { id: number; corto: string }[]; empresa: number }) {
  const q = prof ? "?empresa=" + empresa : "";
  return (
    <>
      <div className="head"><h1>Contabilidad</h1><p>{texto}</p></div>
      <nav className="pestanas no-print" aria-label="Partes de la contabilidad">{PESTANAS.map(([r, l]) => <Link key={r} href={"/contabilidad" + r + q} aria-current={r === actual ? "page" : undefined}>{l}</Link>)}</nav>
      {prof && actual !== "/leyenda" && <form className="correo-filtros no-print" action={"/contabilidad" + actual}><label>Empresa<select className="in" name="empresa" defaultValue={empresa} key={empresa}>{grupos.map((e) => <option key={e.id} value={e.id}>{e.corto}</option>)}</select></label><button className="btn ghost">Ver</button></form>}
    </>
  );
}

export function Revisiones({ avisos }: { avisos: Revision[] }) {
  const errores = avisos.filter((a) => a.nivel === "error");
  const resto = avisos.filter((a) => a.nivel === "aviso");
  return (
    <>
      {errores.length > 0 && <ul className="revision bad">{errores.map((a) => <li key={a.texto}>{a.texto}</li>)}</ul>}
      {resto.length > 0 && <ul className="revision warn">{resto.map((a) => <li key={a.texto}>{a.texto}</li>)}</ul>}
    </>
  );
}

const suma = (a: Asiento, lado: string) => a.apuntes.filter((x) => x.lado === lado).reduce((t, x) => t + Number(x.importe), 0);

// Vista 1: el debe a la izquierda y el haber a la derecha, con los importes en los extremos
function Clasica({ a }: { a: Asiento }) {
  const debe = a.apuntes.filter((x) => x.lado === "debe");
  const haber = a.apuntes.filter((x) => x.lado === "haber");
  return (
    <div className="tw"><table className="clasica">
      <thead><tr><th className="num">Importe</th><th>Debe</th><th>Haber</th><th className="num">Importe</th></tr></thead>
      <tbody>{Array.from({ length: Math.max(debe.length, haber.length) }, (_, i) => (
        <tr key={i}><td className="num">{debe[i] && fmt(debe[i].importe)}</td><td>{debe[i] && <>({debe[i].cuenta}) {debe[i].nombre}</>}</td><td>{haber[i] && <>({haber[i].cuenta}) {haber[i].nombre}</>}</td><td className="num">{haber[i] && fmt(haber[i].importe)}</td></tr>
      ))}</tbody>
      <tfoot><tr><td className="num">{fmt(suma(a, "debe"))}</td><td colSpan={2}><strong>{a.concepto}</strong></td><td className="num">{fmt(suma(a, "haber"))}</td></tr></tfoot>
    </table></div>
  );
}

// Vista 2: una fila por cuenta, con columnas de debe y haber. Lo del haber va sangrado
function Tabla({ a }: { a: Asiento }) {
  return (
    <div className="tw"><table className="t asiento-t">
      <thead><tr><th>Cuenta</th><th className="num">Debe</th><th className="num">Haber</th></tr></thead>
      <tbody>{a.apuntes.map((x) => <tr key={x.id}><td className={x.lado === "haber" ? "sangrada" : undefined}><span className="ref">{x.cuenta}</span> {x.nombre}</td><td className="num">{x.lado === "debe" && fmt(x.importe)}</td><td className="num">{x.lado === "haber" && fmt(x.importe)}</td></tr>)}</tbody>
      <tfoot><tr><td>Total</td><td className="num">{fmt(suma(a, "debe"))}</td><td className="num">{fmt(suma(a, "haber"))}</td></tr></tfoot>
    </table></div>
  );
}

export function TarjetaAsiento({ a, tipo, vista, children }: { a: Asiento; tipo?: TipoAsiento; vista: string; children?: React.ReactNode }) {
  const mal = a.con_error && !a.anulado_en;
  const ordenado = { ...a, apuntes: [...a.apuntes].sort((x, y) => x.orden - y.orden) };
  return (
    <article id={"a" + a.id} className={"asiento " + (tipo?.color ?? "off") + (mal ? " mal" : "") + (a.anulado_en ? " anulado" : "")}>
      <header>
        <div><span className="lbl">Asiento {a.num} · {fecha(a.fecha)}{a.documento && <> · Doc. {a.documento}</>}</span><h3>{a.concepto}</h3></div>
        <span className="btns"><span className={"chip " + (tipo?.color ?? "off")}>{tipo?.nombre ?? a.tipo}</span>{a.anulado_en && <span className="chip off">Anulado</span>}{mal && <span className="exclama" role="img" aria-label="Asiento con errores" title="Asiento con errores">!</span>}</span>
      </header>
      {vista === "tabla" ? <Tabla a={ordenado} /> : <Clasica a={ordenado} />}
      {!a.anulado_en && <Revisiones avisos={a.avisos} />}
      <footer><span>Elaboró {a.elaboro_nombre}{a.cambio_nombre && ` · corrigió ${a.cambio_nombre}`} · {a.revisado_nombre ? `revisó ${a.revisado_nombre}` : "sin revisar"}{a.anulado_nombre && ` · anuló ${a.anulado_nombre}`}</span>{children}</footer>
    </article>
  );
}

// Si la suma de todo el debe no es la del haber, dice en qué asientos está el fallo
export function Cuadre({ debe, haber, malos, empresa }: { debe: number; haber: number; malos: { id: number; num: number }[]; empresa: string }) {
  const dif = Math.round((debe - haber) * 100) / 100;
  if (!dif && !malos.length) return <div className="note good">Las cuentas cuadran: el debe y el haber suman {fmt(debe)}.</div>;
  return (
    <div className="note bad"><strong>{dif ? "Las cuentas no cuadran." : "Las cuentas suman lo mismo, pero hay asientos descuadrados que se compensan."}</strong> El debe suma {fmt(debe)} y el haber {fmt(haber)}.
      {malos.length > 0 && <> Revisa {malos.length === 1 ? "el asiento" : "los asientos"} {malos.map((m, i) => <span key={m.id}>{i > 0 && ", "}<Link href={`/contabilidad?${empresa}ver=${m.num}`}>{m.num}</Link></span>)}.</>}
    </div>
  );
}
