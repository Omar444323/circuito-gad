import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { crearCuentasDeGrupo, cuentaDe, entrar, entrarEnEmpresa } from "./cuentas";

const U = {
  prof: "00000000-0000-0000-0000-000000000000",
  g1: "00000000-0000-0000-0000-000000000011",
  g2: "00000000-0000-0000-0000-000000000021",
  g2b: "00000000-0000-0000-0000-000000000022",
  g6: "00000000-0000-0000-0000-000000000061",
};
const MIGRACION = "20261210000100_cuentas_personales.sql";
const CARRO = "Carro de almacén";
const ESTANTERIA = "Estantería metálica 5 baldas";
type Fila = Record<string, string | number | null>;
let db: PGlite;

async function acto(id: string, sql: string, params: unknown[] = [], acceso = entrar): Promise<Fila[]> {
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
const empresa = (id: string, sql: string, params: unknown[] = []) => acto(id, sql, params, entrarEnEmpresa);
const uno = async (sql: string, params: unknown[] = []) => Object.values((await db.query<Fila>(sql, params)).rows[0] ?? {})[0];
const saldo = async (g: number) => Number(await uno("select saldo from public.movimientos_banco where empresa_id = $1 order by id desc limit 1", [g]));
const personal = async (u: string) => Number(await uno("select saldo from public.movimientos_personales where perfil_id = $1 order by id desc limit 1", [u]));
const dia = (f: string) => db.query("update public.ajustes_demo set permitido = true, fecha_simulada = $1", [f]);
const modulo = (k: string, v: boolean) => db.query("update public.modulos set activo = $2 where clave = $1", [k, v]);
const cat = async (g: number, n: string) => String(await uno("select id from public.catalogo where empresa_id = $1 and nombre = $2 and activo", [g, n]));
const uds = async (g: number, n: string) => Number(await uno("select unidades from public.articulos where empresa_id = $1 and nombre = $2", [g, n]));
async function comprar(u: string, g: number, lineas: [string, number][]) {
  const ls = [];
  for (const [n, unidades] of lineas) ls.push({ catalogo_id: await cat(g, n), unidades });
  return Number((await acto(u, "select public.comprar_personal($1::smallint, $2::jsonb) id", [g, JSON.stringify(ls)]))[0].id);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
  const dir = "supabase/migrations";
  const alta = async (k: "prof" | "g1" | "g2" | "g2b" | "g6") => {
    await db.query("insert into auth.users values ($1)", [U[k]]);
    await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id) values ($1,$2,$3,$4,$5)", [U[k], k, "Persona " + k, k === "prof" ? "profesora" : "alumno", k === "prof" ? null : Number(k[1])]);
  };
  // Como en producción: unas cuentas ya existían antes de la migración y otras llegan después
  const orden = readdirSync(dir).sort();
  for (const f of orden.filter((x) => x < MIGRACION)) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await crearCuentasDeGrupo(db);
  await alta("prof");
  await alta("g1");
  await alta("g2");
  for (const f of orden.filter((x) => x >= MIGRACION)) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await alta("g2b");
  await alta("g6");
  await dia("2026-12-10");
}, 60000);

describe("saldo inicial", () => {
  it("1.500 € cada alumno y 1.000.000 € la profesora, existieran ya o no", async () => {
    for (const u of [U.g1, U.g2, U.g2b, U.g6]) expect(await personal(u)).toBe(1500);
    expect(await personal(U.prof)).toBe(1000000);
    expect(Number(await uno("select count(*) from public.movimientos_personales"))).toBe(5);
  });
  it("las cuentas del grupo no tienen dinero personal", async () => {
    expect(Number(await uno("select count(*) from public.movimientos_personales m join public.perfiles p on p.id = m.perfil_id where p.cuenta_grupo"))).toBe(0);
  });
});

