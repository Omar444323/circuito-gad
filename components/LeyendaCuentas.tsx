"use client";
import { useState } from "react";
import type { Cuenta } from "@/lib/contabilidad";

const COMO: Record<string, string> = {
  "1": "De dónde sale el dinero de la empresa. Aumentan en el haber.",
  "2": "Lo que la empresa tiene para usarlo más de un año. Aumentan en el debe, salvo la amortización (28) y el deterioro (29).",
  "3": "Lo que hay en el almacén. Solo se mueven al cierre: aumentan en el debe.",
  "4": "Lo que deben los clientes (43, en el debe) y lo que se debe a proveedores y acreedores (40 y 41, en el haber).",
  "5": "Bancos y caja aumentan en el debe. Las deudas a corto plazo, en el haber.",
  "6": "Los gastos van en el debe, salvo 606, 608 y 609.",
  "7": "Los ingresos van en el haber, salvo 706, 708 y 709.",
  "8": "Casi nunca harán falta: gastos que van directos al patrimonio.",
  "9": "Casi nunca harán falta: ingresos que van directos al patrimonio.",
};
const plano = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function LeyendaCuentas({ cuentas }: { cuentas: Cuenta[] }) {
  const [busca, setBusca] = useState("");
  const b = plano(busca.trim());
  const halladas = b ? cuentas.filter((c) => c.codigo.length > 1 && (/^\d+$/.test(b) ? c.codigo.startsWith(b) : b.split(/\s+/).every((p) => plano(c.nombre).includes(p)))) : [];
  const lista = (cs: Cuenta[]) => <ul className="plan">{cs.map((c) => <li key={c.codigo} className={"n" + c.codigo.length}><span className="ref">{c.codigo}</span> {c.nombre}</li>)}</ul>;
  return (
    <section className="card form">
      <label>Buscar por número o por nombre<input className="in" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Por ejemplo, 57 o proveedores" /></label>
      {b ? (halladas.length ? lista(halladas) : <p className="empty">No hay ninguna cuenta con «{busca.trim()}».</p>) : cuentas.filter((c) => c.codigo.length === 1).map((g) => (
        <details className="ver" key={g.codigo}><summary>Grupo {g.codigo}. {g.nombre}</summary><p className="hint">{COMO[g.codigo]}</p>{lista(cuentas.filter((c) => c.codigo.length > 1 && c.codigo[0] === g.codigo))}</details>
      ))}
    </section>
  );
}
