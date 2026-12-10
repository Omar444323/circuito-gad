// Dibujo sencillo para el catálogo, elegido por el nombre. Lo que no se reconoce sale como una caja
const DIBUJOS: [RegExp, string][] = [
  [/estanter/i, "M10 6v36M38 6v36M10 12h28M10 22h28M10 32h28M15 12V7h7v5M27 22v-6h6v6M15 32v-5h9v5"],
  [/carr(o|etilla)/i, "M6 8h6l5 24h20M15 22h24l3-11H13M20 41a3 3 0 1 0-.1 0M34 41a3 3 0 1 0-.1 0"],
  [/plancha|chapa|acero/i, "M6 18l20-8 16 7-20 8zM6 24l16 7 20-7M6 30l16 7 20-7"],
  [/tornill|tuerca/i, "M14 8h20v8H14zM19 16v22l5 5 5-5V16M19 22l10 4M19 28l10 4M19 34l10 4"],
  [/pintura|bote/i, "M10 16h28v24a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3zM10 16c0-14 28-14 28 0M10 25h28"],
  [/transporte|env[ií]o/i, "M4 12h24v22H4zM28 20h9l7 8v6H28M12 41a3 3 0 1 0-.1 0M36 41a3 3 0 1 0-.1 0"],
  [/electric|luz/i, "M27 4L10 27h12l-3 17 19-25H26z"],
  [/agua/i, "M24 5c9 12 13 18 13 25a13 13 0 0 1-26 0c0-7 4-13 13-25zM18 31a6 6 0 0 0 6 6"],
  [/alquiler|local|vivienda/i, "M6 22L24 7l18 15M11 19v22h26V19M20 41V28h8v13"],
  [/publicidad|campaña|marketing/i, "M8 19v10h7l18 10V9L15 19zM15 29l3 12h5l-3-10M38 18c4 3 4 9 0 12"],
  [/repara|mantenim/i, "M31 7a10 10 0 0 0-9 14L7 36l5 5 15-15a10 10 0 0 0 14-11l-6 6-6-2-2-6z"],
  [/asesor|fiscal|laboral|gesti/i, "M11 5h19l8 8v30H11zM30 5v8h8M17 21h15M17 28h15M17 35h9"],
];

export function IconoArticulo({ nombre }: { nombre: string }) {
  const d = DIBUJOS.find(([r]) => r.test(nombre))?.[1] ?? "M6 15l18-8 18 8v19l-18 8-18-8zM6 15l18 8 18-8M24 23v19";
  return <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
