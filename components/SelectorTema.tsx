"use client";
import { useSyncExternalStore } from "react";
import { temaDe, type Tema } from "@/lib/tema";

const OPCIONES: [Tema | undefined, string][] = [[undefined, "Auto"], ["claro", "Claro"], ["oscuro", "Oscuro"]];
// El modo puesto es el atributo data-tema de <html>: lo escribe el servidor con la cookie y aquí se cambia al momento
const leer = () => temaDe(document.documentElement.dataset.tema);
function vigilar(avisar: () => void) {
  const o = new MutationObserver(avisar);
  o.observe(document.documentElement, { attributeFilter: ["data-tema"] });
  return () => o.disconnect();
}
function poner(tema?: Tema) {
  if (tema) document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
  document.cookie = `tema=${tema ?? ""}; path=/; max-age=${tema ? 31536000 : 0}; samesite=lax`;
}

export function SelectorTema({ inicial }: { inicial?: Tema }) {
  const tema = useSyncExternalStore(vigilar, leer, () => inicial);
  return (
    <div className="selector tema" role="group" aria-label="Modo de color">
      {OPCIONES.map(([t, nombre]) => <button key={nombre} type="button" aria-pressed={t === tema} title={t ? `Modo ${t}` : "Como el dispositivo"} onClick={() => poner(t)}>{nombre}</button>)}
    </div>
  );
}
