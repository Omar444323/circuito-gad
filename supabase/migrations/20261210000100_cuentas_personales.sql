-- Cuentas personales separadas de las de empresa, saldo inicial de cada persona,
-- catálogo de compras para particulares y factura simplificada

-- 1. Dos accesos distintos. La cuenta del grupo actúa por la empresa y la individual, solo por la persona
-- Devuelve 0, y nunca null, a quien no actúa por una empresa: con null, «not (es_profesora() or mi_empresa() = x)» no corta el paso
create or replace function public.mi_empresa() returns smallint language sql stable security definer set search_path = '' as $$
  select coalesce((select empresa_id from public.perfiles where id = auth.uid() and activo and cuenta_grupo), 0)::smallint
$$;
create function public.cuenta_activa() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo)
$$;

create or replace function public._actor() returns public.perfiles language plpgsql stable security definer set search_path = '' as $$
declare v public.perfiles; f public.perfiles; v_sust text;
begin
  select * into v from public.perfiles where id = auth.uid() and activo;
  if not found then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if v.rol <> 'alumno' then
    v_sust := current_setting('circuito.sustituye', true);
    if v.rol = 'profesora' and v_sust ~ '^[0-9]+$' then
      v.empresa_id := v_sust::smallint;
      v.nombre := 'Profesora (documento sustitutorio)';
      return v;
    end if;
    raise exception 'La profesora no actúa en nombre de los grupos' using errcode = '42501';
  end if;
  if not v.cuenta_grupo then raise exception 'Has entrado con tu cuenta personal. Para actuar por la empresa, entra con la cuenta del grupo' using errcode = '42501'; end if;
  select * into f from public.perfiles where id = public._firmante_cabecera() and empresa_id = v.empresa_id and activo and not cuenta_grupo;
  if not found then raise exception 'Selecciona quién eres antes de firmar' using errcode = '42501'; end if;
  return f;
end $$;

-- Quien mueve su propio dinero: un alumno con su usuario, o la profesora
create function public._persona() returns public.perfiles language plpgsql stable security definer set search_path = '' as $$
declare v public.perfiles;
begin
  select * into v from public.perfiles where id = auth.uid() and activo;
  if not found then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  if v.cuenta_grupo then raise exception 'Con la cuenta del grupo no se mueve dinero personal. Entra con tu usuario' using errcode = '42501'; end if;
  return v;
end $$;

