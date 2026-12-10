import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { temaDe } from "../lib/tema";

describe("modo claro u oscuro", () => {
  it("sin elegir, o con una cookie rara, sigue el modo del dispositivo", () => {
    expect(temaDe("claro")).toBe("claro");
    expect(temaDe("oscuro")).toBe("oscuro");
    for (const v of [undefined, "", "auto", "\"><script>"]) expect(temaDe(v)).toBeUndefined();
  });
  it("el oscuro elegido y el del dispositivo tienen los mismos colores, y no falta ninguno", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const bloque = (s: string) => css.slice(css.indexOf(s + "{") + s.length + 1).split("}")[0];
    const nombres = (s: string) => [...bloque(s).matchAll(/(--[\w-]+):/g)].map((m) => m[1]).filter((n) => !n.startsWith("--f-"));
    expect(bloque(":root[data-tema=oscuro]")).toBe(bloque(":root:not([data-tema=claro])"));
    expect(nombres(":root[data-tema=oscuro]")).toEqual(nombres(":root"));
  });
});
