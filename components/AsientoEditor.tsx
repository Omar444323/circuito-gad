"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { guardarAsiento, revisarAsiento } from "@/app/acciones-contabilidad";
import { fmt } from "@/lib/formato";
import type { Asiento, Cuenta, Lado, Revision, TipoAsiento } from "@/lib/contabilidad";
import { Revisiones } from "./Contabilidad";

type Linea = { k: number; cuenta: string; debe: string; haber: string };
const n = (v: string) => Number(v || 0);
const total = (ls: Linea[], lado: Lado) => Math.round(ls.reduce((a, l) => a + n(l[lado]), 0) * 100) / 100;
const enviables = (ls: Linea[]) => ls.filter((l) => l.cuenta || l.debe || l.haber).map((l) => ({ cuenta: l.cuenta, lado: (l.haber !== "" ? "haber" : "debe") as Lado, importe: l.debe === "" && l.haber === "" ? null : n(l.haber !== "" ? l.haber : l.debe) }));

// Se escribe a mano. La revisión la hace la base de datos, con las mismas reglas que al guardar
// Asientos internos (punto 3.3 de las normas): no necesitan documento. Mismo criterio que _documento_obligatorio en la base de datos
const SIN_DOCUMENTO = ["apertura", "amortizacion", "existencias", "iva", "regularizacion", "cierre", "aportacion", "otro"];

