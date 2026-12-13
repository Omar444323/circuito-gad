import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { crearCuentasDeGrupo, entrarEnEmpresa } from "./cuentas";

const U = {
  prof: "00000000-0000-0000-0000-000000000000",
  g1: "00000000-0000-0000-0000-000000000011",
  g2: "00000000-0000-0000-0000-000000000021",
  g3: "00000000-0000-0000-0000-000000000031",
};
const LISTA = ["numeracion", "partes", "descripcion", "unidades", "descuentos", "base", "iva", "total", "pago"];
let db: PGlite;

async function acto<T = Record<string, unknown>>(id: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("begin");
  try {
    await entrarEnEmpresa(db, id);
    await db.exec("set local role authenticated");
    const r = (await db.query(sql, params)).rows as T[];
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
const textos = async (g: number | null) =>
  (await db.query<{ texto: string }>(g === null ? "select texto from public.avisos where empresa_id is null order by id" : "select texto from public.avisos where empresa_id = $1 order by id", g === null ? [] : [g])).rows.map((r) => r.texto);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
  const dir = "supabase/migrations";
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(dir + "/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  for (const [k, id] of Object.entries(U)) {
    await db.query("insert into auth.users values ($1)", [id]);
    await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id) values ($1,$2,$3,$4,$5)", [id, k, "Alumno " + k, k === "prof" ? "profesora" : "alumno", k === "prof" ? null : Number(k[1])]);
  }
  await crearCuentasDeGrupo(db);
  await db.query("update public.ajustes_demo set permitido = true, fecha_simulada = '2026-11-09'");
}, 60000);

describe("centro de avisos", () => {
  let p = 0;
  it("cada paso del circuito avisa a la otra parte y nunca a quien lo hace", async () => {
    const { rows } = await db.query<{ id: string }>("select id from public.catalogo where empresa_id = 1 and nombre = 'Planchas de acero 1 mm' and activo");
    p = Number((await acto<{ id: string }>(U.g2, "select public.crear_pedido(1::smallint, $1::jsonb, 1, true) id", [JSON.stringify([{ catalogo_id: rows[0].id, unidades: 10 }])]))[0].id);
    expect((await textos(1)).at(-1)).toMatch(/^Te ha llegado el pedido .*2 días lectivos/);
    expect(await textos(2)).toEqual([]);
    await acto(U.g1, "select public.aceptar_pedido($1)", [p]);
    expect((await textos(2)).at(-1)).toMatch(/^Han aceptado tu pedido/);
    await db.exec("update public.pedidos set entrega_fecha = public.hoy() where etapa = 'pedido_aceptado'");
    await acto(U.g1, "select public.emitir_albaran($1)", [p]);
    expect((await textos(2)).at(-1)).toMatch(/albarán/);
    await acto(U.g2, "select public.confirmar_recepcion($1)", [p]);
    expect((await textos(1)).at(-1)).toMatch(/Emite la factura/);
    const ls = (await db.query<{ id: string; unidades: string; precio: string }>("select id, unidades, precio from public.pedido_lineas where pedido_id = $1", [p])).rows;
    await acto(U.g1, "select public.emitir_factura($1, $2::jsonb, 0, 0, 0, 0, 0, 21, 0, 15)", [p, JSON.stringify(ls.map((l) => ({ linea_id: Number(l.id), unidades: Number(l.unidades), precio: Number(l.precio) })))]);
    expect((await textos(2)).at(-1)).toMatch(/factura .*Revísala/);
    await acto(U.g2, "select public.aceptar_factura($1, $2)", [p, LISTA]);
    expect((await textos(1)).at(-1)).toMatch(/Han aceptado tu factura/);
    const enlaces = (await db.query<{ enlace: string }>("select distinct enlace from public.avisos where empresa_id in (1, 2)")).rows.map((r) => r.enlace);
    expect(enlaces).toEqual(["/operaciones/" + p]);
  });

  it("cada grupo solo ve sus avisos, y la profesora los suyos", async () => {
    await db.query("insert into public.circulares (tipo, titulo, cuerpo, fecha, fecha_limite, creada_por) values ('circular','Circular de diciembre','Texto','2026-11-09','2026-11-20',$1)", [U.prof]);
    const g3 = await acto<{ texto: string }>(U.g3, "select texto from public.avisos");
    expect(g3.map((a) => a.texto)).toEqual(["Circular nueva: Circular de diciembre. Entrega hasta el 20/11"]);
    const g1 = await acto<{ empresa_id: number }>(U.g1, "select empresa_id from public.avisos");
    expect(new Set(g1.map((a) => a.empresa_id))).toEqual(new Set([1]));
    await db.query("insert into public.solicitudes_precio (empresa_id, nombre, coste, margen, precio, fecha, solicito_id, solicito_nombre) values (3, 'Tornillos', 1, 10, 1.1, '2026-11-09', $1, 'Alumno g3')", [U.g3]);
    expect(await acto(U.prof, "select texto from public.avisos")).toEqual([{ texto: "Precio por autorizar: Tornillos" }]);
    expect(await textos(null)).toEqual(["Precio por autorizar: Tornillos"]);
  });

  it("la cuenta personal no ve los avisos de la empresa", async () => {
    await db.exec("begin");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [U.g2]);
    await db.exec("set local role authenticated");
    const r = await db.query("select * from public.avisos");
    await db.exec("rollback");
    expect(r.rows).toEqual([]);
  });

  it("se marcan como leídos uno a uno o todos, solo los propios, y nadie escribe directamente", async () => {
    const [uno] = await acto<{ id: string }>(U.g2, "select id from public.avisos order by id limit 1");
    await acto(U.g2, "select public.leer_avisos($1)", [uno.id]);
    const leidos = await acto<{ leido_por_nombre: string | null }>(U.g2, "select leido_por_nombre from public.avisos order by id");
    expect(leidos[0].leido_por_nombre).toBe("Alumno g2");
    expect(leidos.slice(1).every((a) => a.leido_por_nombre === null)).toBe(true);
    await acto(U.g3, "select public.leer_avisos(null)");
    expect((await acto<{ n: number }>(U.g2, "select count(*)::int n from public.avisos where leido_en is null"))[0].n).not.toBe(0);
    await acto(U.g2, "select public.leer_avisos(null)");
    expect((await acto<{ n: number }>(U.g2, "select count(*)::int n from public.avisos where leido_en is null"))[0].n).toBe(0);
    await expect(acto(U.g2, "insert into public.avisos (empresa_id, texto) values (2, 'falso')")).rejects.toThrow();
    await expect(acto(U.g2, "update public.avisos set leido_en = null")).rejects.toThrow();
    await expect(acto(U.g2, "select public._avisar(1::smallint, 'falso', '/')")).rejects.toThrow(/permission|permiso/);
  });
});
