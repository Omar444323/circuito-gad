import type { PGlite } from "@electric-sql/pglite";

// En los tests, el penúltimo dígito del id de un alumno es su grupo: …0021 es del G2
const grupoDe = (id: string) => { const g = Number(id.at(-2)); return g >= 1 && g <= 6 ? g : 0; };
export const cuentaDe = (g: number) => "00000000-0000-0000-0000-00000000009" + g;

export async function crearCuentasDeGrupo(db: PGlite) {
  for (const g of [1, 2, 3, 4, 5, 6]) {
    await db.query("insert into auth.users values ($1)", [cuentaDe(g)]);
    await db.query("insert into public.perfiles (id, usuario, nombre, rol, empresa_id, cuenta_grupo) values ($1,$2,$3,'alumno',$4,true)", [cuentaDe(g), "grupo" + g, "Cuenta inicial grupo " + g, g]);
  }
}

export async function entrar(db: PGlite, id: string, cabeceras: Record<string, string> = {}) {
  await db.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
  await db.query("select set_config('request.headers', $1, true)", [JSON.stringify(cabeceras)]);
}
// El alumno entra con la cuenta de su grupo y se elige como firmante. La profesora entra con la suya
export const entrarEnEmpresa = (db: PGlite, id: string) => (grupoDe(id) ? entrar(db, cuentaDe(grupoDe(id)), { "x-firmante": id }) : entrar(db, id));
