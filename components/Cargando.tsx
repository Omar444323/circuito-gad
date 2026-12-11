// Lo que se ve al cambiar de pestaña mientras llega la página. Con esto Next precarga el armazón
// de cada pestaña del menú y el clic responde al instante, aunque los datos tarden un poco más
export function Cargando() {
  return (
    <div className="cargando" role="status" aria-live="polite">
      <span className="sr-only">Cargando…</span>
      <div className="cargando-barra" aria-hidden="true" />
      <div className="cargando-titulo" aria-hidden="true" />
      <div className="cargando-linea" aria-hidden="true" />
      <div className="cargando-linea corta" aria-hidden="true" />
      <div className="cargando-caja" aria-hidden="true" />
    </div>
  );
}
