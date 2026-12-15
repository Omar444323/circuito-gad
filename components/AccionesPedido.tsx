import Link from "next/link";
import { Form } from "./Form";
import { FacturaForm, type LineaFactura } from "./FacturaForm";
import { RevisionFactura } from "./RevisionFactura";
import { TIPOS_RECTIFICATIVA, type Empresa, type Factura, type Linea, type Rectificativa } from "./Documentos";
import * as A from "@/app/acciones-circuito";
import { actorDe, deudaVencida, enCamino, ETAPAS, gestor, MOTIVOS_PEDIDO, posicion, textoPlazo, vencido, type Deuda, type Pedido } from "@/lib/circuito";
import { fecha, fmt } from "@/lib/formato";

export type Registro = { lado: string; paso: string; hecho_nombre: string; asiento_id: number | null };
export type AsientoDiario = { id: number; num: number; fecha: string; tipo: string; concepto: string; total: number };
export type Bloqueo = { etapa: string; etapa_desde: string; comunicado_fecha: string | null; registrado: boolean };
type Props = {
  p: Pedido; miEmpresa: number | null; hoy: string; factura?: Factura; registros: Registro[]; empresas: Empresa[]; comision: number; disponible: number | null; bloqueos: Bloqueo[]; lineas: Linea[];
  rectificativas: Rectificativa[]; faltan: { descripcion: string; tienes: number; piden: number }[]; hayAlmacen: boolean; porVincular: { linea_id: number; descripcion: string }[]; misArticulos: { id: string; nombre: string }[]; deudas: Deuda[]; ivaCatalogo: number; variosIva: boolean; asientosDiario: AsientoDiario[];
};
const Oculto = ({ p }: { p: Pedido }) => <input type="hidden" name="pedido" value={p.id} />;

function Registros({ p, lado, registros, asientos }: { p: Pedido; lado: string; registros: Registro[]; asientos: AsientoDiario[] }) {
  const hecho = (paso: string) => registros.find((r) => r.lado === lado && r.paso === paso);
  const borrador = hecho("borrador");
  const diario = hecho("diario");
  return (
    <ol className="steps">
      {borrador
        ? <li className="done"><span>Borrador manual · <span className="muted">{borrador.hecho_nombre}</span></span></li>
        : <li className="now"><span>Borrador manual<Form action={A.marcarRegistro} boton="Marcar hecho" clase="btn sm"><Oculto p={p} /><input type="hidden" name="paso" value="borrador" /></Form></span></li>}
      {diario
        ? <li className="done"><span>Asiento en el libro diario · <span className="muted">{diario.hecho_nombre}</span>{diario.asiento_id && <> · <Link href={"/contabilidad/" + diario.asiento_id}>ver asiento</Link></>}</span></li>
        : <li className={borrador ? "now" : ""}><span>Asiento en el libro diario
          {borrador && (asientos.length
            ? <Form action={A.marcarRegistro} boton="Vincular el asiento" clase="btn sm"><Oculto p={p} /><input type="hidden" name="paso" value="diario" />
                <label>Asiento que recoge esta {lado === "comprador" ? "compra" : "venta"}<select className="in" name="asiento" required defaultValue="">
                  <option value="" disabled>Elige el asiento</option>
                  {asientos.map((a) => <option key={a.id} value={a.id}>N.º {a.num} · {fecha(a.fecha)} · {a.concepto} · {fmt(a.total)}</option>)}
                </select></label></Form>
            : <p className="hint">Escribe primero el asiento en <Link href="/contabilidad/nuevo">Contabilidad</Link>, sin errores y de tipo {lado === "comprador" ? "compra, gasto o inmovilizado" : "venta"}. Después vuelve aquí para vincularlo.</p>)}
        </span></li>}
    </ol>
  );
}

