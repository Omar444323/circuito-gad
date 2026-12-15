"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Aviso = { id: number; texto: string };

// Escucha lo que cambia en la base de datos. Las políticas de lectura deciden qué eventos llegan a cada empresa.
// El texto sale de la tabla avisos, que escriben los triggers de la base de datos: el mismo que queda en el historial.
// El resto de tablas solo refresca la pantalla. Si la conexión falla, la app sigue funcionando: los contadores se ponen al día al navegar
export function Avisos({ inicial }: { inicial: string[] }) {
  const router = useRouter();
  const [avisos, setAvisos] = useState<Aviso[]>(() => inicial.map((texto, i) => ({ id: i + 1, texto })));
  const siguiente = useRef(inicial.length + 1);
  const pendiente = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return;
    const c = createBrowserClient(url, anon);
    const avisar = (texto: string | null) => {
      if (texto) setAvisos((a) => [...a.slice(-3), { id: siguiente.current++, texto }]);
      if (pendiente.current) clearTimeout(pendiente.current);
      pendiente.current = setTimeout(() => router.refresh(), 400);
    };
    const canal = c.channel("avisos");
    canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "avisos" }, (m) => avisar(String((m.new as { texto?: string }).texto ?? "") || null));
    for (const tabla of ["pedidos", "correos", "presupuestos", "deudas", "ordenes_pago", "circulares"])
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabla }, () => avisar(null));
    let cerrado = false;
    c.auth.getSession().then(({ data }) => {
      if (cerrado) return;
      if (data.session) c.realtime.setAuth(data.session.access_token);
      canal.subscribe();
    });
    return () => {
      cerrado = true;
      if (pendiente.current) clearTimeout(pendiente.current);
      c.removeChannel(canal);
    };
  }, [router]);

  if (!avisos.length) return null;
  return (
    <div className="avisos no-print" role="status" aria-live="polite">
      {avisos.map((a) => <div className="aviso" key={a.id}><span>{a.texto}</span><button type="button" className="btn ghost sm" aria-label="Cerrar el aviso" onClick={() => setAvisos((l) => l.filter((x) => x.id !== a.id))}>×</button></div>)}
    </div>
  );
}