-- La cuenta del grupo no cuenta como integrante: sin personas, la empresa no puede firmar nada
create or replace function public.dar_baja_integrante(p_perfil uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p public.perfiles;
begin
  select * into strict p from public.perfiles where id = p_perfil for update;
  if p.empresa_id is null then raise exception 'No se puede dar de baja a la profesora'; end if;
  perform public._puede_editar(p.empresa_id);
  if p.cuenta_grupo then raise exception 'La cuenta del grupo no se puede dar de baja'; end if;
  perform 1 from public.perfiles where empresa_id = p.empresa_id and activo for update;
  if not exists (select 1 from public.perfiles where empresa_id = p.empresa_id and activo and not cuenta_grupo and id <> p_perfil) then raise exception 'El equipo necesita al menos un integrante activo'; end if;
  update public.perfiles set activo = false where id = p_perfil;
  perform public._registrar(p.empresa_id, 'integrante', 'baja', p.nombre, null);
end $$;
create or replace function public.mover_alumno(p_perfil uuid, p_destino smallint) returns void language plpgsql security definer set search_path = '' as $$
declare p public.perfiles;
begin
  if not public.es_profesora() then raise exception 'Solo la profesora mueve alumnos' using errcode = '42501'; end if;
  select * into strict p from public.perfiles where id = p_perfil and rol = 'alumno' for update;
  if p.cuenta_grupo then raise exception 'La cuenta del grupo no se mueve a otro grupo'; end if;
  perform 1 from public.perfiles where empresa_id = p.empresa_id and activo for update;
  if p.activo and not exists (select 1 from public.perfiles where empresa_id = p.empresa_id and activo and not cuenta_grupo and id <> p_perfil) then raise exception 'El equipo necesita al menos un integrante activo'; end if;
  update public.perfiles set empresa_id = p_destino where id = p_perfil;
  perform public._registrar(p_destino, 'integrante', 'grupo', p.empresa_id::text, p_destino::text);
end $$;

-- Lo común lo lee cualquier cuenta activa. Catálogos con su coste y circulares, solo empresas y profesora
drop policy empresas_todos on public.empresas;
drop policy calendario_todos on public.calendario;
drop policy modulos_todos on public.modulos;
drop policy condiciones_todos on public.condiciones_banco;
drop policy ajustes_todos on public.ajustes_demo;
drop policy catalogo_todos on public.catalogo;
drop policy circulares_todos on public.circulares;
create policy empresas_todos on public.empresas for select to authenticated using (public.cuenta_activa());
create policy calendario_todos on public.calendario for select to authenticated using (public.cuenta_activa());
create policy modulos_todos on public.modulos for select to authenticated using (public.cuenta_activa());
create policy condiciones_todos on public.condiciones_banco for select to authenticated using (public.cuenta_activa());
create policy ajustes_todos on public.ajustes_demo for select to authenticated using (public.cuenta_activa());
create policy catalogo_todos on public.catalogo for select to authenticated using (public.mi_empresa() > 0 or public.es_profesora());
create policy circulares_todos on public.circulares for select to authenticated using (public.mi_empresa() > 0 or public.es_profesora());

-- Lo personal depende de la sesión, no de la persona elegida al entrar con la cuenta del grupo
drop policy personales_propios on public.movimientos_personales;
drop policy gastos_propios on public.gastos_personales;
drop policy nominas_visibles on public.nominas;
drop policy financiacion_visible on public.solicitudes_financiacion;
create policy personales_propios on public.movimientos_personales for select to authenticated using (public.es_profesora() or perfil_id = auth.uid());
create policy gastos_propios on public.gastos_personales for select to authenticated using (public.es_profesora() or perfil_id = auth.uid() or proveedor_id = public.mi_empresa());
create policy nominas_visibles on public.nominas for select to authenticated using (public.es_profesora() or empresa_id = public.mi_empresa() or trabajador_id = auth.uid());
create policy financiacion_visible on public.solicitudes_financiacion for select to authenticated using (public.es_profesora() or public.mi_empresa() = 5 or (perfil_id is null and public.mi_empresa() = empresa_id) or perfil_id = auth.uid());
drop function public.mi_firma();

-- 2. Saldo inicial: 1.500 € cada alumno y 1.000.000 € la profesora. Las altas nuevas lo reciben solas
create function public._saldo_inicial_personal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cuenta_grupo or new.usuario ~ '^grupo[1-6]$' then return null; end if;
  perform public._mov_personal(new.id, 'Saldo inicial', case when new.rol = 'profesora' then 1000000 else 1500 end, null);
  return null;
end $$;
create trigger perfiles_saldo_inicial after insert on public.perfiles for each row execute function public._saldo_inicial_personal();
do $$
declare p public.perfiles;
begin
  for p in select * from public.perfiles f where f.activo and not f.cuenta_grupo and not exists (select 1 from public.movimientos_personales m where m.perfil_id = f.id and m.concepto = 'Saldo inicial') loop
    perform public._mov_personal(p.id, 'Saldo inicial', case when p.rol = 'profesora' then 1000000 else 1500 end, null);
  end loop;
end $$;

-- 3. Cada compra personal es una factura simplificada con sus líneas. Los precios llevan el IVA incluido
alter table public.gastos_personales drop constraint gastos_personales_tipo_check;
alter table public.gastos_personales add constraint gastos_personales_tipo_check check (tipo in ('tienda','mercaderia','servicio','vivienda','suministros'));
alter table public.gastos_personales add column comprador_nombre text;
update public.gastos_personales g set comprador_nombre = p.nombre from public.perfiles p where p.id = g.perfil_id;
alter table public.gastos_personales alter column comprador_nombre set not null;
create index gastos_personales_perfil on public.gastos_personales (perfil_id, id);
create index gastos_personales_proveedor on public.gastos_personales (proveedor_id, id);
create table public.gastos_personales_lineas (
  id bigint generated always as identity primary key,
  gasto_id bigint not null references public.gastos_personales(id),
  descripcion text not null,
  unidades numeric(14,3) not null check (unidades > 0),
  precio numeric(14,2) not null,
  iva numeric(4,1) not null,
  base numeric(14,2) not null,
  cuota numeric(14,2) not null,
  total numeric(14,2) not null
);
create index gastos_personales_lineas_gasto on public.gastos_personales_lineas (gasto_id);
-- Lo comprado antes de este cambio pasa a tener su línea
insert into public.gastos_personales_lineas (gasto_id, descripcion, unidades, precio, iva, base, cuota, total)
  select id, descripcion, 1, total, case when base = 0 then 0 else round(cuota / base * 100, 0) end, base, cuota, total from public.gastos_personales;
alter table public.tickets add column gasto_id bigint references public.gastos_personales(id);
alter table public.gastos_personales_lineas enable row level security;
revoke all on public.gastos_personales_lineas from public, anon, authenticated, service_role;
grant select on public.gastos_personales_lineas to authenticated;
create policy gastos_lineas_visibles on public.gastos_personales_lineas for select to authenticated using (exists (select 1 from public.gastos_personales g where g.id = gasto_id));

drop function public.comprar_en_tienda(uuid, numeric);
drop function public.contratar_servicio_personal(uuid, numeric);
drop function public.pagar_gasto_personal(text, numeric, text);
drop function public._registrar_gasto(public.perfiles, text, smallint, text, text, numeric, numeric);

-- Cobra a la persona, abona al negocio y guarda la factura. p_lineas: descripcion, unidades, precio con IVA, iva y total
create function public._cobrar_persona(yo public.perfiles, p_num text, p_prov smallint, p_tipo text, p_desc text, p_lineas jsonb) returns public.gastos_personales language plpgsql security definer set search_path = '' as $$
declare g public.gastos_personales; v_just text := public._numero('JB', 5::smallint); v_base numeric; v_total numeric;
begin
  select sum(round(x.total / (1 + x.iva / 100), 2)), sum(x.total) into v_base, v_total from jsonb_to_recordset(p_lineas) as x(iva numeric, total numeric);
  perform public._mov_personal(yo.id, p_desc || ' · ' || p_num, -v_total, v_just);
  perform 1 from public.empresas where id = p_prov for update;
  perform public._movimiento(p_prov, 'Cobro de ' || yo.nombre || ' · ' || p_num, v_total, v_just);
  insert into public.gastos_personales (num, perfil_id, comprador_nombre, proveedor_id, tipo, descripcion, base, cuota, total, fecha, justificante)
    values (p_num, yo.id, yo.nombre, p_prov, p_tipo, p_desc, v_base, v_total - v_base, v_total, public.hoy(), v_just) returning * into g;
  insert into public.gastos_personales_lineas (gasto_id, descripcion, unidades, precio, iva, base, cuota, total)
    select g.id, x.descripcion, x.unidades, x.precio, x.iva, round(x.total / (1 + x.iva / 100), 2), x.total - round(x.total / (1 + x.iva / 100), 2), x.total
    from jsonb_to_recordset(p_lineas) as x(descripcion text, unidades numeric, precio numeric, iva numeric, total numeric);
  return g;
end $$;

-- Dónde compra cada quién: el alumno en el G6 y el G4, la profesora en todos los negocios. El banco no tiene catálogo
create function public._vende_a(p_empresa smallint, p_rol text) returns boolean language sql immutable security definer set search_path = '' as $$
  select coalesce(p_empresa in (4, 6) or (p_rol = 'profesora' and p_empresa in (1, 2, 3)), false)
$$;

-- Lo que ve un particular: precio con IVA y existencias, sin costes ni márgenes
create function public.escaparate() returns table (empresa_id smallint, negocio text, actividad text, catalogo_id uuid, articulo text, precio numeric, iva numeric, disponibles numeric) language plpgsql stable security definer set search_path = '' as $$
declare yo public.perfiles := public._persona();
begin
  return query
  select e.id, e.nombre, e.actividad, c.id, c.nombre, round(c.precio * (1 + c.iva / 100), 2), c.iva::numeric,
    case when e.con_almacen then coalesce((select a.unidades from public.articulos a where a.catalogo_id = c.id and a.empresa_id = e.id limit 1), 0)::numeric end
  from public.empresas e join public.catalogo c on c.empresa_id = e.id and c.activo
  where public._vende_a(e.id, yo.rol)
  order by e.id desc, c.nombre;
end $$;

create function public.comprar_personal(p_vendedor smallint, p_lineas jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._persona(); e public.empresas; a public.articulos; g public.gastos_personales; r record; v_num text; v_precio numeric; v_total numeric; c numeric; v_ls jsonb := '[]'; v_tk jsonb := '[]';
begin
  perform public._modulo('consumidores', 'La parte de consumidores');
  if not public._vende_a(p_vendedor, yo.rol) then raise exception 'Ese negocio no vende a particulares' using errcode = '42501'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'La cesta está vacía'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) as x(unidades numeric) where coalesce(x.unidades, 0) <= 0 or x.unidades <> trunc(x.unidades)) then raise exception 'Las unidades tienen que ser un número entero mayor que 0'; end if;
  select * into strict e from public.empresas where id = p_vendedor;
  v_num := public._numero(case when p_vendedor = 6 then 'T' else 'FS' end, p_vendedor);
  for r in
    select k.id, k.nombre, k.precio, k.iva, sum(x.unidades) as uds from jsonb_to_recordset(p_lineas) as x(catalogo_id uuid, unidades numeric)
    left join public.catalogo k on k.id = x.catalogo_id and k.empresa_id = p_vendedor and k.activo
    group by k.id, k.nombre, k.precio, k.iva order by k.id
  loop
    if r.id is null then raise exception 'Hay un artículo que ya no está en el catálogo. Vuelve a abrir la tienda'; end if;
    v_precio := round(r.precio * (1 + r.iva / 100), 2);
    v_total := round(v_precio * r.uds, 2);
    if e.con_almacen then
      select * into a from public.articulos where catalogo_id = r.id and empresa_id = p_vendedor limit 1;
      if not found or a.unidades <= 0 then raise exception '% está agotado', r.nombre; end if;
      if a.unidades < r.uds then raise exception 'Solo quedan % unidades de %', trim_scale(a.unidades), r.nombre; end if;
      c := public._salida(a.id, r.uds, null, 'Venta a ' || yo.nombre, v_num);
      v_tk := v_tk || jsonb_build_object('articulo_id', a.id, 'descripcion', r.nombre, 'unidades', r.uds, 'precio', r.precio, 'iva', r.iva, 'total', v_total, 'coste', round(r.uds * c, 2));
    end if;
    v_ls := v_ls || jsonb_build_object('descripcion', r.nombre, 'unidades', r.uds, 'precio', v_precio, 'iva', r.iva, 'total', v_total);
  end loop;
  g := public._cobrar_persona(yo, v_num, p_vendedor, case p_vendedor when 6 then 'tienda' when 4 then 'servicio' else 'mercaderia' end, 'Compra en ' || e.nombre, v_ls);
  -- La tienda lleva además su registro de tickets, con el coste de cada artículo
  if p_vendedor = 6 then
    insert into public.tickets (num, fecha, articulo_id, descripcion, unidades, precio, base, cuota, total, coste, justificante, elaboro_id, elaboro_nombre, gasto_id)
      select v_num, public.hoy(), x.articulo_id, x.descripcion, x.unidades, x.precio, round(x.total / (1 + x.iva / 100), 2), x.total - round(x.total / (1 + x.iva / 100), 2), x.total, x.coste, g.justificante, yo.id, yo.nombre, g.id
      from jsonb_to_recordset(v_tk) as x(articulo_id uuid, descripcion text, unidades numeric, precio numeric, iva numeric, total numeric, coste numeric);
  end if;
  return g.id;