function Bloqueos({ p, miEmpresa, hoy, bloqueos, empresas }: Pick<Props, "p" | "miEmpresa" | "hoy" | "bloqueos" | "empresas">) {
  if (!vencido(p, hoy) || !p.plazo_limite) return null;
  // En la compra al Estado el G1 hace los dos papeles: no tiene a quién reclamar
  if (p.vendedor_id > 6) return <div className="note bad">Plazo vencido el {fecha(p.plazo_limite)}.</div>;
  const b = bloqueos.find((x) => x.etapa === p.etapa && x.etapa_desde === p.etapa_desde);
  const resp = empresas.find((e) => e.id === p.vendedor_id)?.corto;
  const lim = fecha(p.plazo_limite);
  if (miEmpresa === null) return b?.registrado ? <div className="note info">Incumplimiento registrado.</div> : (
    <div className="stack"><div className="note bad">{resp} no ha llegado a {textoPlazo(p)} (límite {lim}). {b?.comunicado_fecha ? "Bloqueo comunicado el " + fecha(b.comunicado_fecha) + "." : "Sin comunicar."}</div>
      <Form action={A.registrarIncumplimiento} boton="Registrar incumplimiento" clase="btn danger"><Oculto p={p} /></Form></div>
  );
  if (miEmpresa === p.comprador_id) return b?.comunicado_fecha ? <div className="note info">Bloqueo comunicado a la profesora el {fecha(b.comunicado_fecha)}.{b.registrado ? " Incumplimiento registrado." : ""}</div> : (
    <div className="stack"><div className="note bad">{resp} no ha llegado a {textoPlazo(p)} (límite {lim}).</div>
      <p className="hint">Primero reclámalo por escrito con <Link href={"/correo/nuevo?para=" + gestor(p) + "&pedido=" + p.id}>un correo de esta operación</Link>. Si no responden, comunícalo a la profesora.</p>
      <Form action={A.comunicarBloqueo} boton="Comunicar bloqueo a la profesora" clase="btn danger"><Oculto p={p} /></Form></div>
  );
  return <div className="note bad">Plazo vencido el {lim}. {b?.comunicado_fecha ? "El otro equipo ya lo ha comunicado a la profesora." : ""}</div>;
}

