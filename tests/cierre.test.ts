import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { BALANCE_INICIAL } from "../lib/balance";
import { crearCuentasDeGrupo, entrarEnEmpresa } from "./cuentas";

const U = { prof: "00000000-0000-0000-0000-000000000000", g4: "00000000-0000-0000-0000-000000000041", g4b: "00000000-0000-0000-0000-000000000042", g3: "00000000-0000-0000-0000-000000000031" };
type Fila = Record<string, unknown>;
type Punto = { ok: boolean; nivel: string; texto: string };
let db: PGlite;

async function acto(id: string, sql: string, params: unknown[] = []): Promise<Fila[]> {
  await db.exec("begin");
  try {
    await entrarEnEmpresa(db, id);
    await db.exec("set local role authenticated");
    const r = (await db.query<Fila>(sql, params)).rows;
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
// «D 600 100, H 400 121»
const json = (s: string) => JSON.stringify(s.split(",").map((x) => { const [l, c, i] = x.trim().split(" "); return { cuenta: c, lado: l === "D" ? "debe" : "haber", importe: Number(i) }; }));
const guardar = async (tipo: string, fecha: string, s: string, id: number | null = null, u = U.g4) =>
  Number((await acto(u, "select public.guardar_asiento($1, $2, $3, 'Prueba', $4::jsonb, null) id", [id, tipo, fecha, json(s)]))[0].id);
const comprobar = async (fecha: string, u = U.g4) => (await acto(u, "select public.comprobar_cierre(4::smallint, $1::date) r", [fecha]))[0].r as Punto[];
const fallos = (p: Punto[]) => p.filter((x) => !x.ok && x.nivel === "error").map((x) => x.texto);
const cerrar = (fecha: string, u = U.prof) => acto(u, "select public.cerrar_ejercicio(4::smallint, $1::date)", [fecha]);
const apertura = async () => (await acto(U.g4, "select public.comprobar_apertura(4::smallint) r"))[0].r as { ok: boolean; texto: string } | null;
const revisarTodo = () => db.query("update public.asientos set revisado_nombre = 'Otra', revisado_en = now() where empresa_id = 4 and revisado_en is null");
const modulo = (activo: boolean) => db.query("update public.modulos set activo = $1 where clave = 'cierre'", [activo]);

// G4: 215 10.000, 216 6.000, 217 6.000, 218 9.000, 572 24.000 / 100 47.000, 113 8.000. Gasta 125 y cobra un servicio de 500
const CIERRE = "D 100 47000, D 113 8000, D 129 375, H 215 10000, H 216 6000, H 217 6000, H 218 9000, H 572 24375";
const APERTURA = "D 215 10000, D 216 6000, D 217 6000, D 218 9000, D 572 24375, H 100 47000, H 113 8000, H 129 375";
const ids: Record<string, number> = {};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
  const dir = "supabase/migrations";
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await crearCuentasDeGrupo(db);
  for (const k of ["prof", "g4", "g4b", "g3"] as const) {
    await db.query("insert into auth.users values ($1)", [U[k]]);
    await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id) values ($1,$2,$3,$4,$5)", [U[k], k, "Persona " + k, k === "prof" ? "profesora" : "alumno", k === "prof" ? null : Number(k[1])]);
  }
  await db.query("update public.ajustes_demo set permitido = true, fecha_simulada = '2026-12-10'");
  ids.gasto = await guardar("otro", "2026-11-05", "D 629 125, H 572 125");
  ids.ingreso = await guardar("otro", "2026-11-10", "D 572 500, H 705 500");
}, 60000);

describe("saldos iniciales", () => {
  it("la base tiene los mismos que el punto 10 de lib/balance.ts", async () => {
    const { rows } = await db.query<{ empresa_id: number; cuenta: string; saldo: string }>("select empresa_id, cuenta, saldo from public.saldos_iniciales order by 1, 2");
    const esperado = Object.entries(BALANCE_INICIAL).flatMap(([g, b]) => [...b.deudor.map((l) => [Number(g), l.cuenta, l.importe]), ...b.acreedor.map((l) => [Number(g), l.cuenta, -l.importe])]);
    expect(rows.map((r) => [r.empresa_id, r.cuenta, Number(r.saldo)])).toEqual(esperado.sort((a, b) => (a[0] as number) - (b[0] as number) || String(a[1]).localeCompare(String(b[1]))));
  });
});

