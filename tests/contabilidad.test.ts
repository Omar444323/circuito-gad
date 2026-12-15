import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { crearCuentasDeGrupo, entrar, entrarEnEmpresa } from "./cuentas";

const U = { prof: "00000000-0000-0000-0000-000000000000", g1: "00000000-0000-0000-0000-000000000011", g2: "00000000-0000-0000-0000-000000000021", g2b: "00000000-0000-0000-0000-000000000022" };
type Fila = Record<string, string | number | boolean | null>;
type Linea = [string, "debe" | "haber", number];
type Aviso = { nivel: string; texto: string };
let db: PGlite;

async function acto(id: string, sql: string, params: unknown[] = [], acceso = entrarEnEmpresa): Promise<Fila[]> {
  await db.exec("begin");
  try {
    await acceso(db, id);
    await db.exec("set local role authenticated");
    const r = (await db.query<Fila>(sql, params)).rows;
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
// «D 600 100» y «H 400 121», separados por comas
const L = (s: string): Linea[] => s.split(",").map((x) => { const [l, c, i] = x.trim().split(" "); return [c, l === "D" ? "debe" : "haber", Number(i)]; });
const json = (s: string) => JSON.stringify(L(s).map(([cuenta, lado, importe]) => ({ cuenta, lado, importe })));
const revisar = async (tipo: string, s: string) => (await acto(U.g2, "select public.revisar_asiento($1, $2::jsonb) r", [tipo, json(s)]))[0].r as unknown as Aviso[];
const errores = async (tipo: string, s: string) => (await revisar(tipo, s)).filter((a) => a.nivel === "error").map((a) => a.texto);
const guardar = async (u: string, tipo: string, s: string, id: number | null = null, fecha = "2026-12-01", concepto = "Prueba") => Number((await acto(u, "select public.guardar_asiento($1, $2, $3, $4, $5::jsonb) id", [id, tipo, fecha, concepto, json(s)]))[0].id);
const asiento = async (id: number) => (await db.query<Fila>("select * from public.asientos where id = $1", [id])).rows[0];
const mayor = async (u: string, g: number, extra = "") => acto(u, `select cuenta, nombre, debe::float debe, haber::float haber, movimientos from public.libro_mayor(${g}::smallint${extra})`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
  const dir = "supabase/migrations";
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await crearCuentasDeGrupo(db);
  for (const k of ["prof", "g1", "g2", "g2b"] as const) {
    await db.query("insert into auth.users values ($1)", [U[k]]);
    await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id) values ($1,$2,$3,$4,$5)", [U[k], k, "Persona " + k, k === "prof" ? "profesora" : "alumno", k === "prof" ? null : Number(k[1])]);
  }
  await db.query("update public.ajustes_demo set permitido = true, fecha_simulada = '2026-12-10'");
}, 60000);

describe("plan de cuentas", () => {
  it("está entero y cabe en una sola consulta", async () => {
    const r = await acto(U.g2, "select codigo, nombre from public.plan_cuentas");
    expect(r.length).toBe(909);
    const n = Object.fromEntries(r.map((x) => [x.codigo, x.nombre]));
    expect([n["100"], n["4751"], n["705"]]).toEqual(["Capital social", "Hacienda Pública, acreedora por retenciones practicadas", "Prestaciones de servicios"]);
  });
  it("las cuentas que citan las reglas existen en el plan", async () => {
    const { rows } = await db.query(`select clave, x from public.tipos_asiento, lateral (
      select unnest(debe) x union select unnest(haber) union select jsonb_array_elements_text(e->'cuentas') from jsonb_array_elements(exige || pistas) e) c
      where not exists (select 1 from public.plan_cuentas where codigo = x)`);
    expect(rows).toEqual([]);
  });
  it("la migración se puede repetir sin perder nada", async () => {
    // Con las que vienen detrás, que redefinen algunas de sus funciones
    const dir = "supabase/migrations";
    for (const f of readdirSync(dir).sort().filter((x) => x >= "20261210000200")) await db.exec(readFileSync(dir + "/" + f, "utf8"));
    expect((await db.query("select 1 from public.plan_cuentas")).rows).toHaveLength(909);
  });
});