describe("dos accesos separados", () => {
  it("con el usuario personal no se ve nada de la empresa", async () => {
    for (const t of ["movimientos_banco", "articulos", "catalogo", "pedidos", "correos", "circulares", "recetas"]) expect(await acto(U.g2, "select * from public." + t), t).toHaveLength(0);
    expect((await acto(U.g2, "select id from public.perfiles")).map((p) => p.id)).toEqual([U.g2]);
  });
  it("ni se actúa por ella, ni se editan sus datos", async () => {
    const id = await cat(1, "Planchas de acero 1 mm");
    const lineas = JSON.stringify([{ catalogo_id: id, unidades: 1 }]);
    await expect(acto(U.g2, "select public.crear_pedido(1::smallint, $1::jsonb, 1, true)", [lineas])).rejects.toThrow(/cuenta personal/);
    await expect(acto(U.g2, "select public.actualizar_empresa(2::smallint, 'X', 'Y')")).rejects.toThrow(/otro equipo/);
    await expect(acto(U.g2, "select public.dar_baja_integrante($1)", [U.g2b])).rejects.toThrow(/otro equipo/);
    await expect(acto(U.g2, "select * from public.almacen(2::smallint)")).rejects.toThrow(/otra empresa/);
    await expect(acto(U.g2, "select * from public.archivo_documentos(2::smallint)")).rejects.toThrow(/otra empresa/);
    await expect(acto(U.g2, "select public.emitir_nomina($1, '2026-12-01', 2000)", [U.g2])).rejects.toThrow(/cuenta personal/);
  });
  it("con la cuenta del grupo no se ve ni se gasta dinero personal", async () => {
    await modulo("consumidores", true);
    expect(await empresa(U.g2, "select * from public.movimientos_personales")).toHaveLength(0);
    const lineas = JSON.stringify([{ catalogo_id: await cat(6, CARRO), unidades: 1 }]);
    await expect(empresa(U.g2, "select public.comprar_personal(6::smallint, $1::jsonb)", [lineas])).rejects.toThrow(/Entra con tu usuario/);
    await expect(empresa(U.g2, "select public.pagar_gasto_personal('vivienda', 10, 'Alquiler')")).rejects.toThrow(/Entra con tu usuario/);
    await expect(empresa(U.g2, "select public.solicitar_prestamo_personal(100, 12, 'x')")).rejects.toThrow(/Entra con tu usuario/);
    await expect(empresa(U.g2, "select * from public.escaparate()")).rejects.toThrow(/Entra con tu usuario/);
  });
  it("una cuenta dada de baja no lee nada ni pasa los controles", async () => {
    await db.query("update public.perfiles set activo = false where id in ($1, $2)", [U.g6, cuentaDe(6)]);
    for (const u of [U.g6, cuentaDe(6)]) {
      expect(await acto(u, "select * from public.empresas")).toHaveLength(0);
      await expect(acto(u, "select public.actualizar_empresa(6::smallint, 'X', 'Y')")).rejects.toThrow(/otro equipo/);
    }
    await expect(acto(U.g6, "select * from public.escaparate()")).rejects.toThrow(/Sesión no válida/);
    await db.query("update public.perfiles set activo = true where id in ($1, $2)", [U.g6, cuentaDe(6)]);
  });
  it("la cuenta del grupo no cuenta como integrante al dar de baja", async () => {
    await expect(empresa(U.g1, "select public.dar_baja_integrante($1)", [U.g1])).rejects.toThrow(/al menos un integrante/);
  });
});

describe("escaparate", () => {
  it("el alumno ve el G6 y el G4; la profesora, todos los negocios", async () => {
    const negocios = async (u: string) => [...new Set((await acto(u, "select * from public.escaparate()")).map((x) => Number(x.empresa_id)))].sort();
    expect(await negocios(U.g2)).toEqual([4, 6]);
    expect(await negocios(U.prof)).toEqual([1, 2, 3, 4, 6]);
  });
  it("enseña el precio con IVA y las existencias, sin costes", async () => {
    const r = await acto(U.g2, "select * from public.escaparate()");
    const c = r.find((x) => x.empresa_id === 6 && x.articulo === CARRO)!;
    expect([Number(c.precio), Number(c.disponibles)]).toEqual([277.09, 50]);
    expect(r.filter((x) => x.empresa_id === 4).every((x) => x.disponibles === null)).toBe(true);
    expect(Object.keys(c)).not.toContain("coste");
  });
});