end $$;

-- Vivienda sin IVA y suministros al 21 %. El importe que se indica es el total del recibo
create function public.pagar_gasto_personal(p_tipo text, p_total numeric, p_concepto text) returns bigint language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._persona(); g public.gastos_personales; v_total numeric := round(p_total, 2);
begin
  perform public._modulo('consumidores', 'La parte de consumidores');
  if p_tipo is null or p_tipo not in ('vivienda','suministros') then raise exception 'El gasto tiene que ser de vivienda o de suministros'; end if;
  if coalesce(v_total, 0) <= 0 then raise exception 'El importe tiene que ser mayor que cero'; end if;
  if length(trim(coalesce(p_concepto, ''))) = 0 then raise exception 'Indica el concepto'; end if;
  g := public._cobrar_persona(yo, public._numero('FS', 4::smallint), 4::smallint, p_tipo, trim(p_concepto),
    jsonb_build_array(jsonb_build_object('descripcion', trim(p_concepto), 'unidades', 1, 'precio', v_total, 'iva', case when p_tipo = 'vivienda' then 0 else 21 end, 'total', v_total)));
  return g.id;
end $$;

-- 4. Préstamos: el personal lo pide y lo paga la persona; el de empresa, quien firma con la cuenta del grupo
create or replace function public.solicitar_prestamo_personal(p_importe numeric, p_plazo int, p_motivo text) returns bigint language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._persona(); v_id bigint; v_max int;
begin
  if yo.rol <> 'alumno' then raise exception 'La profesora no pide préstamos: es quien los autoriza' using errcode = '42501'; end if;
  perform public._modulo('financiacion', 'La financiación');
  perform public._modulo('consumidores', 'La parte de consumidores');
  if coalesce(p_importe, 0) <= 0 or coalesce(p_plazo, 0) <= 0 then raise exception 'Indica el importe y el plazo'; end if;
  if p_plazo > 48 then raise exception 'Los préstamos al consumo no pueden superar cuatro años'; end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Indica el motivo'; end if;
  select plazo_max_meses into v_max from public.condiciones_banco order by vigente_desde desc, id desc limit 1;
  if v_max is not null and p_plazo > v_max then raise exception 'El plazo máximo publicado por el banco es de % meses', v_max; end if;
  insert into public.solicitudes_financiacion (empresa_id, perfil_id, importe, plazo_meses, motivo, fecha, estado_desde, solicito_id, solicito_nombre) values (yo.empresa_id, yo.id, round(p_importe, 2), p_plazo, trim(p_motivo), public.hoy(), public.hoy(), yo.id, yo.nombre) returning id into v_id;
  return v_id;
