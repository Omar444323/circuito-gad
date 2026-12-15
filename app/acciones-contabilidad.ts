"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sb } from "@/lib/supabase";
import type { Res } from "@/components/Form";
import type { Revision } from "@/lib/contabilidad";

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function leer(texto: string): unknown[] | null {
  try { const v = JSON.parse(texto); return Array.isArray(v) ? v : null; } catch { return null; }
}

export async function guardarAsiento(_: Res, f: FormData): Promise<Res> {
  const lineas = leer(t(f, "lineas"));
  if (!lineas?.length) return { error: "Añade al menos una línea." };
  const id = t(f, "asiento");
  const s = await sb();
  const { data, error } = await s.rpc("guardar_asiento", { p_id: id ? Number(id) : null, p_tipo: t(f, "tipo"), p_fecha: t(f, "fecha") || null, p_concepto: t(f, "concepto"), p_lineas: lineas, p_documento: t(f, "documento") || null });
  if (error) return { error: error.message };
  const { data: a } = await s.from("asientos").select("num").eq("id", data).maybeSingle();
  revalidatePath("/", "layout");
  redirect(`/contabilidad?vista=${t(f, "vista") === "tabla" ? "tabla" : "clasica"}&ver=${a?.num ?? ""}&guardado=1`);
}
export async function anularAsiento(_: Res, f: FormData): Promise<Res> {
  const s = await sb();
  const { error } = await s.rpc("anular_asiento", { p_id: Number(t(f, "asiento")) });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Asiento anulado." };
}
// Punto 3.8 de las normas: otra persona del equipo da el asiento por revisado
export async function marcarRevisado(_: Res, f: FormData): Promise<Res> {
  const s = await sb();
  const { error } = await s.rpc("marcar_asiento_revisado", { p_id: Number(t(f, "asiento")) });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Asiento revisado." };
}
// Punto 9 de las normas: la profesora cierra el ejercicio de un grupo cuando sus asientos lo dejan a cero
export async function cerrarEjercicio(_: Res, f: FormData): Promise<Res> {
  const s = await sb();
  const { error } = await s.rpc("cerrar_ejercicio", { p_empresa: Number(t(f, "empresa")), p_fecha: t(f, "fecha") || null });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Ejercicio cerrado. Lo que hay hasta esa fecha ya no se puede cambiar." };
}
export async function reabrirEjercicio(_: Res, f: FormData): Promise<Res> {
  const s = await sb();
  const { error } = await s.rpc("reabrir_ejercicio", { p_empresa: Number(t(f, "empresa")) });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Ejercicio reabierto." };
}
// Revisión mientras se escribe. Si algo falla no molesta: al guardar se revisa otra vez
export async function revisarAsiento(tipo: string, datos: string): Promise<Revision[]> {
  const lineas = leer(String(datos));
  if (!lineas) return [];
  const s = await sb();
  const { data } = await s.rpc("revisar_asiento", { p_tipo: String(tipo), p_lineas: lineas });
  return (data ?? []) as Revision[];
}
