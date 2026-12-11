import "server-only";
import { miSesion } from "./sesion";
import { sb } from "./supabase";

export type Lado = "debe" | "haber";
export type Revision = { nivel: "error" | "aviso"; texto: string };
export type Apunte = { id: number; orden: number; cuenta: string; nombre: string; lado: Lado; importe: number };
export type Asiento = { id: number; empresa_id: number; num: number; fecha: string; tipo: string; concepto: string; descuadre: number; avisos: Revision[]; con_error: boolean; elaboro_nombre: string; cambio_nombre: string | null; documento: string | null; revisado_nombre: string | null; anulado_nombre: string | null; anulado_en: string | null; apuntes: Apunte[] };
export type TipoAsiento = { clave: string; nombre: string; color: string; ayuda_debe: string; ayuda_haber: string };
export type Cuenta = { codigo: string; nombre: string };
export type MovimientoMayor = { asiento: number; num: number; fecha: string; concepto: string; lado: Lado; importe: number; saldo: number; con_error: boolean };
export type CuentaMayor = { cuenta: string; nombre: string; debe: number; haber: number; movimientos: MovimientoMayor[] | null };

// Cada grupo ve la contabilidad de su empresa. La profesora elige cuál mirar y no escribe
export async function contabilidadDe(pedida?: string) {
  const yo = await miSesion();
  const prof = yo.rol === "profesora";
  const s = await sb();
  const { data } = await s.from("empresas").select("id, corto, nombre").eq("tipo", "grupo").order("id");
  const grupos = (data ?? []) as { id: number; corto: string; nombre: string }[];
  const empresa = prof ? (grupos.find((e) => String(e.id) === pedida)?.id ?? 1) : (yo.empresa_id as number);
  return { s, prof, grupos, empresa, nombre: grupos.find((e) => e.id === empresa)?.nombre ?? "" };
}

export async function tiposAsiento() {
  const s = await sb();
  const { data } = await s.from("tipos_asiento").select("clave, nombre, color, ayuda_debe, ayuda_haber").order("orden");
  return (data ?? []) as TipoAsiento[];
}

export async function planCuentas() {
  const s = await sb();
  const { data } = await s.from("plan_cuentas").select("codigo, nombre").order("codigo");
  return (data ?? []) as Cuenta[];
}

// Asientos vigentes cuyo debe y haber no suman lo mismo: son los que descuadran el mayor
export async function descuadrados(empresa: number) {
  const s = await sb();
  const { data } = await s.from("asientos").select("id, num").eq("empresa_id", empresa).is("anulado_en", null).neq("descuadre", 0).order("num");
  return (data ?? []) as { id: number; num: number }[];
}

// Si la empresa metió el balance inicial del punto 10 en su diario con un asiento de apertura, no se suma aparte.
// Cuenta la apertura anterior al primer cierre: la que sigue a un cierre reabre lo cerrado y no sustituye al saldo inicial
export async function tieneApertura(empresa: number, hasta?: string) {
  const s = await sb();
  const { data: cierre } = await s.from("ejercicios_cerrados").select("fecha").eq("empresa_id", empresa).order("fecha").limit(1).maybeSingle();
  const tope = [hasta, cierre?.fecha as string | undefined].filter(Boolean).sort()[0];
  let q = s.from("asientos").select("id", { count: "exact", head: true }).eq("empresa_id", empresa).eq("tipo", "apertura").is("anulado_en", null);
  if (tope) q = q.lte("fecha", tope);
  const { count } = await q;
  return !!count;
}

export type PuntoCierre = { ok: boolean; nivel: "error" | "aviso"; texto: string };
export type Cerrado = { fecha: string; cerro_nombre: string; cerrado_en: string };

// Números de documento de mi empresa para sugerirlos al escribir un asiento
export async function documentosParaAsiento() {
  const s = await sb();
  const { data } = await s.rpc("documentos_para_asiento");
  return (data ?? []) as { num: string; tipo: string; fecha: string }[];
}
