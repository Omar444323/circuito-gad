// Claro u oscuro, si se ha elegido en este navegador. Sin elegir, la app sigue el modo del dispositivo
export type Tema = "claro" | "oscuro";
export function temaDe(v?: string): Tema | undefined {
  return v === "claro" || v === "oscuro" ? v : undefined;
}
