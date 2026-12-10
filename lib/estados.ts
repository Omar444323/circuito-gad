// Cuenta de pérdidas y ganancias y balance de situación a partir de los saldos del libro mayor.
// Cálculo puro, sin base de datos, para poder probarlo aparte. Ver decisión 62 en docs/decisiones.md
import type { Balance } from "./balance";

export type SaldoCuenta = { cuenta: string; nombre: string; debe: number; haber: number };
export type Partida = { cuenta: string; nombre: string; importe: number };
export type Masa = { nombre: string; partidas: Partida[]; total: number };
export type Estados = {
  gastos: Partida[]; ingresos: Partida[]; totalGastos: number; totalIngresos: number; resultado: number;
  activo: Masa[]; patrimonioPasivo: Masa[]; totalActivo: number; totalPatrimonioPasivo: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const suma = (l: Partida[]) => r2(l.reduce((a, x) => a + x.importe, 0));
const masa = (nombre: string, partidas: Partida[]): Masa => ({ nombre, partidas: partidas.sort((a, b) => a.cuenta.localeCompare(b.cuenta)), total: suma(partidas) });

// Suma los saldos iniciales del punto 10 a los del mayor, como si hubiera un asiento de apertura
export function conBalanceInicial(saldos: SaldoCuenta[], inicial: Balance): SaldoCuenta[] {
  const m = new Map(saldos.map((s) => [s.cuenta, { ...s }]));
  const add = (cuenta: string, nombre: string, debe: number, haber: number) => {
    const s = m.get(cuenta) ?? { cuenta, nombre, debe: 0, haber: 0 };
    m.set(cuenta, { ...s, debe: r2(s.debe + debe), haber: r2(s.haber + haber) });
  };
  inicial.deudor.forEach((l) => add(l.cuenta, l.nombre, l.importe, 0));
  inicial.acreedor.forEach((l) => add(l.cuenta, l.nombre, 0, l.importe));
  return [...m.values()];
}

// Correcciones de valor (amortización y deterioro): restan dentro del activo aunque tengan saldo acreedor
const correccion = (c: string) => /^(28|29|39|49|59)/.test(c);

export function estadosFinancieros(saldos: SaldoCuenta[]): Estados {
  const conSaldo = saldos.map((s) => ({ cuenta: s.cuenta, nombre: s.nombre, saldo: r2(s.debe - s.haber) })).filter((s) => s.saldo !== 0);
  const p = (s: { cuenta: string; nombre: string }, importe: number): Partida => ({ cuenta: s.cuenta, nombre: s.nombre, importe: r2(importe) });

  // Grupo 6 en positivo si es deudor; grupo 7 en positivo si es acreedor. Una devolución o un descuento (608, 708…) resta en su lado
  const gastos = conSaldo.filter((s) => s.cuenta.startsWith("6")).map((s) => p(s, s.saldo));
  const ingresos = conSaldo.filter((s) => s.cuenta.startsWith("7")).map((s) => p(s, -s.saldo));
  const [totalGastos, totalIngresos] = [suma(gastos), suma(ingresos)];
  const resultado = r2(totalIngresos - totalGastos);

  const anc: Partida[] = [], ac: Partida[] = [], pn: Partida[] = [], pnc: Partida[] = [], pc: Partida[] = [];
  for (const s of conSaldo) {
    const g = s.cuenta[0];
    if (g === "6" || g === "7" || g === "8" || g === "9") continue;
    if (correccion(s.cuenta)) (g === "2" ? anc : ac).push(p(s, s.saldo));
    else if (/^1[0-3]/.test(s.cuenta)) pn.push(p(s, -s.saldo));
    else if (g === "1") pnc.push(p(s, -s.saldo));
    else if (g === "2") anc.push(p(s, s.saldo));
    else if (g === "3") ac.push(p(s, s.saldo));
    // Grupos 4 y 5: a un lado u otro según su saldo (un 472 es activo, un 477 o un 400 son pasivo)
    else if (s.saldo > 0) ac.push(p(s, s.saldo));
    else pc.push(p(s, -s.saldo));
  }
  if (resultado !== 0) pn.push({ cuenta: "129", nombre: "Resultado del ejercicio (sin regularizar)", importe: resultado });

  const activo = [masa("Activo no corriente", anc), masa("Activo corriente", ac)];
  const patrimonioPasivo = [masa("Patrimonio neto", pn), masa("Pasivo no corriente", pnc), masa("Pasivo corriente", pc)];
  return {
    gastos, ingresos, totalGastos, totalIngresos, resultado,
    activo, patrimonioPasivo, totalActivo: r2(activo.reduce((a, m) => a + m.total, 0)), totalPatrimonioPasivo: r2(patrimonioPasivo.reduce((a, m) => a + m.total, 0)),
  };
}
