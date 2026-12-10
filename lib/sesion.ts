import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sb } from "./supabase";

export type Perfil = { id: string; usuario: string; nombre: string; rol: "alumno" | "profesora"; empresa_id: number | null; activo: boolean; cuenta_grupo: boolean; compartida?: boolean };

// La cuenta con la que se ha entrado, sea individual o la compartida del grupo
export async function cuentaActual(): Promise<Perfil> {
  const s = await sb();
  const { data } = await s.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: p } = await s.from("perfiles").select("*").eq("id", data.user.id).maybeSingle();
  if (!p || !p.activo) {
    // Esto corre al dibujar la página, donde Next no deja borrar cookies: `entrar` ya borra la de firmante
    await s.auth.signOut();
    redirect("/login");
  }
  return p as Perfil;
}

// El compañero elegido al entrar con la cuenta del grupo. Tiene que ser del mismo grupo y seguir activo
export async function firmanteDe(cuenta: Perfil): Promise<Perfil | null> {
  const id = (await cookies()).get("firmante")?.value;
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) return null;
  const s = await sb();
  const { data } = await s.from("perfiles").select("*").eq("id", id).eq("empresa_id", cuenta.empresa_id!).eq("activo", true).eq("cuenta_grupo", false).maybeSingle();
  return data ? ({ ...data, compartida: true } as Perfil) : null;
}

// Parte de empresa: la profesora, o quien firma con la cuenta del grupo. Un usuario personal va a su parte
export async function miSesion(): Promise<Perfil> {
  const cuenta = await cuentaActual();
  if (cuenta.rol === "profesora") return cuenta;
  if (!cuenta.cuenta_grupo) redirect("/personal");
  const firmante = await firmanteDe(cuenta);
  if (!firmante) redirect("/quien-soy");
  return firmante;
}

// Parte personal: cada cual con su usuario. Con la cuenta del grupo no se ve ni se mueve dinero personal
export async function sesionPersonal(): Promise<Perfil> {
  const cuenta = await cuentaActual();
  if (cuenta.cuenta_grupo) redirect("/");
  return cuenta;
}