describe("cierre del ejercicio (punto 9)", () => {
  it("sin el bloque de fin de ejercicio no se puede cerrar", async () => {
    await modulo(false);
    expect(fallos(await comprobar("2026-11-30"))[0]).toMatch(/no está activado/);
    await modulo(true);
  });
  it("pide la regularización y el cierre, y dice qué cuentas quedan con saldo", async () => {
    const f = fallos(await comprobar("2026-11-30"));
    expect(f).toContain("Falta el asiento de regularización de gastos e ingresos");
    expect(f).toContain("Falta el asiento de cierre con fecha 30/11/2026");
    ids.regularizacion = await guardar("regularizacion", "2026-11-30", "D 705 500, H 629 100, H 129 400");
    expect(fallos(await comprobar("2026-11-30")).join()).toMatch(/aún tienen saldo: 629 \(25,00/);
    await guardar("regularizacion", "2026-11-30", "D 705 500, H 629 125, H 129 375", ids.regularizacion);
    // Un cierre que se deja el saldo inicial de la 113 no vale
    ids.cierre = await guardar("cierre", "2026-11-30", "D 100 47000, D 113 7000, D 129 375, H 215 10000, H 216 6000, H 217 6000, H 218 9000, H 572 23375");
    expect(fallos(await comprobar("2026-11-30")).join()).toMatch(/113 \(1\.000,00.*572 \(1\.000,00/);
    await guardar("cierre", "2026-11-30", CIERRE, ids.cierre);
    const p = await comprobar("2026-11-30");
    expect(fallos(p)).toEqual([]);
    expect(p.find((x) => x.nivel === "aviso" && !x.ok)?.texto).toMatch(/4 asientos sin revisar/);
  });
  it("el cierre tiene que ser el último asiento del ejercicio", async () => {
    const tarde = await guardar("otro", "2026-11-30", "D 629 10, H 572 10");
    expect(fallos(await comprobar("2026-11-30")).join()).toMatch(/tiene que ser el último/);
    await acto(U.g4, "select public.anular_asiento($1)", [tarde]);
  });
  it("solo cierra la profesora, y solo si no quedan errores", async () => {
    await expect(cerrar("2026-11-30", U.g4)).rejects.toThrow(/Solo la profesora/);
    await expect(cerrar("2026-11-29")).rejects.toThrow(/Todavía no se puede cerrar: .*Falta el asiento de cierre/);
    await expect(acto(U.g3, "select public.comprobar_cierre(4::smallint, '2026-11-30')")).rejects.toThrow(/otra empresa/);
    await revisarTodo();
    await cerrar("2026-11-30");
    expect((await acto(U.g4, "select fecha::text, cerro_nombre from public.ejercicios_cerrados"))).toEqual([{ fecha: "2026-11-30", cerro_nombre: "Persona prof" }]);
    expect(fallos(await comprobar("2026-11-30")).join()).toMatch(/ya está cerrado/);
  });
  it("lo cerrado no se cambia, pero lo nuevo sí", async () => {
    await expect(guardar("otro", "2026-11-20", "D 629 10, H 572 10")).rejects.toThrow(/está cerrado a 30\/11\/2026/);
    await expect(guardar("otro", "2026-12-02", "D 629 10, H 572 10", ids.gasto)).rejects.toThrow(/está cerrado/);
    await expect(acto(U.g4, "select public.anular_asiento($1)", [ids.ingreso])).rejects.toThrow(/está cerrado/);
    // Marcar revisado no cambia el asiento
    await db.query("update public.asientos set revisado_en = null, revisado_nombre = null where id = $1", [ids.ingreso]);
    await acto(U.g4b, "select public.marcar_asiento_revisado($1)", [ids.ingreso]);
  });
  it("la apertura del ejercicio siguiente le da la vuelta al cierre y va la primera", async () => {
    expect((await apertura())?.texto).toMatch(/Falta el asiento de apertura/);
    ids.apertura = await guardar("apertura", "2026-12-01", APERTURA.replace("D 572 24375", "D 572 24000").replace("H 129 375", "H 129 0"));
    expect((await apertura())?.texto).toMatch(/no reabre lo mismo .*129, 572/);
    await guardar("apertura", "2026-12-01", APERTURA, ids.apertura);
    expect(await apertura()).toMatchObject({ ok: true });
    // El mayor arranca de nuevo con los saldos de antes del cierre, sin sumar otra vez el inicial
    const saldos = await acto(U.g4, "select cuenta, saldo::float saldo from public._saldos_a(4::smallint, '2026-12-01') order by 1").catch(() => null);
    expect(saldos).toBeNull(); // _saldos_a es interna
    const { rows } = await db.query<{ cuenta: string; saldo: number }>("select cuenta, saldo::float saldo from public._saldos_a(4::smallint, '2026-12-01') order by 1");
    expect(rows).toEqual([{ cuenta: "100", saldo: -47000 }, { cuenta: "113", saldo: -8000 }, { cuenta: "129", saldo: -375 }, { cuenta: "215", saldo: 10000 }, { cuenta: "216", saldo: 6000 }, { cuenta: "217", saldo: 6000 }, { cuenta: "218", saldo: 9000 }, { cuenta: "572", saldo: 24375 }]);
  });
  it("la profesora puede reabrir el último cierre", async () => {
    await expect(acto(U.g4, "select public.reabrir_ejercicio(4::smallint)")).rejects.toThrow(/Solo la profesora/);
    await acto(U.prof, "select public.reabrir_ejercicio(4::smallint)");
    expect(await apertura()).toBeNull();
    await guardar("otro", "2026-11-05", "D 629 125, H 572 125", ids.gasto);
    await expect(acto(U.prof, "select public.reabrir_ejercicio(4::smallint)")).rejects.toThrow(/ningún ejercicio cerrado/);
  });
  it("la migración se puede repetir", async () => {
    await db.exec(readFileSync("supabase/migrations/20261211000100_cierre_ejercicio.sql", "utf8"));
    expect((await db.query("select 1 from public.saldos_iniciales")).rows).toHaveLength(43);
  });
});
