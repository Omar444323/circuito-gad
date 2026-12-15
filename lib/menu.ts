// [ruta, nombre, pendientes]
export type Entrada = [string, string, number?];
// Sin nombre, sus pestañas van sueltas; con nombre, en una carpeta que se abre y se cierra
export type Carpeta = { nombre?: string; entradas: Entrada[] };

const CONTABILIDAD = (conFallos?: number): Entrada[] => [["/contabilidad", "Libro diario", conFallos], ["/contabilidad/mayor", "Libro mayor"], ["/contabilidad/cuentas", "Cuentas y saldos"], ["/contabilidad/estados", "Resultado y balance"], ["/contabilidad/cierre", "Cierre del ejercicio"], ["/contabilidad/leyenda", "Leyenda de cuentas"]];

export function menuProfesora(n: { bloqueos: number; deudas: number; entregas: number; autorizaciones: number }): Carpeta[] {
  return [
    { entradas: [["/", "Panel de control", n.bloqueos]] },
    { nombre: "Operaciones", entradas: [["/operaciones", "Todas las operaciones"], ["/presupuestos", "Presupuestos"], ["/ventas", "Ventas a particulares"], ["/deudas", "Deudas", n.deudas], ["/existencias", "Existencias"], ["/seguimiento", "Seguimiento"]] },
    { nombre: "Comunicación", entradas: [["/correo", "Todos los correos"], ["/circulares", "Circulares y entregas", n.entregas]] },
    { nombre: "Contabilidad", entradas: CONTABILIDAD() },
    { nombre: "Documentos", entradas: [["/archivo", "Archivo"], ["/importar", "Importar lo ya hecho"]] },
    { nombre: "Nóminas e impuestos", entradas: [["/nominas", "Nóminas"], ["/iva", "Liquidación de IVA"], ["/fianzas", "Electricidad y agua"]] },
    { nombre: "Banco y permisos", entradas: [["/autorizaciones", "Autorizaciones", n.autorizaciones], ["/condiciones", "Condiciones del banco"]] },
    { nombre: "Clase", entradas: [["/equipos", "Equipos y usuarios"], ["/rotacion", "Rotación de roles"], ["/calendario", "Calendario lectivo"]] },
    { nombre: "Mi parte personal", entradas: [["/personal", "Mi cuenta personal"], ["/personal/comprar", "Comprar"]] },
    { entradas: [["/ayuda", "Ayuda"]] },
  ];
}

export function menuEmpresa(empresa: number, n: { operaciones: number; presupuestos: number; deudas: number; correos: number; circulares: number; asientos: number; pagos: number; solicitudes: number }): Carpeta[] {
  const banco = empresa === 5;
  // El G4 vende servicios: no tiene almacén
  const almacen: Entrada[] = banco || empresa === 4 ? [] : [["/almacen", empresa === 2 ? "Almacén y fabricación" : empresa === 6 ? "Almacén y tienda" : "Almacén"]];
  const delBanco: Carpeta = banco
    ? { nombre: "Trabajo del banco", entradas: [["/ordenes", "Pagos por revisar", n.pagos], ["/financiacion", "Financiación", n.solicitudes], ["/condiciones", "Condiciones y cálculo"]] }
    : { nombre: "Banco", entradas: [["/mi-cuenta", "Mi cuenta"], ["/financiacion", "Financiación"], ["/condiciones", "Condiciones del banco"]] };
  // Quien vende a particulares ve sus facturas simplificadas emitidas. El banco no tiene catálogo
  const ventas: Entrada[] = banco ? [] : [["/ventas", "Ventas a particulares"]];
  const operaciones: Carpeta = { nombre: "Compras y ventas", entradas: [["/operaciones", banco ? "Mis operaciones" : "Operaciones", n.operaciones], ["/operaciones/nuevo", "Nuevo pedido"], ["/presupuestos", "Presupuestos", n.presupuestos], ...ventas, ["/deudas", "Deudas y rappel", n.deudas], ...almacen, ...(banco ? [["/mi-cuenta", "Mi cuenta"] as Entrada] : [])] };
  return [
    { entradas: [["/", "Inicio"]] },
    ...(banco ? [delBanco, operaciones] : [operaciones]),
    { nombre: "Comunicación", entradas: [["/correo", "Correo", n.correos], ["/circulares", "Circulares y entregas", n.circulares]] },
    ...(banco ? [] : [delBanco]),
    { nombre: "Contabilidad", entradas: CONTABILIDAD(n.asientos) },
    { nombre: "Nóminas e impuestos", entradas: [["/nominas", "Nóminas"], ["/iva", "IVA"], ["/fianzas", "Electricidad y agua"]] },
    { nombre: "Empresa", entradas: [["/mi-empresa", "Mi empresa"], ["/rotacion", "Rotación de roles"], ["/archivo", "Archivo"]] },
    { entradas: [["/ayuda", "Ayuda"]] },
  ];
}

// Pocas secciones: van sueltas, sin carpetas ni fijadas
export function menuPersonal(profesora: boolean): Carpeta[] {
  return [{ entradas: [["/personal", "Mi cuenta"], ["/personal/comprar", "Comprar"], ["/personal/facturas", "Mis facturas"], ...(profesora ? [] : [["/personal/prestamo", "Préstamo"] as Entrada]), ["/personal/clave", "Mi contraseña"]] }];
}

// La pestaña de la página en la que se está: la de ruta más larga que encaje. /operaciones/12 es de /operaciones
export function pestanaDe(menu: Carpeta[], pagina: string): string | undefined {
  return menu.flatMap((c) => c.entradas.map(([r]) => r)).filter((r) => r === pagina || (r !== "/" && pagina.startsWith(r + "/"))).sort((a, b) => b.length - a.length)[0];
}
