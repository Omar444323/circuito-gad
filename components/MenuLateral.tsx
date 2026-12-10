"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useState } from "react";
import { fijarPestanas } from "@/app/acciones-menu";
import { pestanaDe, type Carpeta, type Entrada } from "@/lib/menu";

function recordar(abiertas: string[]) {
  document.cookie = `carpetas=${encodeURIComponent(JSON.stringify(abiertas))}; path=/; max-age=31536000; samesite=lax`;
}

// Las fijadas se guardan por persona en la base de datos. Las carpetas abiertas, en este navegador.
// Sin la lista de fijadas, el menú no deja fijar
export function MenuLateral({ menu, fijadas: guardadas, abiertas: recordadas = [], children }: { menu: Carpeta[]; fijadas?: string[]; abiertas?: string[]; children?: React.ReactNode }) {
  const pagina = usePathname();
  const actual = pestanaDe(menu, pagina);
  const [fijadas, setFijadas] = useState(guardadas ?? []);
  const [abiertas, setAbiertas] = useState(recordadas);
  const [cerradaEn, setCerradaEn] = useState<string | null>(null);
  const [desplegado, setDesplegado] = useState(false);
  const [fallo, setFallo] = useState("");
  const todas = menu.flatMap((c) => c.entradas);
  const pendientes = todas.reduce((t, [, , n]) => t + (n ?? 0), 0);
  const arriba = fijadas.flatMap((r) => todas.filter(([x]) => x === r));

  const fijar = (ruta: string) => {
    const antes = fijadas;
    const ahora = antes.includes(ruta) ? antes.filter((r) => r !== ruta) : [...antes, ruta];
    setFijadas(ahora);
    setFallo("");
    startTransition(async () => {
      const error = await fijarPestanas(ahora).catch(() => "No se ha podido guardar. Inténtalo otra vez.");
      if (error) startTransition(() => { setFijadas(antes); setFallo(error); });
    });
  };
  // La carpeta de la página actual se abre sola, salvo que se cierre a mano estando en ella
  const contiene = (c: Carpeta) => c.entradas.some(([r]) => r === actual);
  const abierta = (c: Carpeta) => abiertas.includes(c.nombre!) || (contiene(c) && cerradaEn !== pagina);
  const alternar = (c: Carpeta) => {
    const cerrar = abierta(c);
    const ahora = cerrar ? abiertas.filter((n) => n !== c.nombre) : [...abiertas, c.nombre!];
    setAbiertas(ahora);
    if (contiene(c)) setCerradaEn(cerrar ? pagina : null);
    recordar(ahora);
  };
  const pestana = ([ruta, nombre, n]: Entrada) => {
    const fija = fijadas.includes(ruta);
    return (
      <li key={ruta}>
        <Link href={ruta} data-badge={n ? String(n) : undefined} aria-current={ruta === actual ? "page" : undefined} onClick={() => setDesplegado(false)}>{nombre}</Link>
        {guardadas && <button type="button" className="fijar" aria-pressed={fija} aria-label={"Fijar " + nombre} title={fija ? "Quitar de fijadas" : "Fijar arriba"} onClick={() => fijar(ruta)}><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" /></svg></button>}
      </li>
    );
  };
  return (
    <nav className="side menu" aria-label="Secciones">
      {arriba.length > 0 && <section className="fijadas"><h2 id="fijadas">Fijadas</h2><ul aria-labelledby="fijadas">{arriba.map(pestana)}</ul></section>}
      {fallo && <p className="fallo" role="alert">{fallo}</p>}
      <button type="button" className="desplegar" data-badge={!desplegado && pendientes ? String(pendientes) : undefined} aria-expanded={desplegado} aria-controls="menu-todo" onClick={() => setDesplegado(!desplegado)}>{desplegado ? "Cerrar el menú" : "Menú"}</button>
      <div id="menu-todo" className="menu-todo" data-abierto={desplegado || undefined}>
        {menu.map((c, i) => {
          if (!c.nombre) return <ul key={i}>{c.entradas.map(pestana)}</ul>;
          const si = abierta(c);
          const n = c.entradas.reduce((t, [, , x]) => t + (x ?? 0), 0);
          return (
            <section key={c.nombre}>
              <button type="button" className="carpeta" aria-expanded={si} aria-controls={"carpeta-" + i} data-badge={!si && n ? String(n) : undefined} onClick={() => alternar(c)}>{c.nombre}</button>
              <ul id={"carpeta-" + i} hidden={!si}>{c.entradas.map(pestana)}</ul>
            </section>
          );
        })}
        {children}
      </div>
    </nav>
  );
}
