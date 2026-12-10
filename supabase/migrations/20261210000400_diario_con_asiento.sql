-- El paso 6 del circuito (registro en el diario) deja de ser una casilla: se indica qué asiento de Contabilidad lo recoge.
-- Ver decisión 60 en docs/decisiones.md
alter table public.registros_contables add column if not exists asiento_id bigint references public.asientos(id);
create unique index if not exists registros_contables_asiento on public.registros_contables (asiento_id) where asiento_id is not null;

-- Tipos de asiento que valen para cada lado de una compraventa
create or replace function public._tipos_diario(p_lado text) returns text[] language sql immutable security definer set search_path = '' as $$
  select case p_lado when 'comprador' then array['compra','gasto','inmovilizado'] else array['venta'] end
$$;

drop function if exists public.marcar_registro(bigint, text);
create or replace function public.marcar_registro(p_id bigint, p_paso text, p_asiento bigint default null) returns void language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._actor(); p public.pedidos := public._pedido(p_id); v_lado text; a public.asientos;
begin
  if yo.empresa_id = p.comprador_id then v_lado := 'comprador'; elsif yo.empresa_id = p.vendedor_id then v_lado := 'vendedor'; else raise exception 'Este pedido no es de tu empresa' using errcode = '42501'; end if;
  if p_paso not in ('borrador','diario') then raise exception 'Paso desconocido'; end if;
  if p.etapa not in ('factura_aceptada','a_deber','pagado') then raise exception 'La factura todavía no está aceptada'; end if;
  if p_paso = 'diario' and not exists (select 1 from public.registros_contables where pedido_id = p_id and lado = v_lado and paso = 'borrador') then raise exception 'Primero va el borrador manual'; end if;
  if exists (select 1 from public.registros_contables where pedido_id = p_id and lado = v_lado and paso = p_paso) then raise exception 'Este paso ya está marcado'; end if;
  if p_paso = 'diario' then
    if p_asiento is null then raise exception 'Elige el asiento del libro diario que recoge esta operación'; end if;
    select * into a from public.asientos where id = p_asiento and empresa_id = yo.empresa_id;
    if not found then raise exception 'Ese asiento no es de tu empresa' using errcode = '42501'; end if;
    if a.anulado_en is not null then raise exception 'Ese asiento está anulado'; end if;
    if a.con_error then raise exception 'El asiento % tiene errores: corrígelo en Contabilidad antes de usarlo', a.num; end if;
    if not (a.tipo = any(public._tipos_diario(v_lado))) then
      raise exception 'Para % hace falta un asiento de tipo %', case v_lado when 'comprador' then 'una compra' else 'una venta' end,
        case v_lado when 'comprador' then 'compra, gasto o inmovilizado' else 'venta' end;
    end if;
    if exists (select 1 from public.registros_contables where asiento_id = p_asiento) then raise exception 'El asiento % ya recoge otra operación', a.num; end if;
  elsif p_asiento is not null then raise exception 'El borrador manual no lleva asiento';
  end if;
  insert into public.registros_contables (pedido_id, lado, paso, hecho_por, hecho_nombre, asiento_id) values (p_id, v_lado, p_paso, yo.id, yo.nombre, p_asiento);
  insert into public.historial (pedido_id, texto, quien_id, quien_nombre, fecha) values (p_id,
    case when p_paso = 'borrador' then 'Borrador manual hecho' else 'Registro en el diario hecho, asiento ' || a.num end || ' (' || v_lado || ')', yo.id, yo.nombre, public.hoy());
end $$;

-- Un asiento que justifica el diario de una operación no se anula: se corrige
create or replace function public.anular_asiento(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._actor(); v_pedido bigint;
begin
  select r.pedido_id into v_pedido from public.registros_contables r join public.asientos a on a.id = r.asiento_id where r.asiento_id = p_id and a.empresa_id = yo.empresa_id;
  if v_pedido is not null then raise exception 'Este asiento recoge el pedido % en el circuito: corrígelo en vez de anularlo', (select num from public.pedidos where id = v_pedido); end if;
  update public.asientos set anulado_nombre = yo.nombre, anulado_en = now() where id = p_id and empresa_id = yo.empresa_id and anulado_en is null;
  if not found then raise exception 'Ese asiento no es de tu empresa o ya está anulado' using errcode = '42501'; end if;
end $$;

-- Asientos que puede elegir mi empresa para el diario de un pedido: vigentes, sin errores, del tipo del lado y sin usar
create or replace function public.asientos_para_diario(p_id bigint) returns table (id bigint, num int, fecha date, tipo text, concepto text, total numeric) language plpgsql stable security definer set search_path = '' as $$
declare yo public.perfiles := public._actor(); p public.pedidos := public._pedido(p_id); v_lado text;
begin
  if yo.empresa_id = p.comprador_id then v_lado := 'comprador'; elsif yo.empresa_id = p.vendedor_id then v_lado := 'vendedor'; else return; end if;
  return query select a.id, a.num, a.fecha, a.tipo, a.concepto, (select coalesce(sum(x.importe), 0) from public.apuntes x where x.asiento_id = a.id and x.lado = 'debe')
    from public.asientos a
    where a.empresa_id = yo.empresa_id and a.anulado_en is null and not a.con_error and a.tipo = any(public._tipos_diario(v_lado))
      and not exists (select 1 from public.registros_contables r where r.asiento_id = a.id)
    order by a.num desc;
end $$;

revoke execute on function public._tipos_diario(text), public.marcar_registro(bigint,text,bigint), public.anular_asiento(bigint), public.asientos_para_diario(bigint) from public, anon, authenticated, service_role;
grant execute on function public.marcar_registro(bigint,text,bigint), public.anular_asiento(bigint), public.asientos_para_diario(bigint) to authenticated;
