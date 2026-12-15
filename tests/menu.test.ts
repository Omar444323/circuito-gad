import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { menuEmpresa, menuProfesora, pestanaDe } from "../lib/menu";
import { crearCuentasDeGrupo, entrar, entrarEnEmpresa } from "./cuentas";

const cero = { operaciones: 0, presupuestos: 0, deudas: 0, correos: 0, circulares: 0, asientos: 0, pagos: 0, solicitudes: 0 };
const PROF = menuProfesora({ bloqueos: 0, deudas: 0, entregas: 0, autorizaciones: 0 });
const MENUS = [PROF, ...[1, 2, 3, 4, 5, 6].map((g) => menuEmpresa(g, cero))];
const rutas = (m: typeof PROF) => m.flatMap((c) => c.entradas.map(([r]) => r));

describe("menú en carpetas", () => {
  it("cada pestaña sale una vez y su página existe", () => {
    for (const m of MENUS) {
      expect(new Set(rutas(m)).size).toBe(rutas(m).length);
      for (const r of rutas(m)) expect(["(app)", "(personal)"].some((g) => existsSync(`app/${g}${r === "/" ? "" : r}/page.tsx`)), r).toBe(true);
    }
  });
  it("no se ha perdido ninguna pestaña del menú anterior", () => {
    const comunes = ["/", "/operaciones", "/presupuestos", "/deudas", "/correo", "/circulares", "/contabilidad", "/archivo", "/nominas", "/iva", "/fianzas", "/rotacion", "/condiciones", "/ayuda"];
    for (const m of MENUS) expect(rutas(m)).toEqual(expect.arrayContaining(comunes));
    for (const g of [1, 2, 3, 4, 5, 6]) {
      expect(rutas(menuEmpresa(g, cero))).toEqual(expect.arrayContaining(["/operaciones/nuevo", "/mi-cuenta", "/mi-empresa", "/financiacion"]));
      expect(rutas(menuEmpresa(g, cero)).includes("/almacen")).toBe(![4, 5].includes(g));
      expect(rutas(menuEmpresa(g, cero)).includes("/ordenes")).toBe(g === 5);
      expect(rutas(menuEmpresa(g, cero)).includes("/ventas")).toBe(g !== 5);
    }
    expect(rutas(PROF)).toEqual(expect.arrayContaining(["/seguimiento", "/importar", "/autorizaciones", "/existencias", "/equipos", "/calendario", "/personal", "/personal/comprar", "/ventas"]));
  });
  it("marca la pestaña de la página, también en sus páginas interiores", () => {
    const m = menuEmpresa(1, cero);
    expect(["/", "/operaciones/12", "/operaciones/nuevo", "/contabilidad/mayor", "/contabilidad/nuevo", "/quien-soy"].map((p) => pestanaDe(m, p))).toEqual(["/", "/operaciones", "/operaciones/nuevo", "/contabilidad/mayor", "/contabilidad", undefined]);
  });
});

const U = { prof: "00000000-0000-0000-0000-000000000000", g1: "00000000-0000-0000-0000-000000000011", g2: "00000000-0000-0000-0000-000000000021", g2b: "00000000-0000-0000-0000-000000000022" };
let db: PGlite;
async function acto(id: string, sql: string, params: unknown[] = [], acceso = entrarEnEmpresa) {
  await db.exec("begin");
  try {
    await acceso(db, id);
    await db.exec("set local role authenticated");
    const r = (await db.query<{ perfil_id: string; rutas: string[] }>(sql, params)).rows;
    await db.exec("commit");
    return r;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}
const fijar = (u: string, r: (string | null)[]) => acto(u, "select public.fijar_pestanas($1::text[])", [r]);
const de = async (u: string) => (await acto(u, "select * from public.pestanas_fijadas where perfil_id = $1", [u]))[0]?.rutas;

describe("pestañas fijadas", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/auth-stub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    await crearCuentasDeGrupo(db);
    for (const k of ["prof", "g1", "g2", "g2b"] as const) {
      await db.query("insert into auth.users values ($1)", [U[k]]);
      await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id) values ($1,$2,$3,$4,$5)", [U[k], k, "Persona " + k, k === "prof" ? "profesora" : "alumno", k === "prof" ? null : Number(k[1])]);
    }
  }, 60000);
  it("son de cada persona, aunque compartan la cuenta del grupo, y respetan el orden", async () => {
    await fijar(U.g2, ["/correo", "/contabilidad/mayor"]);
    await fijar(U.g2b, ["/archivo"]);
    await fijar(U.prof, ["/equipos"]);
    await fijar(U.g2, ["/contabilidad/mayor", "/correo"]);
    expect([await de(U.g2), await de(U.g2b), await de(U.prof)]).toEqual([["/contabilidad/mayor", "/correo"], ["/archivo"], ["/equipos"]]);
    await fijar(U.g2b, []);
    expect(await de(U.g2b)).toEqual([]);
  });
  it("otro grupo no las ve y con el usuario personal no se cambian", async () => {
    expect(await acto(U.g1, "select * from public.pestanas_fijadas")).toHaveLength(0);
    await expect(acto(U.g2, "select public.fijar_pestanas('{/correo}')", [], entrar)).rejects.toThrow(/cuenta personal/);
  });
  it("solo admite rutas de la app y 30 como máximo", async () => {
    for (const r of ["https://otra.web", "//otra.web", "javascript:x", null]) await expect(fijar(U.g2, [r])).rejects.toThrow(/no se puede fijar/);
    await expect(fijar(U.g2, Array.from({ length: 31 }, () => "/correo"))).rejects.toThrow(/30 pestañas/);
  });
  it("la lista que guarda el menú admite todas sus rutas", async () => {
    for (const r of new Set(MENUS.flatMap(rutas))) await fijar(U.prof, [r]);
  });
});