export function AsientoEditor({ tipos, cuentas, hoy, vista, asiento, documentos }: { tipos: TipoAsiento[]; cuentas: Cuenta[]; hoy: string; vista: string; asiento?: Asiento; documentos: { num: string; tipo: string; fecha: string }[] }) {
  const [lineas, setLineas] = useState<Linea[]>(() => asiento
    ? [...asiento.apuntes].sort((a, b) => a.orden - b.orden).map((x, k) => ({ k, cuenta: x.cuenta, debe: x.lado === "debe" ? String(Number(x.importe)) : "", haber: x.lado === "haber" ? String(Number(x.importe)) : "" }))
    : [0, 1, 2].map((k) => ({ k, cuenta: "", debe: "", haber: "" })));
  const [tipo, setTipo] = useState(asiento?.tipo ?? "");
  const [fecha, setFecha] = useState(asiento?.fecha ?? hoy);
  const [concepto, setConcepto] = useState(asiento?.concepto ?? "");
  const [documento, setDocumento] = useState(asiento?.documento ?? "");
  const [avisos, setAvisos] = useState<Revision[]>([]);
  const [r, enviar, pendiente] = useActionState(guardarAsiento, null);
  const siguiente = useRef(lineas.length);
  const datos = JSON.stringify(enviables(lineas));
  const completas = enviables(lineas).length > 1 && enviables(lineas).every((l) => /^[1-9]\d{0,9}$/.test(l.cuenta) && l.importe !== null && l.importe >= 0);
  const [debe, haber] = [total(lineas, "debe"), total(lineas, "haber")];
  const dif = Math.round((debe - haber) * 100) / 100;
  const elegido = tipos.find((t) => t.clave === tipo);

  useEffect(() => {
    if (!tipo || !completas) return;
    let vivo = true;
    const espera = setTimeout(() => revisarAsiento(tipo, datos).then((a) => vivo && setAvisos(a)), 500);
    return () => { vivo = false; clearTimeout(espera); };
  }, [tipo, datos, completas]);

  const nombre = (c: string) => { for (let i = c.length; i >= 3; i--) { const x = cuentas.find((y) => y.codigo === c.slice(0, i)); if (x) return x.nombre; } return null; };
  const cambiar = (k: number, x: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.k === k ? { ...l, ...x } : l)));
  return (
    <form action={enviar} className="card form">
      <input type="hidden" name="asiento" value={asiento?.id ?? ""} />
      <input type="hidden" name="vista" value={vista} />
      <input type="hidden" name="lineas" value={datos} />
      <div className="row3">
        <label>Tipo de asiento<select className="in" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} required><option value="" disabled>Elige el tipo</option>{tipos.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}</select></label>
        <label>Fecha<input className="in" type="date" name="fecha" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} required /></label>
        <label>Concepto<input className="in" name="concepto" maxLength={200} value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Por ejemplo, Fra. F2-0003" required /></label>
      </div>
      <label>Documento justificativo{tipo && SIN_DOCUMENTO.includes(tipo) ? " (no hace falta en este tipo)" : ""}
        <input className="in mono" name="documento" list="documentos" maxLength={60} autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="Número de la factura, nómina, justificante…" required={!!tipo && !SIN_DOCUMENTO.includes(tipo)} />
      </label>
      <datalist id="documentos">{documentos.map((d) => <option key={d.num} value={d.num}>{d.tipo} · {d.fecha.split("-").reverse().join("/")}</option>)}</datalist>
      {elegido && <div className="note info"><strong>Debe:</strong> {elegido.ayuda_debe}<br /><strong>Haber:</strong> {elegido.ayuda_haber}</div>}
      <datalist id="plan">{cuentas.filter((c) => c.codigo.length > 2).map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}</datalist>
      <div className="tw"><table className="t lineas">
        <thead><tr><th>Cuenta</th><th>Nombre</th><th className="num">Debe €</th><th className="num">Haber €</th><th></th></tr></thead>
        <tbody>{lineas.map((l, i) => {
          const nom = l.cuenta ? nombre(l.cuenta) : "";
          return (
            <tr key={l.k}>
              <td><input className="in mono" list="plan" inputMode="numeric" autoComplete="off" placeholder="Cuenta" aria-label={"Cuenta de la línea " + (i + 1)} value={l.cuenta} onChange={(e) => cambiar(l.k, { cuenta: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></td>
              <td className={nom === null ? "neg" : "muted"}>{nom ?? (l.cuenta.length < 3 ? "Sigue escribiendo…" : "No está en el plan")}</td>
              <td><input className="in num" type="number" min="0" step="0.01" placeholder="Debe" aria-label={"Debe de la línea " + (i + 1)} value={l.debe} onChange={(e) => cambiar(l.k, { debe: e.target.value, haber: "" })} /></td>
              <td><input className="in num" type="number" min="0" step="0.01" placeholder="Haber" aria-label={"Haber de la línea " + (i + 1)} value={l.haber} onChange={(e) => cambiar(l.k, { haber: e.target.value, debe: "" })} /></td>
              <td><button type="button" className="btn ghost sm" aria-label={"Quitar la línea " + (i + 1)} disabled={lineas.length < 2} onClick={() => setLineas((ls) => ls.filter((x) => x.k !== l.k))}>×</button></td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr><td colSpan={2}>Total</td><td className="num">{fmt(debe)}</td><td className="num">{fmt(haber)}</td><td></td></tr></tfoot>
      </table></div>
      <div className="btns"><button type="button" className="btn ghost sm" onClick={() => setLineas((ls) => [...ls, { k: siguiente.current++, cuenta: "", debe: "", haber: "" }])}>Añadir línea</button></div>
      <div aria-live="polite" className="stack">
        {(debe > 0 || haber > 0) && (dif === 0 ? <div className="note good">El debe y el haber cuadran.</div> : <div className="note bad">Faltan {fmt(Math.abs(dif))} en el {dif < 0 ? "debe" : "haber"}.</div>)}
        {tipo && completas && <Revisiones avisos={avisos.filter((a) => !a.texto.startsWith("No cuadra"))} />}
      </div>
      {r?.error && <div className="note bad" role="alert">{r.error}</div>}
      <div className="btns"><button className="btn" disabled={pendiente}>{asiento ? "Guardar los cambios" : "Guardar el asiento"}</button></div>
      <p className="hint">Puedes guardarlo aunque tenga fallos: quedará marcado con una exclamación hasta que lo corrijas.</p>
    </form>
  );
}
