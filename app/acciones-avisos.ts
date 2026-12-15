"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sb } from "@/lib/supabase";
import type { Res } from "@/components/Form";

// Solo se sigue a enlaces internos de la propia app
const interno = (x: string) => (x.startsWith("/") && !x.startsWith("//") ? x : "/");

export async function abrirAviso(id: number, enlace: string) {
  if (!Number.isInteger(id)) return;
  const s = await sb();
  await s.rpc("leer_avisos", { p_id: id });
  revalidatePath("/", "layout");
  redirect(interno(enlace));
}
export async function leerTodos(): Promise<Res> {
  const s = await sb();
  const { error } = await s.rpc("leer_avisos", { p_id: null });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Todo marcado como leído." };
}
