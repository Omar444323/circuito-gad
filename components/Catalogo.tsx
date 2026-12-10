"use client";
import { useActionState, useState } from "react";
import { comprarPersonal } from "@/app/acciones-circuito";
import { fmt } from "@/lib/formato";
import type { Producto } from "@/lib/escaparate";
import { IconoArticulo } from "./IconoArticulo";

// Catálogo de un negocio con su cesta. Lo que se cobra lo calcula la base de datos al comprar
export function Catalogo({ vendedor, productos, saldo }: { vendedor: number; productos: Producto[]; saldo: number }) {
  const [cesta, setCesta] = useState<Record<string, number>>({});
  const [r, enviar, pendiente] = useActionState(comprarPersonal, null);
  const tope = (p: Producto) => (p.disponibles === null ? 9999 : Math.floor(Number(p.disponibles)));
  const poner = (p: Producto, n: number) => setCesta((c) => ({ ...c, [p.catalogo_id]: Math.max(0, Math.min(tope(p), Math.trunc(n) || 0)) }));
  const importe = (p: Producto) => Math.round(Number(p.precio) * (cesta[p.catalogo_id] ?? 0) * 100) / 100;
  const dentro = productos.filter((p) => cesta[p.catalogo_id] > 0);
  const total = dentro.reduce((a, p) => a + importe(p), 0);
  return (
    <div className="tienda">
      <ul className="escaparate">
        {productos.map((p) => {
          const n = cesta[p.catalogo_id] ?? 0;
          const agotado = tope(p) <= 0;
          return (
            <li className={"producto" + (n ? " elegido" : "")} key={p.catalogo_id}>
              <div className="producto-foto"><IconoArticulo nombre={p.articulo} /></div>
              <h3>{p.articulo}</h3>
              <div className="producto-precio">{fmt(p.precio)}</div>
              <p className="hint">{Number(p.iva) > 0 ? "IVA incluido" : "Sin IVA"}{p.disponibles !== null && !agotado && ` · quedan ${tope(p)}`}</p>
              {agotado ? <span className="chip off">Agotado</span> : n ? (
                <div className="cantidad">
                  <button type="button" className="btn ghost sm" aria-label={"Quitar una unidad de " + p.articulo} onClick={() => poner(p, n - 1)}>−</button>
                  <input className="in" type="number" min="0" max={tope(p)} step="1" value={n} aria-label={"Unidades de " + p.articulo} onChange={(e) => poner(p, Number(e.target.value))} />
                  <button type="button" className="btn ghost sm" aria-label={"Añadir una unidad de " + p.articulo} disabled={n >= tope(p)} onClick={() => poner(p, n + 1)}>+</button>
                </div>
              ) : <button type="button" className="btn ghost sm" aria-label={"Añadir a la cesta: " + p.articulo} onClick={() => poner(p, 1)}>Añadir a la cesta</button>}
            </li>
          );
        })}
      </ul>
      <form action={enviar} className="card cesta">
        <h2>Tu cesta</h2>
        <input type="hidden" name="vendedor" value={vendedor} />
        {dentro.length ? <ul>{dentro.map((p) => (
          <li key={p.catalogo_id}><input type="hidden" name={"ud_" + p.catalogo_id} value={cesta[p.catalogo_id]} /><span>{cesta[p.catalogo_id]} × {p.articulo}</span><span className="num">{fmt(importe(p))}</span></li>
        ))}</ul> : <p className="muted">Todavía está vacía.</p>}
        <dl className="dl"><dt>Total, IVA incluido</dt><dd><strong>{fmt(total)}</strong></dd><dt>Tu saldo</dt><dd>{fmt(saldo)}</dd></dl>
        {total > saldo && <div className="note warn">No te llega el saldo para esta compra.</div>}
        {r?.error && <div className="note bad" role="alert">{r.error}</div>}
        <button className="btn" disabled={pendiente || !dentro.length || total > saldo}>{pendiente ? "Comprando…" : "Comprar y pagar"}</button>
        <p className="hint">Se paga con tu cuenta personal y recibes la factura simplificada.</p>
      </form>
    </div>
  );
}