end $$;

create or replace function public.pagar_cuota(p_id bigint) returns text language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles; c public.cuotas_prestamo; s public.solicitudes_financiacion; v_just text;
begin
  select * into c from public.cuotas_prestamo where id = p_id for update;
  if not found then raise exception 'Esa cuota no existe'; end if;
  select * into strict s from public.solicitudes_financiacion where id = c.solicitud_id;
  if s.perfil_id is null then yo := public._actor(); else yo := public._persona(); end if;
  if (s.perfil_id is null and yo.empresa_id <> s.empresa_id) or (s.perfil_id is not null and yo.id <> s.perfil_id) then raise exception 'Este préstamo no es tuyo' using errcode = '42501'; end if;
  if c.pagada_fecha is not null then raise exception 'Esa cuota ya está pagada'; end if;
  if exists (select 1 from public.cuotas_prestamo where solicitud_id = c.solicitud_id and n < c.n and pagada_fecha is null) then raise exception 'Hay una cuota anterior sin pagar'; end if;
  perform 1 from public.empresas where id in (s.empresa_id, 5) order by id for update;
  v_just := public._numero('JB', 5::smallint);
  if s.perfil_id is null then
    if public._saldo(s.empresa_id) + public._descubierto(s.empresa_id) < c.cuota then raise exception 'No tienes saldo suficiente para pagar esta cuota'; end if;
    perform public._movimiento(s.empresa_id, 'Cuota ' || c.n || '/' || s.plazo_meses || ' del préstamo', -c.cuota, v_just);
    perform public._movimiento(5::smallint, 'Cobro de cuota ' || c.n || '/' || s.plazo_meses || ' de ' || public._corto(s.empresa_id), c.cuota, v_just);
  else
    perform public._mov_personal(s.perfil_id, 'Cuota ' || c.n || '/' || s.plazo_meses || ' del préstamo personal', -c.cuota, v_just);
    perform public._movimiento(5::smallint, 'Cobro de cuota ' || c.n || '/' || s.plazo_meses || ' de ' || s.solicito_nombre, c.cuota, v_just);
  end if;
  update public.cuotas_prestamo set pagada_fecha = public.hoy(), pago_nombre = yo.nombre, justificante = v_just where id = p_id;
  return v_just;
