import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { BALANCE_INICIAL, total } from "../lib/balance";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
  const dir = "supabase/migrations";
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 60000);
const saldo = (g: number, cuentas: string[]) => total(BALANCE_INICIAL[g].deudor.filter((l) => cuentas.includes(l.cuenta)));

describe("balance inicial", () => {
  it("cuadra con el total de las normas en los seis grupos", () => {
    const totales = { 1: 75000, 2: 90000, 3: 75000, 4: 55000, 5: 55000, 6: 70000 };
    expect(Object.fromEntries(Object.entries(BALANCE_INICIAL).map(([g, b]) => [g, total(b.deudor)]))).toEqual(totales);
    expect(Object.fromEntries(Object.entries(BALANCE_INICIAL).map(([g, b]) => [g, total(b.acreedor)]))).toEqual(totales);
  });
  it("coincide con el dinero y las existencias con las que empieza cada empresa", async () => {
    const bancos = (await db.query<{ id: number; s: number }>("select id, saldo_inicial::float s from public.empresas where tipo = 'grupo' order by id")).rows;
    expect(bancos.map((x) => [x.id, x.s])).toEqual([1, 2, 3, 4, 5, 6].map((g) => [g, saldo(g, ["572"])]));
    const arts = (await db.query<{ e: number; c: string; v: number }>("select empresa_id e, cuenta::text c, sum(valor)::float v from public.articulos group by 1, 2 order by 1, 2")).rows;
    const esperado = Object.entries(BALANCE_INICIAL).flatMap(([g, b]) => b.deudor.filter((l) => l.cuenta.startsWith("3")).map((l) => ({ e: Number(g), c: l.cuenta, v: l.importe })));
    expect(arts).toEqual(esperado);
  });
  it("todas las cuentas existen en el plan", async () => {
    const codigos = new Set((await db.query<{ codigo: string }>("select codigo from public.plan_cuentas")).rows.map((x) => x.codigo));
    expect(Object.values(BALANCE_INICIAL).flatMap((b) => [...b.deudor, ...b.acreedor]).filter((l) => !codigos.has(l.cuenta))).toEqual([]);
  });
});