function Paso({ p, miEmpresa, hoy, factura, registros, empresas, comision, disponible, lineas, rectificativas, faltan, hayAlmacen, porVincular, misArticulos, ivaCatalogo, variosIva, asientosDiario }: Props) {
  const avisoFaltan = faltan.length > 0 ? "No tienes existencias suficientes de: " + faltan.map((l) => l.descripcion + " (tienes " + l.tienes + ", piden " + l.piden + ")").join("; ") + "." : "";
  const actor = actorDe(p, hoy);
  const nombre = (g: number | null) => empresas.find((e) => e.id === g)?.corto;
  if (enCamino(p, hoy)) {
    return <div className="note info">Mercancía en camino. Entrega pactada el <strong>{fecha(p.entrega_fecha as string)}</strong>. {miEmpresa === gestor(p) ? "El albarán se podrá emitir ese día." : miEmpresa === p.comprador_id ? "Ese día recibirás el albarán para confirmarlo." : ""}</div>;
  }
  if (miEmpresa === null) return <><p>{actor ? <>Le toca actuar a <strong>{nombre(actor)}</strong>: {ETAPAS[p.etapa].paso.toLowerCase()}.</> : "Operación cerrada."}</p><p className="hint">Revisas todo y puedes dejar observaciones, pero no actúas por los grupos.</p></>;
  if (actor !== miEmpresa) {
    if (p.etapa === "pagado") return <div className="note good">Operación cerrada: factura cobrada y pagada con justificante.</div>;
    if (p.etapa === "pedido_rechazado") return <div className="note bad">Pedido rechazado: {p.motivo_rechazo}</div>;
    return actor ? <p>Esperando a <strong>{nombre(actor)}</strong>: {ETAPAS[p.etapa].paso.toLowerCase()}.</p> : <p>Operación cerrada.</p>;
  }
  switch (p.etapa) {
    case "pedido_enviado":
      return (
        <div className="stack">
          {hayAlmacen && p.vendedor_id <= 6 && (avisoFaltan ? <div className="note bad">{avisoFaltan} Puedes rechazar por falta de existencias, o fabricar o comprar antes de la entrega.</div> : <div className="note good">Tienes existencias suficientes para servir este pedido.</div>)}
          <Form action={A.aceptarPedido} boton="Aceptar pedido"><Oculto p={p} /></Form>
          <Form action={A.rechazarPedido} boton="Rechazar pedido" clase="btn danger"><Oculto p={p} /><label>Motivo si lo rechazas<select className="in" name="motivo">{MOTIVOS_PEDIDO.map((m) => <option key={m}>{m}</option>)}</select></label></Form>
          <p className="hint">Solo se admiten los motivos de rechazo de las normas (punto 8).</p>
        </div>
      );
    case "pedido_aceptado":
      return (
        <div className="stack">
          {p.entrega_fecha && hoy > p.entrega_fecha ? <div className="note warn">Entrega retrasada: estaba pactada el {fecha(p.entrega_fecha)}.</div> : <div className="note good">Hoy es el día de entrega pactado.</div>}
          {avisoFaltan && <div className="note bad">{avisoFaltan} Fabrica o compra antes de emitir el albarán.</div>}
          <Form action={A.emitirAlbaran} boton="Entregar y emitir albarán"><Oculto p={p} /></Form>
          <p className="hint">Se generará el albarán con las unidades del pedido{hayAlmacen ? " y la salida de almacén a PMP" : ""}.</p>
        </div>
      );
    case "albaran_emitido":
      return <div className="stack"><p className="hint">Comprueba que lo recibido coincide con el albarán.</p><Form action={A.confirmarRecepcion} boton="Confirmar recepción"><Oculto p={p} />{porVincular.map((l) => <label key={l.linea_id}>{l.descripcion}: artículo en tu almacén<select className="in" name={"vinculo_" + l.linea_id} defaultValue=""><option value="">Crear un artículo nuevo</option>{misArticulos.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></label>)}</Form><details className="ver"><summary>Rechazar el albarán</summary><Form action={A.rechazarAlbaran} boton="Rechazar" clase="btn danger"><Oculto p={p} /><label>Motivo<select className="in" name="motivo">{MOTIVOS_PEDIDO.map((x) => <option key={x}>{x}</option>)}</select></label><p className="hint">Las unidades vuelven al proveedor, que tiene un día lectivo para reemitirlo.</p></Form></details></div>;
    case "recibido":
    case "factura_rechazada": {
      const previa = p.etapa === "factura_rechazada" ? factura : undefined;
      const ls: LineaFactura[] = lineas.map((l) => {
        const anterior = previa?.factura_lineas.find((x) => x.pedido_linea_id === l.id);
        return { id: l.id, descripcion: l.descripcion, unidades: Number(anterior?.unidades ?? l.unidades), precio: Number(anterior?.precio ?? l.precio) };
      });
      const opciones = previa ? { dto: Number(previa.dto), rappel: Number(previa.rappel), pronto_pago: Number(previa.pronto_pago), portes: Number(previa.portes), envases: Number(previa.envases), iva: Number(previa.iva), retencion: Number(previa.retencion), vencimiento_dias: previa.vencimiento_dias } : null;
      const pactado = !previa && Number(p.dto_pactado) + Number(p.rappel_pactado) + Number(p.pronto_pago_pactado) > 0;
      const iniciales = pactado ? { dto: Number(p.dto_pactado), rappel: Number(p.rappel_pactado), pronto_pago: Number(p.pronto_pago_pactado) } : undefined;
      return <div className="stack">{previa && <div className="note bad">Rechazada por el cliente: {previa.motivo_rechazo}</div>}{variosIva && <div className="note warn">Las líneas tienen tipos de IVA distintos en el catálogo. Una factura lleva un solo tipo: revisa cuál corresponde.</div>}{pactado && <div className="note info">Los descuentos vienen rellenos con lo negociado en el presupuesto.</div>}<FacturaForm pedido={p.id} lineas={ls} previa={opciones} iniciales={{ iva: ivaCatalogo, ...iniciales }} g4={p.vendedor_id === 4} /></div>;
    }
    case "factura_emitida":
      return (
        <div className="stack">
          <RevisionFactura pedido={p.id} />
          <Form action={A.rechazarFactura} boton="Rechazar factura" clase="btn danger"><Oculto p={p} /><label>Motivo del rechazo<input className="in" name="motivo" placeholder="Indica qué dato es incorrecto" required /></label></Form>
        </div>
      );
    case "factura_aceptada": {
      if (registros.filter((r) => r.lado === "comprador").length < 2) {
        return <div className="stack"><p>Antes de ordenar el pago, deja constancia de los pasos 5 y 6 del circuito.</p><Registros p={p} lado="comprador" registros={registros} asientos={asientosDiario} /><p className="hint">Haz el borrador a mano y después escribe el asiento en el diario, en Contabilidad.</p></div>;
      }
      if (!factura) return null;
      const aceptadas = rectificativas.filter((r) => r.estado === "aceptada").reduce((a, r) => a + Number(r.total), 0);
      const imp = Math.round((Number(factura.total) + aceptadas) * 100) / 100;
      const disp = disponible ?? 0;
      const insuficiente = imp + comision > disp;
      const benef = empresas.find((e) => e.id === p.vendedor_id);
      return (
        <div className="stack">
          <dl className="dl"><dt>Total factura</dt><dd>{fmt(factura.total)}</dd>{aceptadas !== 0 && <><dt>Rectificativas aceptadas</dt><dd>{fmt(aceptadas)}</dd></>}<dt><strong>A transferir</strong></dt><dd><strong>{fmt(imp)}</strong></dd><dt>Comisión del banco</dt><dd>{fmt(comision)}</dd><dt>Disponible en banco</dt><dd>{fmt(disp)}</dd>
            <dt>Vencimiento</dt><dd>{factura.vencimiento_dias ? fecha(factura.vencimiento_fecha) : "inmediato"}</dd></dl>
          {insuficiente && <div className="note bad">Saldo insuficiente. El descubierto está prohibido salvo que la profesora lo autorice.</div>}
          <div className="note good">Verificación del beneficiario: <span className="mono">{benef?.iban}</span> pertenece a {benef?.nombre}. El nombre coincide.</div>
          <Form action={A.ordenarPago} boton="Pagar"><Oculto p={p} /><p className="hint">El dinero pasa al momento de tu cuenta a la del beneficiario. El banco lo verá para marcarlo como revisado.</p></Form>
        </div>
      );
    }
  }
  return null;
}

function FormRectificativa({ p, factura }: { p: Pedido; factura: Factura }) {
  const pagada = p.etapa === "pagado";
  const tipos = Object.entries(TIPOS_RECTIFICATIVA).filter(([k]) => k !== "devolucion" || (!p.servicio && !pagada));
  return (
    <details className="ver"><summary>{pagada ? "Conceder un descuento fuera de factura" : "Emitir factura rectificativa"}</summary>
      <Form action={A.emitirRectificativa} boton="Emitir rectificativa" clase="btn ghost"><Oculto p={p} />
        <label>Tipo<select className="in" name="tipo">{tipos.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {!p.servicio && !pagada && <div className="tw"><table className="t"><thead><tr><th>Unidades devueltas</th><th className="num">Uds</th></tr></thead><tbody>
          {factura.factura_lineas.map((l) => <tr key={l.id}><td>{l.descripcion} <span className="muted">({Number(l.unidades)} uds)</span></td><td><input className="in num" type="number" min="0" step="1" name={"ru_" + l.pedido_linea_id} defaultValue="0" aria-label="Unidades devueltas" /></td></tr>)}
        </tbody></table></div>}
        <label>Base del descuento (comercial, rappel o pronto pago) €<input className="in" type="number" min="0" step="0.01" name="base" defaultValue="0" /></label>
        <p className="hint">{pagada ? "La factura ya está pagada: cuando el cliente la acepte, le deberás ese importe y lo verás en Deudas." : p.etapa === "a_deber" ? "Cuando el cliente la acepte, reducirá lo que te debe." : "La devolución mueve existencias en los dos almacenes cuando el cliente la acepta."} IVA de la factura original. Para el rappel por volumen mensual, usa <Link href="/deudas">Deudas</Link>.</p>
      </Form>
    </details>
  );
}

// Dejar a deber: lo propone cualquiera de las dos partes y lo acepta la otra
function DejarADeber({ p, miEmpresa, deudas }: Pick<Props, "p" | "miEmpresa" | "deudas">) {
  const abierta = deudas.find((d) => d.origen === "compra" && d.estado === "propuesta");
  if (p.etapa !== "factura_aceptada" || p.vendedor_id > 6 || !miEmpresa) return null;
  if (abierta) return <div className="note info">Propuesta de dejarla a deber a {abierta.vencimiento_dias} días, de {abierta.propuso_nombre}. {abierta.propuso_empresa === miEmpresa ? "Esperando respuesta de la otra parte." : <Link href="/deudas">Responder en Deudas</Link>}</div>;
  return (
    <details className="ver"><summary>{miEmpresa === p.comprador_id ? "Dejarlo a deber" : "Ofrecer que quede a deber"}</summary>
      <Form action={A.proponerDeuda} boton="Enviar la propuesta" clase="btn ghost"><Oculto p={p} />
        <label>Vencimiento en días lectivos (5 a 30)<input className="in" type="number" min="5" max="30" name="dias" defaultValue="15" required /></label>
        <label>Condiciones acordadas (opcional)<textarea className="in" name="condiciones" maxLength={1000} placeholder="Por ejemplo, pago en dos plazos" /></label>
        <p className="hint">La otra parte tiene que aceptarla. Mientras se deba se puede pagar por partes y aplicar descuentos fuera de factura.</p>
      </Form>
    </details>
  );
}

function ADeber({ p, miEmpresa, hoy, deudas, registros, asientosDiario }: Props) {
  const d = deudas.find((x) => x.origen === "compra" && x.estado === "vigente");
  if (!d) return null;
  const faltan = miEmpresa === p.comprador_id && registros.filter((r) => r.lado === "comprador").length < 2;
  return (
    <div className="stack">
      <div className={"note " + (deudaVencida(d, hoy) ? "bad" : "warn")}>Factura a deber. Quedan {fmt(d.pendiente)} de {fmt(d.importe)}. {deudaVencida(d, hoy) ? "Venció" : "Vence"} el {fecha(d.vencimiento as string)}.</div>
      {faltan && <div className="stack"><p>Antes de pagar, deja constancia de los pasos 5 y 6 del circuito.</p><Registros p={p} lado="comprador" registros={registros} asientos={asientosDiario} /></div>}
      {miEmpresa && <Link className="btn ghost" href="/deudas" style={{ alignSelf: "flex-start", textDecoration: "none" }}>Ir a Deudas</Link>}
    </div>
  );
}

export function AccionesPedido(props: Props) {
  const { p, miEmpresa, registros, rectificativas, factura, empresas } = props;
  const pendiente = rectificativas.find((r) => r.estado === "emitida");
  if (pendiente && miEmpresa === p.comprador_id) {
    return (
      <div className="stack">
        <div className="note warn">{empresas.find((e) => e.id === gestor(p))?.corto} ha emitido la rectificativa {pendiente.num} ({TIPOS_RECTIFICATIVA[pendiente.tipo].toLowerCase()}) por {fmt(pendiente.total)}. Revísala antes de pagar.</div>
        <Form action={A.aceptarRectificativa} boton="Aceptar rectificativa"><Oculto p={p} /></Form>
        <Form action={A.rechazarRectificativa} boton="Rechazar" clase="btn danger"><Oculto p={p} /><label>Motivo si la rechazas<input className="in" name="motivo" placeholder="Qué dato es incorrecto" required /></label></Form>
      </div>
    );
  }
  const venta = miEmpresa === p.vendedor_id && posicion(p.etapa) >= posicion("factura_aceptada") && registros.filter((r) => r.lado === "vendedor").length < 2;
  return (
    <div className="stack">
      <Bloqueos {...props} />
      {venta && <div className="stack"><p><strong>Tu registro de la venta</strong> <span className="hint">(no bloquea el circuito)</span></p><Registros p={p} lado="vendedor" registros={registros} asientos={props.asientosDiario} /></div>}
      {pendiente && miEmpresa === gestor(p) && <div className="note info">Rectificativa {pendiente.num} pendiente de revisión por el cliente.</div>}
      {!pendiente && miEmpresa === gestor(p) && factura && (p.etapa === "factura_aceptada" || p.etapa === "a_deber" || (p.etapa === "pagado" && p.vendedor_id <= 6)) && <FormRectificativa p={p} factura={factura} />}
      <DejarADeber p={p} miEmpresa={miEmpresa} deudas={props.deudas} />
      {p.etapa === "a_deber" ? <ADeber {...props} /> : <Paso {...props} />}
    </div>
  );
}
