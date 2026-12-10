import Link from "next/link";
import { IconoArticulo } from "@/components/IconoArticulo";
import { escaparate } from "@/lib/escaparate";
import { sesionPersonal } from "@/lib/sesion";
import { fmt } from "@/lib/formato";

export default async function Comprar() {
  const yo = await sesionPersonal();
  const { productos, activo, saldo } = await escaparate(yo.id);
  const negocios = [...new Set(productos.map((p) => p.empresa_id))].map((g) => productos.filter((p) => p.empresa_id === g));
  return (
    <>
      <div className="head"><h1>¿Dónde quieres comprar?</h1><p>Elige un negocio para ver su catálogo. Tienes {fmt(saldo)}.</p></div>
      {!activo ? <div className="note info">Las compras personales todavía no están activadas por la profesora.</div> : negocios.length ? (
        <ul className="negocios">{negocios.map((ps) => (
          <li key={ps[0].empresa_id}><Link className="negocio" href={"/personal/comprar/" + ps[0].empresa_id}>
            <span className="negocio-fotos">{ps.slice(0, 4).map((p) => <IconoArticulo key={p.catalogo_id} nombre={p.articulo} />)}</span>
            <strong>{ps[0].negocio}</strong><span className="muted">{ps[0].actividad}</span>
            <span className="hint">{ps.length === 1 ? "1 artículo" : ps.length + " artículos"} · desde {fmt(Math.min(...ps.map((p) => Number(p.precio))))}</span>
          </Link></li>
        ))}</ul>
      ) : <p className="empty">Ningún negocio tiene artículos a la venta.</p>}
    </>
  );
}
