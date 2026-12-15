import { describe, expect, it } from "vitest";
import { BALANCE_INICIAL } from "../lib/balance";
import { conBalanceInicial, estadosFinancieros, type SaldoCuenta } from "../lib/estados";

const S = (cuenta: string, debe: number, haber: number): SaldoCuenta => ({ cuenta, nombre: "Cuenta " + cuenta, debe, haber });
// Compra de 1.000 + IVA a crédito, venta de 1.500 + IVA cobrada, amortización de 200, pago parcial de 600 al proveedor
const MOVIMIENTOS = [S("600", 1000, 0), S("472", 210, 0), S("400", 600, 1210), S("430", 1815, 0), S("700", 0, 1500), S("477", 0, 315), S("681", 200, 0), S("2813", 0, 200), S("572", 0, 600)];

describe("estados financieros", () => {
  it("la cuenta de pérdidas y ganancias sale de los grupos 6 y 7", () => {
    const e = estadosFinancieros(MOVIMIENTOS);
    expect([e.totalGastos, e.totalIngresos, e.resultado]).toEqual([1200, 1500, 300]);
  });
  it("el balance cuadra y coloca cada cuenta en su masa", () => {
    const e = estadosFinancieros(conBalanceInicial(MOVIMIENTOS, BALANCE_INICIAL[1]));
    expect(e.totalActivo).toBe(e.totalPatrimonioPasivo);
    const en = (m: string, c: string) => e.activo.concat(e.patrimonioPasivo).find((x) => x.nombre === m)?.partidas.find((p) => p.cuenta === c)?.importe;
    expect(en("Activo no corriente", "2813")).toBe(-200);
    expect(en("Activo corriente", "472")).toBe(210);
    expect(en("Activo corriente", "572")).toBe(25400);
    expect(en("Pasivo corriente", "400")).toBe(610);
    expect(en("Pasivo corriente", "477")).toBe(315);
    expect(en("Patrimonio neto", "100")).toBe(65000);
    expect(en("Patrimonio neto", "129")).toBe(300);
    // 75.000 iniciales + 300 de resultado + 925 de deudas a corto plazo
    expect(e.totalActivo).toBe(76225);
  });
  it("sin asientos, el balance es el inicial de cada grupo", () => {
    for (const [g, b] of Object.entries(BALANCE_INICIAL)) {
      const e = estadosFinancieros(conBalanceInicial([], b));
      expect([Number(g), e.totalActivo, e.resultado]).toEqual([Number(g), e.totalPatrimonioPasivo, 0]);
    }
  });
});

describe("saldo inicial facilitado en el mayor", () => {
  it("abre cada cuenta del punto 10 con su línea y desplaza los saldos", async () => {
    const { mayorConSaldosIniciales, SALDO_INICIAL } = await import("../lib/estados");
    const mayor = [{ cuenta: "572", nombre: "Bancos", debe: 0, haber: 121, movimientos: [{ asiento: 9, num: 1, fecha: "2026-11-05", concepto: "Pago", lado: "haber" as const, importe: 121, saldo: -121, con_error: false }] }];
    const r = mayorConSaldosIniciales(mayor, BALANCE_INICIAL[1], "2026-11-01");
    const bancos = r.find((c) => c.cuenta === "572")!;
    expect([bancos.debe, bancos.haber]).toEqual([26000, 121]);
    expect(bancos.movimientos!.map((m) => [m.concepto, m.saldo])).toEqual([[SALDO_INICIAL, 26000], ["Pago", 25879]]);
    expect(r.find((c) => c.cuenta === "100")!.haber).toBe(65000);
    expect(r.map((c) => c.cuenta)).toEqual([...r.map((c) => c.cuenta)].sort());
  });
});