describe("comprar con factura simplificada", () => {
  it("una cesta con varios artículos es una sola factura, y mueve dinero y existencias", async () => {
    const [g6, carros, estanterias] = [await saldo(6), await uds(6, CARRO), await uds(6, ESTANTERIA)];
    const id = await comprar(U.g2, 6, [[CARRO, 2], [ESTANTERIA, 1]]);
    const total = 2 * 277.09 + 180.29;
    const [f] = await acto(U.g2, "select * from public.gastos_personales where id = $1", [id]);
    expect([f.num, f.comprador_nombre, Number(f.total)]).toEqual(["T6-0001", "Persona g2", Math.round(total * 100) / 100]);
    expect(Number(f.base) + Number(f.cuota)).toBeCloseTo(total, 2);
    const ls = await acto(U.g2, "select * from public.gastos_personales_lineas where gasto_id = $1", [id]);
    expect(ls).toHaveLength(2);
    for (const k of ["base", "cuota", "total"]) expect(ls.reduce((a, l) => a + Number(l[k]), 0)).toBeCloseTo(Number(f[k]), 2);
    expect(await personal(U.g2)).toBeCloseTo(1500 - total, 2);
    expect(await saldo(6)).toBeCloseTo(g6 + total, 2);
    expect([await uds(6, CARRO), await uds(6, ESTANTERIA)]).toEqual([carros - 2, estanterias - 1]);
  });
  it("la tienda la ve en sus tickets y una sola vez en su archivo", async () => {
    expect(await empresa(U.g6, "select num from public.tickets where gasto_id is not null")).toHaveLength(2);
    const a = await empresa(U.g6, "select * from public.archivo_documentos(6::smallint, 'ticket')");
    expect(a.map((x) => [x.num, Number(x.importe), x.elaboro])).toEqual([["T6-0001", 734.47, "Persona g2"]]);
  });
  it("nadie más la ve, salvo el negocio y la profesora", async () => {
    for (const t of ["gastos_personales", "gastos_personales_lineas"]) {
      expect(await acto(U.g2b, "select * from public." + t)).toHaveLength(0);
      expect(await empresa(U.g1, "select * from public." + t)).toHaveLength(0);
      expect((await acto(U.prof, "select * from public." + t)).length).toBeGreaterThan(0);
      expect((await empresa(U.g6, "select * from public." + t)).length).toBeGreaterThan(0);
    }
  });
  it("sin saldo, sin existencias o con una cesta mala no cambia nada", async () => {
    const [p, g6, n] = [await personal(U.g2b), await saldo(6), await uds(6, CARRO)];
    await expect(comprar(U.g2b, 6, [[CARRO, 6]])).rejects.toThrow(/saldo suficiente/);
    await expect(comprar(U.prof, 6, [[CARRO, 999]])).rejects.toThrow(/Solo quedan/);
    await expect(comprar(U.g2b, 6, [[CARRO, -1]])).rejects.toThrow(/entero mayor que 0/);
    await expect(comprar(U.g2b, 6, [[CARRO, 0.5]])).rejects.toThrow(/entero mayor que 0/);
    await expect(comprar(U.g2b, 6, [])).rejects.toThrow(/cesta está vacía/);
    const ajeno = JSON.stringify([{ catalogo_id: await cat(1, "Planchas de acero 1 mm"), unidades: 1 }]);
    await expect(acto(U.g2b, "select public.comprar_personal(6::smallint, $1::jsonb)", [ajeno])).rejects.toThrow(/ya no está en el catálogo/);
    expect([await personal(U.g2b), await saldo(6), await uds(6, CARRO)]).toEqual([p, g6, n]);
  });
  it("el alumno no compra al G1, G2, G3, al banco ni al Estado", async () => {
    for (const g of [1, 2, 3, 5, 7, 8]) await expect(acto(U.g2b, "select public.comprar_personal($1::smallint, '[{\"unidades\":1}]'::jsonb)", [g])).rejects.toThrow(/no vende a particulares/);
  });
  it("la profesora compra a todos los negocios, con su salida de almacén", async () => {
    for (const [g, n] of [[1, "Planchas de acero 1 mm"], [2, CARRO], [3, ESTANTERIA], [4, "Campaña de publicidad"], [6, CARRO]] as [number, string][]) {
      const [s, p, u] = [await saldo(g), await personal(U.prof), g === 4 ? 0 : await uds(g, n)];
      const id = await comprar(U.prof, g, [[n, 3]]);
      const total = Number(await uno("select total from public.gastos_personales where id = $1", [id]));
      expect(total).toBeGreaterThan(0);
      expect(await saldo(g)).toBeCloseTo(s + total, 2);
      expect(await personal(U.prof)).toBeCloseTo(p - total, 2);
      if (g !== 4) expect(await uds(g, n)).toBe(u - 3);
    }
    await expect(acto(U.prof, "select public.comprar_personal(5::smallint, '[{\"unidades\":1}]'::jsonb)")).rejects.toThrow(/no vende/);
    await expect(acto(U.prof, "select public.solicitar_prestamo_personal(100, 12, 'x')")).rejects.toThrow(/autoriza/);
  });
  it("las ventas a particulares entran en el IVA de cada negocio sin contarse dos veces", async () => {
    for (const g of [1, 2, 3, 4, 6]) {
      const [r] = await acto(U.prof, "select * from public.iva_calculado($1::smallint, '2026-12')", [g]);
      expect(Number(r.repercutido), "G" + g).toBeCloseTo(Number(await uno("select sum(cuota) from public.gastos_personales where proveedor_id = $1", [g])), 2);
    }
  });
  it("los recibos de casa también llevan factura: vivienda sin IVA y suministros al 21 %", async () => {
    const [v] = await acto(U.g2b, "select public.pagar_gasto_personal('vivienda', 400, 'Alquiler de diciembre') id");
    const [l] = await acto(U.g2b, "select public.pagar_gasto_personal('suministros', 60.5, 'Luz de diciembre') id");
    const linea = async (id: unknown) => (await acto(U.g2b, "select base, cuota, total from public.gastos_personales_lineas where gasto_id = $1", [id])).map((x) => [Number(x.base), Number(x.cuota), Number(x.total)])[0];
    expect(await linea(v.id)).toEqual([400, 0, 400]);
    expect(await linea(l.id)).toEqual([50, 10.5, 60.5]);
  });
  it("al cambiar de año la numeración se reinicia y se puede seguir comprando", async () => {
    await dia("2027-01-11");
    const id = await comprar(U.g2b, 6, [[ESTANTERIA, 1]]);
    expect(await uno("select num from public.gastos_personales where id = $1", [id])).toBe("T6-0001");
    await dia("2026-12-10");
  });
  it("con el módulo sin activar no se compra", async () => {
    await modulo("consumidores", false);
    await expect(comprar(U.g2b, 6, [[ESTANTERIA, 1]])).rejects.toThrow(/activado/);
    await modulo("consumidores", true);
  });
});
