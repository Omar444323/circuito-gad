-- Centro de avisos: lo que pasa mientras la app está cerrada queda guardado hasta que el grupo lo lee.
-- Los triggers escriben el aviso en la misma transacción que el cambio, así que nunca se pierde.
-- Cada aviso es de una empresa (lo lee la cuenta del grupo) o de la profesora (empresa_id nulo)

create table if not exists public.avisos (
  id bigint generated always as identity primary key,
  empresa_id smallint references public.empresas(id),
  texto text not null,
  enlace text not null default '/',
  creado_en timestamptz not null default now(),
  leido_en timestamptz,
  leido_por_nombre text
);
create index if not exists avisos_empresa on public.avisos (empresa_id, id desc);
alter table public.avisos enable row level security;
grant select on public.avisos to authenticated;
drop policy if exists avisos_propios on public.avisos;
create policy avisos_propios on public.avisos for select to authenticated
  using ((empresa_id is null and public.es_profesora()) or (empresa_id is not null and empresa_id = public.mi_empresa()));

-- Escribe un aviso salvo para la empresa que ha hecho el cambio: no se avisa a uno mismo.
-- Las cuentas del Estado (7, 8 y 9) no las abre nadie: lo del Estado vendedor lo gestiona el G1
create or replace function public._avisar(p_empresa smallint, p_texto text, p_enlace text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_empresa is null then
    insert into public.avisos (empresa_id, texto, enlace) values (null, p_texto, p_enlace);
    return;
  end if;
  if p_empresa = 7 then p_empresa := 1; end if;
  if p_empresa not between 1 and 6 or p_empresa = public.mi_empresa() then return; end if;
  insert into public.avisos (empresa_id, texto, enlace) values (p_empresa, p_texto, p_enlace);
end $$;

-- 1. Circuito de compraventa: cada cambio de etapa avisa a la otra parte
create or replace function public._aviso_pedido() returns trigger language plpgsql security definer set search_path = '' as $$
declare v smallint := new.vendedor_id; c smallint := new.comprador_id; e text := '/operaciones/' || new.id;
begin
  if tg_op = 'UPDATE' and new.etapa is not distinct from old.etapa then return new; end if;
  case new.etapa
    when 'pedido_enviado' then perform public._avisar(v, 'Te ha llegado el pedido ' || new.num || '. Tienes 2 días lectivos para aceptarlo o rechazarlo', e);
    when 'pedido_rechazado' then perform public._avisar(c, 'Han rechazado tu pedido ' || new.num, e);
    when 'pedido_aceptado' then perform public._avisar(c, 'Han aceptado tu pedido ' || new.num, e);
    when 'albaran_emitido' then perform public._avisar(c, 'Te ha llegado el albarán del pedido ' || new.num || '. Confirma la recepción', e);
    when 'recibido' then perform public._avisar(v, 'El cliente ha recibido el pedido ' || new.num || '. Emite la factura', e);
    when 'factura_emitida' then perform public._avisar(c, 'Te ha llegado la factura del pedido ' || new.num || '. Revísala antes de contabilizarla', e);
    when 'factura_rechazada' then perform public._avisar(v, 'Han rechazado tu factura del pedido ' || new.num || '. Tienes 1 día lectivo para corregirla', e);
    when 'factura_aceptada' then perform public._avisar(v, 'Han aceptado tu factura del pedido ' || new.num, e);
    when 'pagado' then perform public._avisar(v, 'Has cobrado el pedido ' || new.num, e);
    else null;
  end case;
  return new;
end $$;
drop trigger if exists aviso_pedido on public.pedidos;
create trigger aviso_pedido after insert or update of etapa on public.pedidos for each row execute function public._aviso_pedido();

-- 2. Presupuestos: avisa a quien le toca responder
create or replace function public._aviso_presupuesto() returns trigger language plpgsql security definer set search_path = '' as $$
declare e text := '/presupuestos/' || new.id;
begin
  if tg_op = 'UPDATE' and new.estado is not distinct from old.estado and new.estado_desde is not distinct from old.estado_desde then return new; end if;
  case new.estado
    when 'solicitado' then perform public._avisar(new.vendedor_id, 'Te han pedido el presupuesto ' || new.num, e);
    when 'ofertado' then perform public._avisar(new.comprador_id, 'Tienes una oferta en el presupuesto ' || new.num, e);
    when 'contraoferta' then perform public._avisar(new.vendedor_id, 'Te han hecho una contraoferta en el presupuesto ' || new.num, e);
    when 'aceptado' then perform public._avisar(new.vendedor_id, 'Han aceptado tu presupuesto ' || new.num, e);
    when 'rechazado' then
      perform public._avisar(new.vendedor_id, 'Se ha rechazado el presupuesto ' || new.num, e);
      perform public._avisar(new.comprador_id, 'Se ha rechazado el presupuesto ' || new.num, e);
    else null;
  end case;
  return new;
end $$;
drop trigger if exists aviso_presupuesto on public.presupuestos;
create trigger aviso_presupuesto after insert or update of estado, estado_desde on public.presupuestos for each row execute function public._aviso_presupuesto();

-- 3. Correo interno
create or replace function public._aviso_correo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public._avisar(new.destinatario_id, 'Correo nuevo: ' || new.asunto, '/correo/' || new.id);
  return new;
end $$;
drop trigger if exists aviso_correo on public.correos;
create trigger aviso_correo after insert on public.correos for each row execute function public._aviso_correo();

-- 4. Dejar a deber e impagos
create or replace function public._aviso_deuda() returns trigger language plpgsql security definer set search_path = '' as $$
declare otra smallint := case when new.propuso_empresa = new.deudor_id then new.acreedor_id else new.deudor_id end;
begin
  if tg_op = 'INSERT' then
    if new.estado = 'propuesta' then perform public._avisar(otra, 'Te proponen dejar a deber ' || new.num || '. Acéptalo o recházalo', '/deudas'); end if;
    return new;
  end if;
  if new.estado is distinct from old.estado then
    case new.estado
      when 'vigente' then perform public._avisar(new.propuso_empresa, 'Han aceptado dejar a deber ' || new.num, '/deudas');
      when 'rechazada' then perform public._avisar(new.propuso_empresa, 'Han rechazado dejar a deber ' || new.num, '/deudas');
      when 'saldada' then perform public._avisar(new.acreedor_id, 'Deuda saldada: ' || new.num, '/deudas');
      else null;
    end case;
  end if;
  if new.impago_comunicado is not null and old.impago_comunicado is null then
    perform public._avisar(new.deudor_id, 'Te han comunicado un impago de ' || new.num, '/deudas');
    perform public._avisar(null, 'Impago comunicado: ' || new.num, '/deudas');
  end if;
  return new;
end $$;
drop trigger if exists aviso_deuda on public.deudas;
create trigger aviso_deuda after insert or update of estado, impago_comunicado on public.deudas for each row execute function public._aviso_deuda();

-- 5. Cobros por banco: quien recibe el dinero se entera
create or replace function public._aviso_orden() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.estado = 'ejecutada' and (tg_op = 'INSERT' or old.estado is distinct from 'ejecutada') then
    perform public._avisar(new.beneficiario_id, 'Has recibido una transferencia: ' || new.concepto, '/mi-cuenta');
  end if;
  return new;
end $$;
drop trigger if exists aviso_orden on public.ordenes_pago;
create trigger aviso_orden after insert or update of estado on public.ordenes_pago for each row execute function public._aviso_orden();

-- 6. Circulares: a todos los grupos
create or replace function public._aviso_circular() returns trigger language plpgsql security definer set search_path = '' as $$
declare g int;
begin
  for g in 1..6 loop
    perform public._avisar(g::smallint, 'Circular nueva: ' || new.titulo || coalesce('. Entrega hasta el ' || to_char(new.fecha_limite, 'DD/MM'), ''), '/circulares/' || new.id);
  end loop;
  return new;
end $$;
drop trigger if exists aviso_circular on public.circulares;
create trigger aviso_circular after insert on public.circulares for each row execute function public._aviso_circular();

-- 7. Financiación: el banco estudia, la profesora autoriza y el grupo se entera del resultado
create or replace function public._aviso_financiacion() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.estado is not distinct from old.estado then return new; end if;
  if new.perfil_id is not null then return new; end if; -- préstamos personales: van por la parte personal
  case new.estado
    when 'solicitada' then perform public._avisar(5::smallint, 'Solicitud de financiación nueva por estudiar', '/financiacion');
    when 'estudiada' then perform public._avisar(null, 'Solicitud de financiación estudiada por el banco, pendiente de autorizar', '/autorizaciones');
    when 'autorizada' then perform public._avisar(new.empresa_id, 'Han autorizado vuestra solicitud de financiación', '/financiacion');
    when 'rechazada' then perform public._avisar(new.empresa_id, 'Han rechazado vuestra solicitud de financiación', '/financiacion');
    else null;
  end case;
  return new;
end $$;
drop trigger if exists aviso_financiacion on public.solicitudes_financiacion;
create trigger aviso_financiacion after insert or update of estado on public.solicitudes_financiacion for each row execute function public._aviso_financiacion();

-- 8. Precios: la profesora autoriza y el grupo se entera
create or replace function public._aviso_precio() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public._avisar(null, 'Precio por autorizar: ' || new.nombre, '/autorizaciones');
  elsif new.estado is distinct from old.estado and new.estado in ('aceptada','rechazada') then
    perform public._avisar(new.empresa_id, case when new.estado = 'aceptada' then 'Precio autorizado: ' else 'Precio rechazado: ' end || new.nombre, '/almacen');
  end if;
  return new;
end $$;
drop trigger if exists aviso_precio on public.solicitudes_precio;
create trigger aviso_precio after insert or update of estado on public.solicitudes_precio for each row execute function public._aviso_precio();

-- 9. Planes de viabilidad
create or replace function public._aviso_plan() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public._avisar(null, 'Plan de viabilidad presentado', '/autorizaciones');
  elsif new.estado is distinct from old.estado then
    perform public._avisar(new.empresa_id, case when new.estado = 'aprobado' then 'Han aprobado vuestro plan de viabilidad' else 'Han rechazado vuestro plan de viabilidad' end, '/financiacion');
  end if;
  return new;
end $$;
drop trigger if exists aviso_plan on public.planes_viabilidad;
create trigger aviso_plan after insert or update of estado on public.planes_viabilidad for each row execute function public._aviso_plan();

-- 10. Entregas de circulares y bloqueos comunicados: para la profesora
create or replace function public._aviso_entrega() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public._avisar(null, 'Entrega nueva de G' || new.empresa_id || case when new.fuera_de_plazo then ' (fuera de plazo)' else '' end, '/circulares/' || new.circular_id);
  elsif new.revisada_en is not null and old.revisada_en is null then
    perform public._avisar(new.empresa_id, 'La profesora ha revisado vuestra entrega', '/circulares/' || new.circular_id);
  end if;
  return new;
end $$;
drop trigger if exists aviso_entrega on public.entregas;
create trigger aviso_entrega after insert or update of revisada_en on public.entregas for each row execute function public._aviso_entrega();

create or replace function public._aviso_bloqueo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.comunicado_fecha is not null and (tg_op = 'INSERT' or old.comunicado_fecha is null) then
    perform public._avisar(null, 'Bloqueo comunicado en el pedido ' || (select num from public.pedidos where id = new.pedido_id), '/operaciones/' || new.pedido_id);
  end if;
  return new;
end $$;
drop trigger if exists aviso_bloqueo on public.bloqueos;
create trigger aviso_bloqueo after insert or update of comunicado_fecha on public.bloqueos for each row execute function public._aviso_bloqueo();

-- 11. Marcar como leído: uno (al abrirlo) o todos
create or replace function public.leer_avisos(p_id bigint default null) returns void language plpgsql security definer set search_path = '' as $$
declare v public.perfiles; v_firma text;
begin
  select * into v from public.perfiles where id = auth.uid() and activo;
  if not found then raise exception 'Sesión no válida' using errcode = '42501'; end if;
  v_firma := coalesce((select nombre from public.perfiles where id = public._firmante_cabecera() and empresa_id = v.empresa_id and activo), v.nombre);
  update public.avisos set leido_en = now(), leido_por_nombre = v_firma
  where leido_en is null and (p_id is null or id = p_id)
    and ((empresa_id is null and v.rol = 'profesora') or (empresa_id is not null and v.cuenta_grupo and empresa_id = v.empresa_id));
end $$;

do $$
declare f text;
begin
  foreach f in array array['public._avisar(smallint,text,text)','public._aviso_pedido()','public._aviso_presupuesto()','public._aviso_correo()','public._aviso_deuda()',
    'public._aviso_orden()','public._aviso_circular()','public._aviso_financiacion()','public._aviso_precio()','public._aviso_plan()','public._aviso_entrega()','public._aviso_bloqueo()','public.leer_avisos(bigint)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon, authenticated, service_role';
  end loop;
end $$;
grant execute on function public.leer_avisos(bigint) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'avisos') then
    alter publication supabase_realtime add table public.avisos;
  end if;
end $$;
notify pgrst, 'reload schema';
