import Link from "next/link";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha, fmt } from "@/lib/formato";

type Mov = { id: number; fecha: string; concepto: string; importe: number; saldo: number; justificante: string | null };
type Nomina = { id: number; num: string; mes: string; bruto: number; ss_trabajador: number; irpf: number; liquido: number; empresas: { nombre: string } | null };

export default async function MiCuentaPersonal() {
  const yo = await sesionPersonal();
  const prof = yo.rol === "profesora";
  const s = await sb();
  const [{ data: movs }, { data: nom }] = await Promise.all([
    s.from("movimientos_personales").select("*").eq("perfil_id", yo.id).order("id", { ascending: false }),
    s.from("nominas").select("id, num, mes, bruto, ss_trabajador, irpf, liquido, empresas(nombre)").eq("trabajador_id", yo.id).order("mes", { ascending: false }),
  ]);
  const movimientos = (movs ?? []) as unknown as Mov[];
  const nominas = (nom ?? []) as unknown as Nomina[];
  return (
    <>
      <div className="head"><h1>Hola, {yo.nombre}</h1><p>{prof ? "Tu cuenta personal, aparte del panel. Puedes comprar en todos los negocios." : "Además de trabajar, eres consumidor. Aquí solo está lo tuyo: lo ves tú y la profesora. Para trabajar en la empresa, entra con la cuenta del grupo."}</p></div>
      <div className="kpis"><div className="kpi"><span className="lbl">Saldo personal</span><span className="v">{fmt(movimientos[0]?.saldo ?? 0)}</span></div></div>
      <div className="btns"><Link className="btn" href="/personal/comprar" style={{ textDecoration: "none" }}>Ir a comprar</Link><Link className="btn ghost" href="/personal/facturas" style={{ textDecoration: "none" }}>Mis facturas</Link></div>
      {!prof && <section className="card"><h2>Mis nóminas</h2>
        {nominas.length ? <div className="tw"><table className="t"><thead><tr><th>Nómina</th><th>Mes</th><th>Empresa</th><th className="num">Bruto</th><th className="num">Seg. Social</th><th className="num">IRPF</th><th className="num">Líquido</th></tr></thead><tbody>
          {nominas.map((n) => <tr key={n.id}><td className="ref">{n.num}</td><td className="mono">{n.mes.slice(5, 7)}/{n.mes.slice(0, 4)}</td><td>{n.empresas?.nombre}</td><td className="num">{fmt(n.bruto)}</td><td className="num">{fmt(n.ss_trabajador)}</td><td className="num">{fmt(n.irpf)}</td><td className="num"><strong>{fmt(n.liquido)}</strong></td></tr>)}
        </tbody></table></div> : <p className="empty">Todavía no has cobrado ninguna nómina. La emite tu empresa.</p>}
      </section>}
      <section className="card"><h2>Movimientos</h2>
        {movimientos.length ? <div className="tw"><table className="t"><thead><tr><th>Fecha</th><th>Concepto</th><th>Justificante</th><th className="num">Importe</th><th className="num">Saldo</th></tr></thead><tbody>
          {movimientos.map((m) => <tr key={m.id}><td className="mono">{fecha(m.fecha)}</td><td>{m.concepto}</td><td className="ref">{m.justificante}</td><td className={"num " + (Number(m.importe) < 0 ? "neg" : "pos")}>{fmt(m.importe)}</td><td className="num">{fmt(m.saldo)}</td></tr>)}
        </tbody></table></div> : <p className="empty">Sin movimientos.</p>}
      </section>
    </>
  );
}
