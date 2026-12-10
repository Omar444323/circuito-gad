import { BALANCE_INICIAL, FECHA_BALANCE, total } from "@/lib/balance";
import { fecha, fmt } from "@/lib/formato";

export function BalanceInicial({ empresa }: { empresa: number }) {
  const b = BALANCE_INICIAL[empresa];
  if (!b) return null;
  return (
    <section className="card" id="balance"><h2>Balance inicial a {fecha(FECHA_BALANCE)}</h2>
      <p className="hint" style={{ marginBottom: 12 }}>Son los saldos iniciales que facilita la profesora (punto 10 de las normas). No se pueden cambiar y no reflejan lo que habéis hecho después. No son una operación vuestra, así que no hay que escribir un asiento de apertura.</p>
      <div className="tw"><table className="t">
        <thead><tr><th>Cuenta</th><th>Denominación</th><th className="num">Saldo deudor</th><th className="num">Saldo acreedor</th></tr></thead>
        <tbody>
          {b.deudor.map((l) => <tr key={l.cuenta}><td className="ref">{l.cuenta}</td><td>{l.nombre}</td><td className="num">{fmt(l.importe)}</td><td></td></tr>)}
          {b.acreedor.map((l) => <tr key={l.cuenta}><td className="ref">{l.cuenta}</td><td>{l.nombre}</td><td></td><td className="num">{fmt(l.importe)}</td></tr>)}
        </tbody>
        <tfoot><tr><td></td><td>Total</td><td className="num">{fmt(total(b.deudor))}</td><td className="num">{fmt(total(b.acreedor))}</td></tr></tfoot>
      </table></div>
    </section>
  );
}