// Un asiento bien hecho no puede llevar ni errores ni recomendaciones
const BIEN: [string, string][] = [
  ["apertura", "D 217 3000, D 572 27000, H 100 30000"],
  ["aportacion", "D 572 50000, H 100 50000"],
  ["compra", "D 600 1000, D 472 210, H 400 1210"],
  ["compra", "D 601 1000, D 472 100, H 5720001 1100"],
  ["gasto", "D 621 500, D 472 105, H 410 605"],
  ["gasto", "D 649 125, H 410 125"],
  ["gasto", "D 623 1000, D 472 210, H 4751 150, H 410 1060"],
  ["venta", "D 430 1815, H 701 1500, H 477 315"],
  ["venta", "D 572 121, H 705 100, H 477 21"],
  ["venta", "D 430 1185.80, D 706 20, H 700 1000, H 477 205.80"],
  ["devolucion_compra", "D 400 121, H 608 100, H 472 21"],
  ["devolucion_venta", "D 709 100, D 477 21, H 430 121"],
  ["cobro", "D 572 1200, D 626 10, H 430 1210"],
  ["pago", "D 410 605, D 626 2, H 572 607"],
  ["nomina", "D 640 963.90, D 642 147.50, D 471 24.46, H 465 930.86, H 475 0, H 476 0, H 740 205"],
  ["nomina", "D 640 2000, D 642 600, H 465 1630, H 476 730, H 4751 240"],
  ["pago_nomina", "D 465 1630, H 572 1630"],
  ["pago_impuestos", "D 476 730, H 572 730"],
  ["devolucion_impuestos", "D 572 24.46, H 471 24.46"],
  ["iva", "D 477 315, H 472 210, H 4750 105"],
  ["iva", "D 477 100, D 4700 110, H 472 210"],
  ["inmovilizado", "D 217 1000, D 472 210, H 523 1210"],
  ["amortizacion", "D 681 250, H 2817 250"],
  ["existencias", "D 610 500, H 300 500"],
  ["existencias", "D 350 800, H 712 800"],
  ["prestamo", "D 572 10000, H 170 10000"],
  ["cuota", "D 520 800, D 662 50, H 572 850"],
  ["fianza", "D 565 200, H 572 200"],
  ["fianza", "D 572 200, H 560 200"],
  ["banco", "D 626 5, H 572 5"],
  ["regularizacion", "D 700 1000, H 600 600, H 129 400"],
  ["cierre", "D 100 1000, H 572 1000"],
  ["otro", "D 300 10, H 999 0, H 400 10"],
];
const MAL: [string, string, RegExp][] = [
  ["compra", "D 600 1000, D 472 210, H 400 1200", /^No cuadra: el debe suma 1\.210,00 € y el haber 1\.200,00 €\. Faltan 10,00 € en el haber$/],
  ["compra", "D 300 1000, D 472 210, H 400 1210", /Las existencias \(grupo 3\) se ajustan al cierre/],
  ["compra", "D 600 1000, D 477 210, H 400 1210", /va la 472, no la 477/],
  ["compra", "D 400 1210, H 600 1000, H 472 210", /^La 600 \(Compras de mercaderías\) va en el debe, no en el haber$/],
  ["compra", "D 600 1000, D 472 210, H 410 1210", /va la 400, no la 410/],
  ["gasto", "D 628 100, D 472 21, H 400 121", /va la 410, no la 400/],
  ["venta", "D 430 121, H 700 100, H 472 21", /va la 477, no la 472/],
  ["cobro", "D 430 100, H 572 100", /^La 572 .* va en el debe, no en el haber$/],
  ["cobro", "D 572 121, H 700 121", /se salda la 430/],
  ["pago", "D 600 100, H 572 100", /se salda la 400 o la 410/],
  ["nomina", "D 640 2000, H 476 130, H 4751 240, H 572 1630, H 100 0", /no es propia del tipo «Nómina»/],
  ["inmovilizado", "D 217 1000, D 472 210, H 400 1210", /va en la 523/],
  ["amortizacion", "D 681 250, H 217 250", /amortización acumulada/],
  ["existencias", "D 300 5, H 310 5", /^Falta la variación/],
  ["regularizacion", "D 700 10, H 572 10", /Solo se cierran gastos e ingresos/],
  ["otro", "D 999 10, H 400 10", /^La cuenta 999 no está en el plan de cuentas$/],
  ["otro", "D 57 10, H 400 10", /^La 57 es un grupo o subgrupo/],
  ["otro", "D 572 0, H 400 0", /^El asiento no tiene importes$/],
];

