import { redirect } from "next/navigation";
import { solicitarPrestamoPersonal } from "@/app/acciones-circuito";
import { CuadroCuotas, type Cuota } from "@/components/CuadroCuotas";
import { Form } from "@/components/Form";
import { sesionPersonal } from "@/lib/sesion";
import { sb } from "@/lib/supabase";
import { fmt } from "@/lib/formato";

type Prestamo = { id: number; importe: number; plazo_meses: number; estado: string; tipo_interes: number | null; motivo_rechazo: string | null; cuotas_prestamo: Cuota[] };
const ESTADO: Record<string, [string, string]> = { solicitada: ["En el banco", "info"], estudiada: ["Con la profesora", "warn"], autorizada: ["Abonado", "good"], rechazada: ["Rechazado", "bad"] };

export default async function PrestamoPersonal() {
  const yo = await sesionPersonal();
  if (yo.rol === "profesora") redirect("/personal");
  const s = await sb();
  const [{ data: mods }, { data: pres }] = await Promise.all([
    s.from("modulos").select("clave, activo").in("clave", ["consumidores", "financiacion"]),
    s.from("solicitudes_financiacion").select("id, importe, plazo_meses, estado, tipo_interes, motivo_rechazo, cuotas_prestamo(*)").eq("perfil_id", yo.id).order("id", { ascending: false }),
  ]);
  const activo = (k: string) => !!mods?.find((m) => m.clave === k)?.activo;
  const prestamos = (pres ?? []) as unknown as Prestamo[];
  return (
    <>
      <div className="head"><h1>Préstamo personal</h1><p>Lo estudia el banco de clase y lo autoriza la profesora. El dinero llega a tu cuenta personal y las cuotas se pagan desde aquí.</p></div>
      <section className="card"><h2>Pedir un préstamo</h2>
        {activo("consumidores") && activo("financiacion") ? <Form action={solicitarPrestamoPersonal} boton="Enviar al banco"><div className="row3"><label>Importe €<input className="in" type="number" min="0.01" step="0.01" name="importe" required /></label><label>Plazo en meses (máximo 48)<input className="in" type="number" min="1" max="48" name="plazo" required /></label><label>Motivo<input className="in" name="motivo" maxLength={500} required /></label></div></Form> : <p className="empty">La financiación personal todavía no está activada.</p>}
      </section>
      {prestamos.map((p) => <section className="card stack" key={p.id}>
        <div className="btns" style={{ justifyContent: "space-between" }}><strong>{fmt(p.importe)} a {p.plazo_meses} meses</strong><span className={"chip " + ESTADO[p.estado][1]}>{ESTADO[p.estado][0]}</span></div>
        {p.motivo_rechazo && <p className="muted">{p.motivo_rechazo}</p>}
        {p.cuotas_prestamo.length > 0 && <CuadroCuotas cuotas={p.cuotas_prestamo} puedePagar />}
      </section>)}
    </>
  );
}
