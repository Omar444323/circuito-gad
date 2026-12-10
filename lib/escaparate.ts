import "server-only";
import { sb } from "./supabase";

export type Producto = { empresa_id: number; negocio: string; actividad: string; catalogo_id: string; articulo: string; precio: number; iva: number; disponibles: number | null };

// Lo que puede comprar esa persona, con el IVA incluido y sin los costes del negocio
export async function escaparate(perfil: string) {
  const s = await sb();
  const [{ data }, { data: mod }, { data: mov }] = await Promise.all([
    s.rpc("escaparate"),
    s.from("modulos").select("activo").eq("clave", "consumidores").maybeSingle(),
    s.from("movimientos_personales").select("saldo").eq("perfil_id", perfil).order("id", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { productos: (data ?? []) as unknown as Producto[], activo: !!mod?.activo, saldo: Number(mov?.saldo ?? 0) };
}
