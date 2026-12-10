import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sb } from "./supabase";

export type Perfil = { id: string; usuario: string; nombre: string; rol: "alumno" | "profesora"; empresa_id: number | null; activo: boolean; cuenta_grupo: boolean; compartida?: boolean };

// La cuenta con la que se ha entrado, sea individual o la compartida del grupo.
// Con cache() el layout y la página comparten la misma consulta en cada carga, en vez de repetirla.
// getClaims comprueba la firma del token sin ir al servidor de Auth cuando el proyecto usa claves asimétricas;
// si no, hace lo mismo que getUser. El perfil activo se sigue mirando en la base en cada carga
export const cuentaActual = cache(async (): Promise<Perfil> => {
  const s = await sb();
  const { data } = await s.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) redirect("/login");
  const { data: p } = await s.from("perfiles").select("*").eq("id", uid).maybeSingle();
  if (!p || !p.activo) {
    // Esto corre al dibujar la página, donde Next no deja borrar cookies: `entrar` ya borra la de firmante
    await s.auth.signOut();
    redirect("/login");
  }
  return p as Perfil;
});

// El perfil cuyo id guarda la cookie de firmante, sin validar aún. Se pide a la vez que la cuenta
const perfilFirmante = cache(async (): Promise<Perfil | null> => {
  const id = (await cookies()).get("firmante")?.value;
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) return null;
  const s = await sb();
  const { data } = await s.from("perfiles").select("*").eq("id", id).maybeSingle();
  return (data as Perfil | null) ?? null;
});

// Tiene que ser del mismo grupo, seguir activo y no ser la propia cuenta del grupo
function validarFirmante(cuenta: Perfil, f: Perfil | null): Perfil | null {
  return f && f.empresa_id === cuenta.empresa_id && f.activo && !f.cuenta_grupo ? { ...f, compartida: true } : null;
}

// El compañero elegido al entrar con la cuenta del grupo
export async function firmanteDe(cuenta: Perfil): Promise<Perfil | null> {
  return validarFirmante(cuenta, await perfilFirmante());
}

// Parte de empresa: la profesora, o quien firma con la cuenta del grupo. Un usuario personal va a su parte
export const miSesion = cache(async (): Promise<Perfil> => {
  const [cuenta, candidato] = await Promise.all([cuentaActual(), perfilFirmante()]);
  if (cuenta.rol === "profesora") return cuenta;
  if (!cuenta.cuenta_grupo) redirect("/personal");
  const firmante = validarFirmante(cuenta, candidato);
  if (!firmante) redirect("/quien-soy");
  return firmante;
});

// Parte personal: cada cual con su usuario. Con la cuenta del grupo no se ve ni se mueve dinero personal
export async function sesionPersonal(): Promise<Perfil> {
  const cuenta = await cuentaActual();
  if (cuenta.cuenta_grupo) redirect("/");
  return cuenta;
}