end $$;

-- 5. El archivo de cada empresa incluye sus ventas a particulares, una fila por factura simplificada
create or replace function public.archivo_documentos(p_empresa smallint, p_tipo text default null, p_desde date default null, p_hasta date default null)
returns table (tipo text, num text, fecha date, sentido text, otra_id smallint, estado text, importe numeric, pedido_id bigint, presupuesto_id bigint, elaboro text, reviso text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.es_profesora() or public.mi_empresa() = p_empresa) then raise exception 'No puedes consultar el archivo de otra empresa' using errcode = '42501'; end if;
  return query
  with ped as (
    select p.*, case when p.vendedor_id = 7 then 1::smallint else p.vendedor_id end as gest from public.pedidos p
    where p.comprador_id = p_empresa or p.vendedor_id = p_empresa or (p.vendedor_id = 7 and p_empresa = 1)
  ),
  todo as (
    select 'pedido'::text t, p.num n, p.fecha f, case when p.comprador_id = p_empresa then 'emitido' else 'recibido' end s, case when p.comprador_id = p_empresa then p.vendedor_id else p.comprador_id end o,
      case when p.etapa = 'pedido_rechazado' then 'rechazado' else 'aceptado o en curso' end e, (select round(sum(l.unidades * l.precio), 2) from public.pedido_lineas l where l.pedido_id = p.id) i, p.id pid, null::bigint prid, p.elaboro_nombre el, p.reviso_nombre re from ped p
    union all select 'albaran', a.num, a.fecha, case when p.gest = p_empresa then 'emitido' else 'recibido' end, case when p.gest = p_empresa then p.comprador_id else p.vendedor_id end, case when a.recibido_fecha is null then 'por confirmar' else 'confirmado' end, null, p.id, null, a.elaboro_nombre, a.reviso_nombre from public.albaranes a join ped p on p.id = a.pedido_id
    union all select 'albaran', a.num, a.fecha, case when p.gest = p_empresa then 'emitido' else 'recibido' end, case when p.gest = p_empresa then p.comprador_id else p.vendedor_id end, 'rechazado', null, p.id, null, a.elaboro_nombre, a.rechazo_nombre from public.albaranes_rechazados a join ped p on p.id = a.pedido_id
    union all select 'factura', x.num || case when x.version > 1 then ' v' || x.version else '' end, x.fecha, case when p.gest = p_empresa then 'emitido' else 'recibido' end, case when p.gest = p_empresa then p.comprador_id else p.vendedor_id end, x.estado, x.total, p.id, null, x.elaboro_nombre, x.reviso_nombre from public.facturas x join ped p on p.id = x.pedido_id
    union all select 'rectificativa', r.num, r.fecha, case when p.gest = p_empresa then 'emitido' else 'recibido' end, case when p.gest = p_empresa then p.comprador_id else p.vendedor_id end, r.estado, r.total, p.id, null, r.elaboro_nombre, r.reviso_nombre from public.rectificativas r join ped p on p.id = r.pedido_id
    union all select 'presupuesto', b.num, b.fecha, case when b.comprador_id = p_empresa then 'emitido' else 'recibido' end, case when b.comprador_id = p_empresa then b.vendedor_id else b.comprador_id end, b.estado, null, b.pedido_id, b.id, b.elaboro_nombre, null from public.presupuestos b where p_empresa in (b.comprador_id, b.vendedor_id)
    union all select 'justificante', o.justificante, o.fecha_ejecucion, case when o.ordenante_id = p_empresa then 'emitido' else 'recibido' end, case when o.ordenante_id = p_empresa then o.beneficiario_id else o.ordenante_id end, 'ejecutado', o.importe, o.pedido_id, null, o.ordeno_nombre, o.revisado_nombre from public.ordenes_pago o where o.estado = 'ejecutada' and p_empresa in (o.ordenante_id, o.beneficiario_id)
    union all select 'ticket', k.num, k.fecha, 'emitido', null::smallint, 'emitido', k.total, null, null, k.elaboro_nombre, null from public.tickets k where p_empresa = 6 and k.gasto_id is null
    union all select 'ticket', g.num, g.fecha, 'emitido', null::smallint, 'pagado', g.total, null, null, g.comprador_nombre, null from public.gastos_personales g where g.proveedor_id = p_empresa
    union all select 'nomina', m.num, m.fecha, 'emitido', null::smallint, 'pagada', m.liquido, null, null, m.elaboro_nombre, null from public.nominas m where m.empresa_id = p_empresa
    union all select 'fianza', z.num, z.fecha, case when z.empresa_id = p_empresa then 'emitido' else 'recibido' end, case when z.empresa_id = p_empresa then z.receptor_id else z.empresa_id end, z.estado, z.importe, null, null, z.elaboro_nombre, null from public.fianzas z where p_empresa in (z.empresa_id, z.receptor_id)
    union all select 'iva', v.num, v.fecha, 'emitido', 8::smallint, 'presentado', v.resultado, null, null, v.presento_nombre, null from public.liquidaciones_iva v where v.empresa_id = p_empresa
    union all select 'deuda', d.num, d.fecha, case when d.deudor_id = p_empresa then 'recibido' else 'emitido' end, case when d.deudor_id = p_empresa then d.acreedor_id else d.deudor_id end, d.estado, d.importe, d.pedido_id, null, d.propuso_nombre, d.respondio_nombre from public.deudas d where p_empresa in (d.deudor_id, d.acreedor_id)
    union all select case when i.tipo = 'pago' then 'justificante' else i.tipo end, i.num, i.fecha, case when i.emisor_id = p_empresa then 'emitido' else 'recibido' end, case when i.emisor_id = p_empresa then i.receptor_id else i.emisor_id end, 'importado', i.total, null, null, 'Importado por la profesora', null from public.documentos_importados i where p_empresa in (i.emisor_id, i.receptor_id)
  )
  select x.t, x.n, x.f, x.s, x.o, x.e, x.i, x.pid, x.prid, x.el, x.re from todo x
  where (p_tipo is null or x.t = p_tipo) and (p_desde is null or x.f >= p_desde) and (p_hasta is null or x.f <= p_hasta)
  order by x.f desc, x.n desc;
end $$;

-- 6. Permisos
do $$
declare f record;
begin
  for f in select oid::regprocedure as s from pg_proc where pronamespace = 'public'::regnamespace and proname = any (array['cuenta_activa','_persona','_saldo_inicial_personal','_cobrar_persona','_vende_a','escaparate','comprar_personal','pagar_gasto_personal']) loop
    execute 'revoke execute on function ' || f.s || ' from public, anon, authenticated, service_role';
  end loop;
end $$;
grant execute on function public.cuenta_activa(), public.escaparate(), public.comprar_personal(smallint,jsonb), public.pagar_gasto_personal(text,numeric,text) to authenticated;
notify pgrst, 'reload schema';