describe("revisión de asientos", () => {
  it.each(BIEN.filter(([t]) => t !== "otro"))("bien hecho, sin avisos: %s · %s", async (tipo, s) => { expect(await revisar(tipo, s)).toEqual([]); });
  it.each(MAL)("con fallo: %s · %s", async (tipo, s, texto) => { expect((await errores(tipo, s)).some((e) => texto.test(e)), (await errores(tipo, s)).join(" / ")).toBe(true); });
  it("todos los tipos tienen al menos un ejemplo correcto", async () => {
    const { rows } = await db.query<{ clave: string }>("select clave from public.tipos_asiento");
    expect(rows.map((r) => r.clave).filter((c) => !BIEN.some(([t]) => t === c))).toEqual([]);
  });
  it("el descuadre salta en cualquier tipo", async () => {
    const { rows } = await db.query<{ clave: string }>("select clave from public.tipos_asiento");
    for (const { clave } of rows) expect((await errores(clave, "D 572 100, H 572 90"))[0], clave).toMatch(/^No cuadra/);
  });
  it("sin IVA o con una cuota rara solo recomienda, no marca el asiento", async () => {
    const sin = await revisar("compra", "D 600 100, H 400 100");
    const raro = await revisar("compra", "D 600 100, D 472 18, H 400 118");
    expect([sin, raro].map((x) => x.map((a) => a.nivel))).toEqual([["aviso"], ["aviso"]]);
    expect(raro[0].texto).toMatch(/Al 21 % serían 21,00 €/);
  });
});

describe("diario, mayor y saldos", () => {
  let mal = 0;
  it("se guardan con número correlativo, quién lo hizo y su revisión", async () => {
    const a = await asiento(await guardar(U.g2, "aportacion", "D 572 30000, H 100 30000"));
    mal = await guardar(U.g2, "compra", "D 600 1000, D 472 210, H 400 1200");
    const b = await asiento(mal);
    const c = await asiento(await guardar(U.g1, "aportacion", "D 572 10, H 100 10"));
    expect([a.num, b.num, c.num]).toEqual([1, 2, 1]);
    expect([a.con_error, b.con_error, Number(b.descuadre), b.elaboro_nombre]).toEqual([false, true, 10, "Persona g2"]);
  });
  it("con un asiento descuadrado, el mayor no cuadra; al corregirlo, sí", async () => {
    const dif = async () => (await mayor(U.g2, 2)).reduce((t, c) => t + Number(c.debe) - Number(c.haber), 0);
    expect(await dif()).toBeCloseTo(10, 2);
    expect(await guardar(U.g2b, "compra", "D 600 1000, D 472 210, H 400 1210", mal)).toBe(mal);
    expect(await dif()).toBeCloseTo(0, 2);
    const a = await asiento(mal);
    // Cuadra y sus cuentas están bien: solo le falta el documento justificativo (punto 3.3)
    expect([a.num, a.elaboro_nombre, a.cambio_nombre]).toEqual([2, "Persona g2", "Persona g2b"]);
    expect((a.avisos as unknown as Aviso[]).filter((x) => x.nivel === "error").map((x) => x.texto)).toEqual([expect.stringMatching(/Falta el documento justificativo/)]);
    expect((await db.query("select 1 from public.apuntes where asiento_id = $1", [mal])).rows).toHaveLength(3);
  });
  it("el mayor lleva el saldo tras cada apunte, por fecha", async () => {
    await guardar(U.g2, "pago", "D 400 1210, D 626 5, H 572 1215", null, "2026-12-05");
    const [banco] = await mayor(U.g2, 2, ", '572'");
    expect((banco.movimientos as unknown as { saldo: number }[]).map((m) => m.saldo)).toEqual([30000, 28785]);
    const [prov] = await mayor(U.g2, 2, ", '400'");
    expect([prov.debe, prov.haber]).toEqual([1210, 1210]);
    expect((await mayor(U.g2, 2, ", null, '2026-12-04'")).find((c) => c.cuenta === "572")).toMatchObject({ debe: 30000, haber: 0 });
  });
  it("lo anulado se conserva, pero no cuenta", async () => {
    const id = await guardar(U.g2, "banco", "D 626 7, H 572 7");
    await acto(U.g2, "select public.anular_asiento($1)", [id]);
    expect((await mayor(U.g2, 2)).find((c) => c.cuenta === "626")).toMatchObject({ debe: 5 });
    expect((await asiento(id)).anulado_nombre).toBe("Persona g2");
    await expect(guardar(U.g2, "banco", "D 626 7, H 572 7", id)).rejects.toThrow(/anulado/);
    await expect(acto(U.g2, "select public.anular_asiento($1)", [id])).rejects.toThrow(/ya está anulado/);
  });
  it("no se guarda lo que no se puede leer", async () => {
    await expect(guardar(U.g2, "nada", "D 572 1, H 100 1")).rejects.toThrow(/tipo de asiento/);
    await expect(guardar(U.g2, "otro", "D 572 1, H 100 1", null, "2026-12-11")).rejects.toThrow(/posterior a hoy/);
    await expect(guardar(U.g2, "otro", "D 572 1, H 100 1", null, "2026-12-01", "  ")).rejects.toThrow(/concepto/);
    await expect(guardar(U.g2, "otro", "D 572 -1, H 100 -1")).rejects.toThrow(/negativos/);
    await expect(guardar(U.g2, "otro", "D banco 1, H 100 1")).rejects.toThrow(/con su número/);
    await expect(acto(U.g2, "select public.guardar_asiento(null, 'otro', '2026-12-01', 'x', '[]')")).rejects.toThrow(/al menos una línea/);
    await expect(acto(U.g2, `select public.guardar_asiento(null, 'otro', '2026-12-01', 'x', '[{"cuenta":"572","lado":"debe","importe":null}]')`)).rejects.toThrow(/necesita un importe/);
  });
});

