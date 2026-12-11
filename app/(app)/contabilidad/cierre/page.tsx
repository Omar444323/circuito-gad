import { cerrarEjercicio, reabrirEjercicio } from "@/app/acciones-contabilidad";
import { CabeceraContabilidad } from "@/components/Contabilidad";
import { Form } from "@/components/Form";
import { contabilidadDe, type Cerrado, type PuntoCierre } from "@/lib/contabilidad";
import { fecha, fechaHora } from "@/lib/formato";

const dia = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const marca = (p: PuntoCierre) => (p.ok ? "good" : p.nivel === "error" ? "bad" : "warn");

// Punto 9 de las normas: el alumno escribe la regularización, el cierre y la apertura; la app comprueba y protege lo cerrado
export default async function CierreEjercicio({ searchParams }: { searchParams: Promise<{ empresa?: string; fecha?: string }> }) {
  const q = await searchParams;
  const { s, prof, grupos, empresa } = await contabilidadDe(q.empresa);
  const [{ data: mod }, { data: hoy }, { data: cerrados }] = await Promise.all([
    s.from("modulos").select("activo").eq("clave", "cierre").maybeSingle(),
    s.rpc("hoy"),
    s.from("ejercicios_cerrados").select("fecha, cerro_nombre, cerrado_en").eq("empresa_id", empresa).order("fecha", { ascending: false }),
  ]);
  const cabecera = <CabeceraContabilidad actual="/cierre" prof={prof} grupos={grupos} empresa={empresa} texto="Regularización, cierre y apertura del ejercicio, comprobados con vuestros asientos." />;
  if (!prof && !mod?.activo) return <>{cabecera}<div className="note info">Esta parte se abre cuando la profesora active el bloque de fin de ejercicio.</div></>;
  const f = dia(q.fecha) || String(hoy ?? "").slice(0, 10);
  const [{ data: puntos, error }, { data: apertura }] = await Promise.all([
    s.rpc("comprobar_cierre", { p_empresa: empresa, p_fecha: f }),
    s.rpc("comprobar_apertura", { p_empresa: empresa }),
  ]);
  const lista = (puntos ?? []) as PuntoCierre[];
  const listo = !error && !lista.some((p) => !p.ok && p.nivel === "error");
  const hechos = (cerrados ?? []) as Cerrado[];
  const ap = apertura as { ok: boolean; texto: string } | null;
  return (
    <>
      {cabecera}
      {prof && !mod?.activo && <div className="note warn">Los grupos todavía no ven esta pestaña y no se puede cerrar: se abre al activar el bloque de fin de ejercicio.</div>}
      <div className="note info">Los asientos los escribís vosotros: primero la regularización (grupos 6 y 7 contra la 129) y después el cierre, con la fecha de cierre, que deja todas las cuentas a cero, también las del saldo inicial facilitado. Cuando todo está bien, la profesora cierra el ejercicio y lo que hay hasta esa fecha ya no se puede cambiar. El ejercicio siguiente empieza con vuestro asiento de apertura.</div>
      {hechos.length > 0 && <section className="card"><h3>Ejercicios cerrados</h3><div className="tw"><table className="t"><thead><tr><th>Cerrado a</th><th>Lo cerró</th><th>Cuándo</th></tr></thead><tbody>
        {hechos.map((c) => <tr key={c.fecha}><td>{fecha(c.fecha)}</td><td>{c.cerro_nombre}</td><td>{fechaHora(c.cerrado_en)}</td></tr>)}
      </tbody></table></div>
        {ap && <div className={"note " + (ap.ok ? "good" : "warn")}>{ap.texto}</div>}
        {prof && <details><summary className="btn ghost sm">Reabrir el último cierre</summary><Form action={reabrirEjercicio} boton="Sí, reabrir" clase="btn danger sm"><input type="hidden" name="empresa" value={empresa} /><p className="hint">Solo si se cerró antes de tiempo: el grupo podrá volver a cambiar los asientos hasta el {fecha(hechos[0].fecha)}.</p></Form></details>}
      </section>}
      <section className="card"><h3>Comprobar el cierre</h3>
        <form className="correo-filtros no-print" action="/contabilidad/cierre">
          {prof && <input type="hidden" name="empresa" value={empresa} />}
          <label>Fecha de cierre<input className="in" type="date" name="fecha" defaultValue={f} /></label><button className="btn ghost">Comprobar</button>
        </form>
        {error ? <div className="note bad">{error.message}</div> : lista.map((p) => <div key={p.texto} className={"note " + marca(p)}>{p.ok ? "✓ " : ""}{p.texto}</div>)}
        {prof && listo && <Form action={cerrarEjercicio} boton={`Cerrar el ejercicio a ${fecha(f)}`}><input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="fecha" value={f} /></Form>}
        {!prof && listo && <div className="note good">Todo listo: avisad a la profesora para que cierre el ejercicio.</div>}
      </section>
    </>
  );
}
