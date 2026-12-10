import Link from "next/link";
import { anularAsiento, marcarRevisado } from "@/app/acciones-contabilidad";
import { BotonImprimir } from "@/components/BotonImprimir";
import { CabeceraContabilidad, TarjetaAsiento } from "@/components/Contabilidad";
import { Form } from "@/components/Form";
import { contabilidadDe, tiposAsiento, type Asiento } from "@/lib/contabilidad";

const POR_PAGINA = 50;
const dia = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
type Q = { empresa?: string; vista?: string; tipo?: string; desde?: string; hasta?: string; fallos?: string; pagina?: string; ver?: string; guardado?: string };

export default async function Diario({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const { s, prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const tipos = await tiposAsiento();
  const vista = q.vista === "tabla" ? "tabla" : "clasica";
  const tipo = tipos.some((t) => t.clave === q.tipo) ? (q.tipo as string) : "";
  const [desde, hasta] = [dia(q.desde), dia(q.hasta)];
  const ver = /^\d{1,9}$/.test(q.ver ?? "") ? Number(q.ver) : null;
  const pagina = /^\d{1,5}$/.test(q.pagina ?? "") ? Math.max(1, Number(q.pagina)) : 1;

  let c = s.from("asientos").select("*, apuntes(*)", { count: "exact" }).eq("empresa_id", empresa);
  if (ver) c = c.eq("num", ver);
  else {
    if (tipo) c = c.eq("tipo", tipo);
    if (desde) c = c.gte("fecha", desde);
    if (hasta) c = c.lte("fecha", hasta);
    if (q.fallos) c = c.eq("con_error", true).is("anulado_en", null);
  }
  const [{ data, count, error }, { count: malos }] = await Promise.all([
    c.order("fecha", { ascending: false }).order("num", { ascending: false }).range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    s.from("asientos").select("id", { count: "exact", head: true }).eq("empresa_id", empresa).eq("con_error", true).is("anulado_en", null),
  ]);
  const asientos = (data ?? []) as unknown as Asiento[];
  const paginas = Math.ceil((count ?? 0) / POR_PAGINA);
  const url = (x: Record<string, string>) => "/contabilidad?" + new URLSearchParams(Object.entries({ ...(prof && { empresa: String(empresa) }), vista, tipo, desde, hasta, fallos: q.fallos ? "1" : "", ver: ver ? String(ver) : "", ...x }).filter(([, v]) => v)).toString();
  return (
    <>
      <CabeceraContabilidad actual="" prof={prof} grupos={grupos} empresa={empresa} texto={prof ? "El diario que escribe cada grupo. Los asientos con fallos llevan una exclamación y la explicación." : "Aquí escribes los asientos de tu empresa a mano. La app no contabiliza nada sola, solo te avisa si algo está mal."} />
      {q.guardado && asientos[0] && (asientos[0].con_error ? <div className="note warn" role="status">Guardado, pero tiene fallos: míralos debajo y corrígelo.</div> : <div className="note good" role="status">Asiento guardado.</div>)}
      <div className="btns no-print" style={{ justifyContent: "space-between" }}>
        {!prof ? <Link className="btn" href={"/contabilidad/nuevo?vista=" + vista} style={{ textDecoration: "none" }}>Nuevo asiento</Link> : <span />}
        <span className="selector" role="group" aria-label="Forma de ver los asientos"><Link href={url({ vista: "clasica", pagina: String(pagina) })} aria-current={vista === "clasica" ? "true" : undefined}>Debe | Haber</Link><Link href={url({ vista: "tabla", pagina: String(pagina) })} aria-current={vista === "tabla" ? "true" : undefined}>Tabla</Link></span>
      </div>
      {(malos ?? 0) > 0 && !q.fallos && !ver && <div className="note bad no-print"><span className="exclama" aria-hidden="true">!</span> {malos === 1 ? "Hay 1 asiento con fallos." : `Hay ${malos} asientos con fallos.`} <Link href={url({ fallos: "1" })}>Ver solo esos</Link></div>}
      {ver ? <p className="no-print"><Link href={url({ ver: "" })}>← Ver todo el diario</Link></p> : <form className="correo-filtros no-print" action="/contabilidad">
        {prof && <input type="hidden" name="empresa" value={empresa} />}<input type="hidden" name="vista" value={vista} />
        <label>Tipo<select className="in" name="tipo" defaultValue={tipo}><option value="">Todos</option>{tipos.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}</select></label>
        <label>Desde<input className="in" type="date" name="desde" defaultValue={desde} /></label>
        <label>Hasta<input className="in" type="date" name="hasta" defaultValue={hasta} /></label>
        <label className="check"><input type="checkbox" name="fallos" value="1" defaultChecked={!!q.fallos} /> Solo con fallos</label>
        <button className="btn ghost">Filtrar</button>
      </form>}
      {error ? <div className="note bad">{error.message}</div> : asientos.length ? <div className="diario">{asientos.map((a) => (
        <TarjetaAsiento key={a.id} a={a} tipo={tipos.find((t) => t.clave === a.tipo)} vista={vista}>
          {!prof && !a.anulado_en && <span className="btns no-print"><Link className="btn ghost sm" href={`/contabilidad/${a.id}?vista=${vista}`} style={{ textDecoration: "none" }}>{a.con_error ? "Corregir" : "Editar"}</Link>
            {!a.revisado_nombre && <Form action={marcarRevisado} boton="Marcar revisado" clase="btn ghost sm"><input type="hidden" name="asiento" value={a.id} /></Form>}
            <details className="anular"><summary className="btn ghost sm">Anular</summary><Form action={anularAsiento} boton="Sí, anular" clase="btn danger sm"><input type="hidden" name="asiento" value={a.id} /><p className="hint">Seguirá en el diario, pero no contará en el mayor.</p></Form></details></span>}
        </TarjetaAsiento>
      ))}</div> : <p className="empty">{tipo || desde || hasta || q.fallos || ver ? "No hay asientos con este filtro." : prof ? "Este grupo todavía no ha escrito ningún asiento." : "Todavía no hay asientos. El saldo inicial facilitado ya está en el mayor: empieza por la primera operación."}</p>}
      {paginas > 1 && <div className="btns no-print">{pagina > 1 && <Link href={url({ pagina: String(pagina - 1) })}>← Más recientes</Link>}<span className="muted">Página {pagina} de {paginas}</span>{pagina < paginas && <Link href={url({ pagina: String(pagina + 1) })}>Más antiguos →</Link>}</div>}
      {asientos.length > 0 && <div className="btns no-print"><BotonImprimir /></div>}
    </>
  );
}