describe("documento justificativo y revisión (normas 3.3 y 3.8)", () => {
  const conDoc = async (tipo: string, s: string, doc: string | null) => asiento(Number((await acto(U.g2, "select public.guardar_asiento(null, $1, '2026-12-01', 'Prueba', $2::jsonb, $3) id", [tipo, json(s), doc]))[0].id));
  const errs = (a: Fila) => (a.avisos as unknown as Aviso[]).filter((x) => x.nivel === "error").map((x) => x.texto);
  it("exige un documento del archivo, salvo en los asientos internos", async () => {
    const a = await conDoc("compra", "D 600 100, D 472 21, H 400 121", "F9-9999");
    expect([a.documento, errs(a)]).toEqual(["F9-9999", ["El documento F9-9999 no está en el archivo de tu empresa"]]);
    for (const [tipo, l] of [["iva", "D 477 21, H 472 21"], ["amortizacion", "D 681 100, H 2813 100"], ["regularizacion", "D 129 100, H 600 100"]])
      expect(errs(await conDoc(tipo, l, null)).filter((x) => /documento/.test(x))).toEqual([]);
    const otro = await conDoc("otro", "D 572 1, H 100 1", null);
    expect((otro.avisos as unknown as Aviso[]).map((x) => x.texto)).toContain("Si no es un asiento interno de ajuste, indica el documento que lo justifica");
  });
  it("lo revisa otra persona y una corrección quita la revisión", async () => {
    const id = Number((await conDoc("aportacion", "D 572 5, H 100 5", null)).id);
    const revisar = (u: string) => acto(u, "select public.marcar_asiento_revisado($1)", [id]);
    await expect(revisar(U.g2)).rejects.toThrow(/otra persona/);
    await expect(revisar(U.g1)).rejects.toThrow(/no es de tu empresa/);
    await revisar(U.g2b);
    expect((await asiento(id)).revisado_nombre).toBe("Persona g2b");
    await expect(revisar(U.g2b)).rejects.toThrow(/ya está revisado/);
    await guardar(U.g2b, "aportacion", "D 572 6, H 100 6", id);
    expect((await asiento(id)).revisado_nombre).toBeNull();
    await expect(revisar(U.g2b)).rejects.toThrow(/otra persona/);
    await revisar(U.g2);
    expect((await asiento(id)).revisado_nombre).toBe("Persona g2");
  });
});

describe("quién ve y quién escribe", () => {
  it("cada empresa solo lo suyo; la profesora lo ve todo y no escribe", async () => {
    expect(new Set((await acto(U.g1, "select empresa_id from public.asientos")).map((x) => x.empresa_id))).toEqual(new Set([1]));
    expect(await acto(U.g1, "select * from public.apuntes")).toHaveLength(2);
    expect(new Set((await acto(U.prof, "select empresa_id from public.asientos")).map((x) => x.empresa_id))).toEqual(new Set([1, 2]));
    await expect(mayor(U.g1, 2)).rejects.toThrow(/otra empresa/);
    expect((await mayor(U.prof, 2)).length).toBeGreaterThan(0);
    await expect(guardar(U.prof, "otro", "D 572 1, H 100 1")).rejects.toThrow(/no actúa/);
    const [{ id }] = await acto(U.prof, "select id from public.asientos where empresa_id = 2 limit 1");
    await expect(guardar(U.g1, "otro", "D 572 1, H 100 1", Number(id))).rejects.toThrow(/no es de tu empresa/);
    await expect(acto(U.g1, "select public.anular_asiento($1)", [id])).rejects.toThrow(/no es de tu empresa/);
  });
  it("con el usuario personal no se ve ni se escribe la contabilidad", async () => {
    for (const t of ["asientos", "apuntes"]) expect(await acto(U.g2, "select * from public." + t, [], entrar)).toHaveLength(0);
    await expect(acto(U.g2, "select * from public.libro_mayor(2::smallint)", [], entrar)).rejects.toThrow(/otra empresa/);
    await expect(acto(U.g2, "select public.guardar_asiento(null, 'otro', '2026-12-01', 'x', $1::jsonb)", [json("D 572 1, H 100 1")], entrar)).rejects.toThrow(/cuenta personal/);
  });
});
