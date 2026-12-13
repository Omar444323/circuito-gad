import Link from "next/link";
import { cookies } from "next/headers";
import { miSesion } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fecha } from "@/lib/formato";
import { actorDe, turnoPresupuesto, type Pedido, type Presupuesto } from "@/lib/circuito";
import { menuEmpresa, menuProfesora, type Carpeta } from "@/lib/menu";
import { Avisos } from "@/components/Avisos";
import { MenuLateral } from "@/components/MenuLateral";
import { Pie, PieMenu } from "@/components/Pie";
import { salir } from "../acciones";
import "../circuito.css";

type BloqueoAbierto = { etapa: string; etapa_desde: string; pedidos: { etapa: string; etapa_desde: string } | null };
const contar = { count: "exact", head: true } as const;
function carpetas(v?: string): string[] {
  try { const x = JSON.parse(v ?? ""); return Array.isArray(x) ? x.filter((y) => typeof y === "string") : []; } catch { return []; }
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const yo = await miSesion();
  const s = await sb();
  const [{ data: e }, { data: hoyR }, { data: fijas }, galletas, { count: avisosSinLeer }] = await Promise.all([
    yo.empresa_id ? s.from("empresas").select("nombre").eq("id", yo.empresa_id).single() : Promise.resolve({ data: null }),
    s.rpc("hoy"),
    s.from("pestanas_fijadas").select("rutas").eq("perfil_id", yo.id).maybeSingle(),
    cookies(),
    s.from("avisos").select("id", contar).is("leido_en", null),
  ]);
  const hoy = hoyR as string;
  let menu: Carpeta[];
  const inicial: string[] = [];
  if (yo.rol === "profesora") {
    const [{ data }, { count: precios }, { count: prestamos }, { count: planes }, { count: entregas }, { count: impagos }] = await Promise.all([
      s.from("bloqueos").select("etapa, etapa_desde, pedidos(etapa, etapa_desde)").eq("registrado", false),
      s.from("solicitudes_precio").select("id", contar).eq("estado", "pendiente"),
      s.from("solicitudes_financiacion").select("id", contar).eq("estado", "estudiada"),
      s.from("planes_viabilidad").select("id", contar).eq("estado", "presentado"),
      s.from("entregas").select("id", contar).is("revisada_en", null),
      s.from("deudas").select("id", contar).not("impago_comunicado", "is", null).eq("impago_registrado", false).eq("estado", "vigente"),
    ]);
    const abiertos = ((data ?? []) as unknown as BloqueoAbierto[]).filter((b) => b.pedidos?.etapa === b.etapa && b.pedidos?.etapa_desde === b.etapa_desde).length;
    menu = menuProfesora({ bloqueos: abiertos, deudas: impagos ?? 0, entregas: entregas ?? 0, autorizaciones: (precios ?? 0) + (prestamos ?? 0) + (planes ?? 0) });
  } else {
    const [{ data }, { data: pres }, { count: sinLeer }, { count: circulares }, { count: leidas }, { data: deu }, { count: asientosMal }] = await Promise.all([
      s.from("pedidos").select("*, plazo_limite"),
      s.from("presupuestos").select("estado, comprador_id, vendedor_id"),
      s.from("correos").select("id", contar).eq("destinatario_id", yo.empresa_id!).is("leido_en", null),
      s.from("circulares").select("id", contar),
      s.from("circular_lecturas").select("circular_id", contar).eq("empresa_id", yo.empresa_id!),
      s.from("deudas").select("estado, propuso_empresa, deudor_id, vencimiento").in("estado", ["propuesta", "vigente"]),
      s.from("asientos").select("id", contar).eq("empresa_id", yo.empresa_id!).eq("con_error", true).is("anulado_en", null),
    ]);
    // Propuestas por responder y lo que debo y ya ha vencido
    const deudas = (deu ?? []).filter((d) => (d.estado === "propuesta" && d.propuso_empresa !== yo.empresa_id) || (d.estado === "vigente" && d.deudor_id === yo.empresa_id && !!d.vencimiento && hoy > d.vencimiento)).length;
    const tocan = ((data ?? []) as unknown as Pedido[]).filter((p) => actorDe(p, hoy) === yo.empresa_id).length;
    const venceHoy = ((data ?? []) as unknown as Pedido[]).filter((p) => actorDe(p, hoy) === yo.empresa_id && p.plazo_limite === hoy).length;
    if (venceHoy) inicial.push(venceHoy === 1 ? "Hoy vence el plazo de una operación" : `Hoy vence el plazo de ${venceHoy} operaciones`);
    const [{ count: pagos }, { count: solicitudes }] = yo.empresa_id === 5 ? await Promise.all([
      s.from("ordenes_pago").select("id", contar).eq("estado", "ejecutada").is("revisado_en", null),
      s.from("solicitudes_financiacion").select("id", contar).eq("estado", "solicitada"),
    ]) : [{ count: 0 }, { count: 0 }];
    menu = menuEmpresa(yo.empresa_id!, {
      operaciones: tocan, deudas, correos: sinLeer ?? 0, circulares: Math.max((circulares ?? 0) - (leidas ?? 0), 0), asientos: asientosMal ?? 0, pagos: pagos ?? 0, solicitudes: solicitudes ?? 0,
      presupuestos: ((pres ?? []) as unknown as Presupuesto[]).filter((p) => turnoPresupuesto(p) === yo.empresa_id).length,
    });
  }
  return (
    <div className="pantalla">
      <header className="top">
        <div className="brand">Circuito <span>GAD</span></div>
        <div className="today">{fecha(hoy)}</div>
        <div className="who">
          <Link href="/avisos" className="campana no-print" data-badge={avisosSinLeer ? String(avisosSinLeer > 99 ? "99+" : avisosSinLeer) : undefined} aria-label={avisosSinLeer ? `Avisos: ${avisosSinLeer} sin leer` : "Avisos"} title="Avisos">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
          </Link>
          <div style={{ textAlign: "right" }}><span className="lbl">{yo.nombre}{yo.compartida && <> · <Link href="/quien-soy">Cambiar</Link></>}</span><strong>{e?.nombre ?? "Estado · Profesora"}</strong></div>
          <form action={salir}><button className="btn ghost sm">Salir</button></form>
        </div>
      </header>
      <div className="shell">
        <MenuLateral key={yo.id} menu={menu} fijadas={fijas?.rutas ?? []} abiertas={carpetas(galletas.get("carpetas")?.value)}><PieMenu /></MenuLateral>
        <main>{children}</main>
      </div>
      <Pie />
      <Avisos inicial={inicial} />
    </div>
  );
}
