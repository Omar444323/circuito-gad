export type LineaBalance = { cuenta: string; nombre: string; importe: number };
export type Balance = { deudor: LineaBalance[]; acreedor: LineaBalance[] };

const L = (cuenta: string, nombre: string, importe: number): LineaBalance => ({ cuenta, nombre, importe });
const MAQUINARIA = (n: number) => L("213", "Maquinaria", n);
const INSTALACIONES = (n: number) => L("215", "Otras instalaciones", n);
const MOBILIARIO = (n: number) => L("216", "Mobiliario", n);
const EQUIPOS = (n: number) => L("217", "Equipos para procesos de información", n);
const TRANSPORTE = (n: number) => L("218", "Elementos de transporte", n);
const MERCADERIAS = (n: number) => L("300", "Mercaderías", n);
const BANCOS = (n: number) => L("572", "Bancos c/c", n);
const fondos = (capital: number, reservas: number) => [L("100", "Capital social", capital), L("113", "Reservas voluntarias", reservas)];

// Punto 10 de las normas: saldos iniciales a 1 de noviembre de 2026, por número de grupo. Los facilita la profesora y no cambian
export const FECHA_BALANCE = "2026-11-01";
export const BALANCE_INICIAL: Record<number, Balance> = {
  1: { deudor: [MAQUINARIA(18000), MOBILIARIO(5000), EQUIPOS(4000), TRANSPORTE(10000), L("300", "Mercaderías y materiales", 12000), BANCOS(26000)], acreedor: fondos(65000, 10000) },
  2: { deudor: [MAQUINARIA(28000), MOBILIARIO(5000), EQUIPOS(4000), L("310", "Materias primas", 12000), L("350", "Productos terminados", 14000), BANCOS(27000)], acreedor: fondos(78000, 12000) },
  3: { deudor: [MOBILIARIO(7000), EQUIPOS(4000), TRANSPORTE(14000), MERCADERIAS(22000), BANCOS(28000)], acreedor: fondos(65000, 10000) },
  4: { deudor: [INSTALACIONES(10000), MOBILIARIO(6000), EQUIPOS(6000), TRANSPORTE(9000), BANCOS(24000)], acreedor: fondos(47000, 8000) },
  5: { deudor: [INSTALACIONES(10000), MOBILIARIO(6000), EQUIPOS(7000), BANCOS(32000)], acreedor: fondos(47000, 8000) },
  6: { deudor: [MOBILIARIO(8000), EQUIPOS(4000), TRANSPORTE(10000), MERCADERIAS(20000), BANCOS(28000)], acreedor: fondos(60000, 10000) },
};
export const total = (l: LineaBalance[]) => l.reduce((a, x) => a + x.importe, 0);