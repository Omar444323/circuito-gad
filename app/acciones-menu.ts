"use server";
import { revalidatePath } from "next/cache";
import { sb } from "@/lib/supabase";

// Devuelve el error, si lo hay. Se revalida para que al volver atrás no salgan las fijadas de antes
export async function fijarPestanas(rutas: string[]): Promise<string | null> {
  if (!Array.isArray(rutas)) return "Esa pestaña no se puede fijar";
  const s = await sb();
  const { error } = await s.rpc("fijar_pestanas", { p_rutas: rutas.map(String) });
  if (error) return error.message;
  revalidatePath("/", "layout");
  return null;
}
