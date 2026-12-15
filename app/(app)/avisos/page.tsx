import Link from "next/link";
import { Form } from "@/components/Form";
import { abrirAviso, leerTodos } from "../../acciones-avisos";
import { miSesion } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha } from "@/lib/formato";
import { actorDe, chipPlazo, ETAPAS, turnoPresupuesto, type Pedido, type Presupuesto } from "@/lib/circuito";

type Aviso = { id: number; texto: string; enlace: string; creado_en: string; leido_en: string | null; leido_por_nombre: string | null };
type Plazo = { clave: string; texto: string; enlace: string; limite: string };

const hora = (iso: string) => new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Avisos() {
  const yo = await miSesion();
  const s = await sb();
  const [{ data: av }, { data: hoyR }] = await Promise.all([
    s.from("avisos").select("*").order("id", { ascending: false }).limit(100),
    s.rpc("hoy"),
  ]);
  const hoy = hoyR as string;
  const avisos = (av ?? []) as Aviso[];
  const sinLeer = avisos.filter((a) => !a.leido_en).length;

  // Plazos de lo que le toca a mi empresa, del más urgente al menos: se calculan al momento, no se guardan
  const plazos: Plazo[] = [];
  if (yo.empresa_id) {
    const [{ data: ped }, { data: pres }, { data: deu }, { data: circ }, { data: entr }] = await Promise.all([
      s.from("pedidos").select("*, plazo_limite"),
      s.from("presupuestos").select("*, plazo_presupuesto"),
      s.from("deudas").select("num, vencimiento").eq("estado", "vigente").eq("deudor_id", yo.empresa_id),
      s.from("circulares").select("id, titulo, fecha_limite").not("fecha_limite", "is", null),
      s.from("entregas").select("circular_id").eq("empresa_id", yo.empresa_id),
    ]);
    for (const p of (ped ?? []) as unknown as Pedido[]) {
      if (p.plazo_limite && actorDe(p, hoy) === yo.empresa_id) plazos.push({ clave: "p" + p.id, texto: p.num + " · " + ETAPAS[p.etapa].paso, enlace: "/operaciones/" + p.id, limite: p.plazo_limite });
    }
    for (const p of (pres ?? []) as unknown as Presupuesto[]) {
      if (p.plazo_presupuesto && turnoPresupuesto(p) === yo.empresa_id) plazos.push({ clave: "b" + p.id, texto: "Presupuesto " + p.num + " · responder", enlace: "/presupuestos/" + p.id, limite: p.plazo_presupuesto });
    }
    for (const d of deu ?? []) if (d.vencimiento) plazos.push({ clave: "d" + d.num, texto: "Pagar la deuda " + d.num, enlace: "/deudas", limite: d.vencimiento });
    for (const c of circ ?? []) {
      if (!entr?.some((e) => e.circular_id === c.id)) plazos.push({ clave: "c" + c.id, texto: "Entregar «" + c.titulo + "»", enlace: "/circulares/" + c.id, limite: c.fecha_limite as string });
    }
    plazos.sort((a, b) => a.limite.localeCompare(b.limite));
  }
  const chip = (limite: string) => chipPlazo({ plazo_limite: limite, etapa: "" } as Pedido, hoy)!;

  return (
    <>
      <div className="head"><h1>Avisos</h1><p>Lo que ha pasado mientras no estabais y los plazos que tenéis abiertos. Los avisos se guardan aunque la app esté cerrada.</p></div>
      {yo.empresa_id && (
        <section className="card"><h2>Plazos abiertos</h2>
          {plazos.length === 0 ? <p className="muted">No tenéis ningún plazo abierto.</p> : plazos.map((p) => {
            const c = chip(p.limite);
            return <div className="fila" key={p.clave}><span><Link href={p.enlace}>{p.texto}</Link></span><span className={"chip " + c.color}>{c.texto}</span></div>;
          })}
          <p className="hint" style={{ marginTop: 8 }}>Punto 5 de las normas: si un plazo vence sin respuesta de la otra parte, reclamad por escrito y comunicad el bloqueo.</p>
        </section>
      )}
      <section className="card"><h2>Historial {sinLeer > 0 && <span className="chip warn">{sinLeer} sin leer</span>}</h2>
        {avisos.length === 0 ? <p className="muted">Todavía no hay avisos.</p> : avisos.map((a) => (
          <form key={a.id} action={abrirAviso.bind(null, a.id, a.enlace)} className={"fila aviso-fila" + (a.leido_en ? " leido" : "")}>
            <button className="enlace" type="submit">{!a.leido_en && <span className="punto" aria-label="Sin leer" />}{a.texto}</button>
            <span className="muted" title={a.leido_en ? "Leído por " + (a.leido_por_nombre ?? "") + " el " + hora(a.leido_en) : undefined}>{hora(a.creado_en)}</span>
          </form>
        ))}
        {sinLeer > 0 && <Form action={leerTodos} boton="Marcar todo como leído" clase="btn ghost sm" />}
        <p className="hint" style={{ marginTop: 8 }}>Se muestran los 100 últimos. Hoy es {fecha(hoy)}.</p>
      </section>
    </>
  );
}
