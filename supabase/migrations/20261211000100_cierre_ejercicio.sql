-- Punto 9 de las normas: cierre y apertura del ejercicio, solo si está programado (bloque «Fin de ejercicio»).
-- La app no escribe los asientos (decisión 51): el alumno hace la regularización, el cierre y la apertura;
-- la app comprueba que dejen las cuentas como deben y, al cerrar, protege lo cerrado. Ver decisiones 66 a 69

-- 1. Saldos iniciales del punto 10 (los mismos que lib/balance.ts; un test lo vigila). Positivo, deudor
-- Sin clave ajena: las empresas se crean en seed.sql, después de las migraciones
create table if not exists public.saldos_iniciales (
  empresa_id smallint not null check (empresa_id between 1 and 6),
  cuenta text not null,
  nombre text not null,
  saldo numeric(14,2) not null,
  primary key (empresa_id, cuenta)
);
insert into public.saldos_iniciales (empresa_id, cuenta, nombre, saldo) values
  (1,'213','Maquinaria',18000),(1,'216','Mobiliario',5000),(1,'217','Equipos para procesos de información',4000),(1,'218','Elementos de transporte',10000),(1,'300','Mercaderías y materiales',12000),(1,'572','Bancos c/c',26000),(1,'100','Capital social',-65000),(1,'113','Reservas voluntarias',-10000),
  (2,'213','Maquinaria',28000),(2,'216','Mobiliario',5000),(2,'217','Equipos para procesos de información',4000),(2,'310','Materias primas',12000),(2,'350','Productos terminados',14000),(2,'572','Bancos c/c',27000),(2,'100','Capital social',-78000),(2,'113','Reservas voluntarias',-12000),
  (3,'216','Mobiliario',7000),(3,'217','Equipos para procesos de información',4000),(3,'218','Elementos de transporte',14000),(3,'300','Mercaderías',22000),(3,'572','Bancos c/c',28000),(3,'100','Capital social',-65000),(3,'113','Reservas voluntarias',-10000),
  (4,'215','Otras instalaciones',10000),(4,'216','Mobiliario',6000),(4,'217','Equipos para procesos de información',6000),(4,'218','Elementos de transporte',9000),(4,'572','Bancos c/c',24000),(4,'100','Capital social',-47000),(4,'113','Reservas voluntarias',-8000),
  (5,'215','Otras instalaciones',10000),(5,'216','Mobiliario',6000),(5,'217','Equipos para procesos de información',7000),(5,'572','Bancos c/c',32000),(5,'100','Capital social',-47000),(5,'113','Reservas voluntarias',-8000),
  (6,'216','Mobiliario',8000),(6,'217','Equipos para procesos de información',4000),(6,'218','Elementos de transporte',10000),(6,'300','Mercaderías',20000),(6,'572','Bancos c/c',28000),(6,'100','Capital social',-60000),(6,'113','Reservas voluntarias',-10000)
on conflict (empresa_id, cuenta) do update set nombre = excluded.nombre, saldo = excluded.saldo;

-- 2. Ejercicios cerrados: lo que hay hasta esa fecha ya no se toca
create table if not exists public.ejercicios_cerrados (
  empresa_id smallint not null references public.empresas(id),
  fecha date not null,
  cerro_nombre text not null,
  cerrado_en timestamptz not null default now(),
  primary key (empresa_id, fecha)
);

create or replace function public._fecha_cerrada(p_emp smallint) returns date language sql stable security definer set search_path = '' as $$
  select max(fecha) from public.ejercicios_cerrados where empresa_id = p_emp
$$;

-- El saldo inicial facilitado cuenta salvo que la empresa lo metiera en su diario con un asiento de apertura
-- antes del primer cierre. La apertura que sigue a un cierre reabre lo cerrado: no lo sustituye
create or replace function public._usa_saldo_inicial(p_emp smallint, p_hasta date) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.asientos a where a.empresa_id = p_emp and a.tipo = 'apertura' and a.anulado_en is null
    and a.fecha <= p_hasta and a.fecha <= coalesce((select min(c.fecha) from public.ejercicios_cerrados c where c.empresa_id = p_emp), p_hasta))
$$;

-- Saldo de cada cuenta a una fecha (positivo, deudor), con el inicial si toca
create or replace function public._saldos_a(p_emp smallint, p_hasta date) returns table (cuenta text, saldo numeric) language sql stable security definer set search_path = '' as $$
  select x.cuenta, sum(x.s) from (
    select l.cuenta, case l.lado when 'debe' then l.importe else -l.importe end s
      from public.apuntes l join public.asientos a on a.id = l.asiento_id
      where a.empresa_id = p_emp and a.anulado_en is null and a.fecha <= p_hasta
    union all select i.cuenta, i.saldo from public.saldos_iniciales i where i.empresa_id = p_emp and public._usa_saldo_inicial(p_emp, p_hasta)
  ) x group by x.cuenta having sum(x.s) <> 0
$$;

-- 3. Qué falta para cerrar a una fecha. Cada punto: ok, nivel (error impide cerrar, aviso no) y texto
create or replace function public.comprobar_cierre(p_empresa smallint, p_fecha date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'; v_desde date := public._fecha_cerrada(p_empresa); v_nums text; v_cuentas text; v_n int; v_ultimo public.asientos;
begin
  if not (public.es_profesora() or public.mi_empresa() = p_empresa) then raise exception 'No puedes consultar la contabilidad de otra empresa' using errcode = '42501'; end if;
  if p_fecha is null then raise exception 'Indica la fecha de cierre'; end if;
  if not coalesce((select activo from public.modulos where clave = 'cierre'), false) then
    v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'El bloque de fin de ejercicio no está activado: el cierre todavía no se ha explicado');
  end if;
  if p_fecha > public.hoy() then
    v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'La fecha de cierre no puede ser posterior a hoy');
  end if;
  if v_desde is not null and p_fecha <= v_desde then
    v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', format('El ejercicio ya está cerrado a %s: elige una fecha posterior', to_char(v_desde, 'DD/MM/YYYY')));
    return v;
  end if;

  -- Asientos del ejercicio: vigentes, después del último cierre y hasta la fecha
  select string_agg(num::text, ', ' order by num) into v_nums from public.asientos
    where empresa_id = p_empresa and anulado_en is null and fecha <= p_fecha and (v_desde is null or fecha > v_desde) and con_error;
  v := v || case when v_nums is null then jsonb_build_object('ok', true, 'nivel', 'error', 'texto', 'Ningún asiento del ejercicio tiene errores')
    else jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'Hay asientos con errores: ' || v_nums || '. Corrígelos antes de cerrar') end;

  select count(*), string_agg(num::text, ', ' order by num) into v_n, v_nums from public.asientos
    where empresa_id = p_empresa and anulado_en is null and fecha <= p_fecha and (v_desde is null or fecha > v_desde) and revisado_en is null;
  v := v || case when v_n = 0 then jsonb_build_object('ok', true, 'nivel', 'aviso', 'texto', 'Todos los asientos están revisados por otra persona (punto 3.8)')
    else jsonb_build_object('ok', false, 'nivel', 'aviso', 'texto', format('%s %s sin revisar (punto 3.8): %s', v_n, case when v_n = 1 then 'asiento' else 'asientos' end, left(v_nums, 200))) end;

  -- Regularización: los gastos y los ingresos (grupos 6 y 7) quedan a cero contra la 129
  if not exists (select 1 from public.asientos where empresa_id = p_empresa and anulado_en is null and tipo = 'regularizacion' and fecha <= p_fecha and (v_desde is null or fecha > v_desde)) then
    v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'Falta el asiento de regularización de gastos e ingresos');
  else
    select string_agg(s.cuenta || ' (' || public._eur(abs(s.saldo)) || ')', ', ' order by s.cuenta) into v_cuentas from public._saldos_a(p_empresa, p_fecha) s where left(s.cuenta, 1) in ('6','7');
    v := v || case when v_cuentas is null then jsonb_build_object('ok', true, 'nivel', 'error', 'texto', 'La regularización deja los grupos 6 y 7 a cero')
      else jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'Tras la regularización aún tienen saldo: ' || left(v_cuentas, 300)) end;
  end if;

  -- Cierre: es el último asiento del ejercicio, con la fecha de cierre, y deja todas las cuentas a cero
  select * into v_ultimo from public.asientos where empresa_id = p_empresa and anulado_en is null and fecha <= p_fecha and (v_desde is null or fecha > v_desde) order by fecha desc, num desc limit 1;
  if not exists (select 1 from public.asientos where empresa_id = p_empresa and anulado_en is null and tipo = 'cierre' and fecha = p_fecha) then
    v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', format('Falta el asiento de cierre con fecha %s', to_char(p_fecha, 'DD/MM/YYYY')));
  else
    if v_ultimo.tipo <> 'cierre' then
      v := v || jsonb_build_object('ok', false, 'nivel', 'error', 'texto', format('El asiento de cierre tiene que ser el último del ejercicio, y el último es el %s', v_ultimo.num));
    end if;
    select string_agg(s.cuenta || ' (' || public._eur(abs(s.saldo)) || ')', ', ' order by s.cuenta) into v_cuentas from public._saldos_a(p_empresa, p_fecha) s;
    v := v || case when v_cuentas is null then jsonb_build_object('ok', true, 'nivel', 'error', 'texto', 'El cierre deja todas las cuentas a cero, también las del saldo inicial')
      else jsonb_build_object('ok', false, 'nivel', 'error', 'texto', 'Tras el cierre aún tienen saldo: ' || left(v_cuentas, 300)) end;
  end if;
  -- Nada después de la fecha de cierre, salvo la apertura: el ejercicio siguiente empieza con ella
  select string_agg(num::text, ', ' order by num) into v_nums from public.asientos where empresa_id = p_empresa and anulado_en is null and fecha > p_fecha and tipo <> 'apertura';
  if v_nums is not null then
    v := v || jsonb_build_object('ok', false, 'nivel', 'aviso', 'texto', 'Hay asientos con fecha posterior al cierre: ' || left(v_nums, 200) || '. Pasarán al ejercicio siguiente, después de la apertura');
  end if;
  return v;
end $$;

-- 4. Cerrar y reabrir: lo hace la profesora
create or replace function public.cerrar_ejercicio(p_empresa smallint, p_fecha date) returns void language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.es_profesora() then raise exception 'Solo la profesora cierra el ejercicio' using errcode = '42501'; end if;
  perform 1 from public.empresas where id = p_empresa for update;
  v := public.comprobar_cierre(p_empresa, p_fecha);
  if v @> '[{"ok":false,"nivel":"error"}]' then
    raise exception 'Todavía no se puede cerrar: %', (select string_agg(x->>'texto', '. ') from jsonb_array_elements(v) x where x->>'nivel' = 'error' and not (x->>'ok')::boolean);
  end if;
  insert into public.ejercicios_cerrados (empresa_id, fecha, cerro_nombre) values (p_empresa, p_fecha, (select nombre from public.perfiles where id = auth.uid()));
end $$;

-- Para corregir un cierre hecho antes de tiempo. Solo el último
create or replace function public.reabrir_ejercicio(p_empresa smallint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_profesora() then raise exception 'Solo la profesora reabre el ejercicio' using errcode = '42501'; end if;
  delete from public.ejercicios_cerrados where empresa_id = p_empresa and fecha = public._fecha_cerrada(p_empresa);
  if not found then raise exception 'Esta empresa no tiene ningún ejercicio cerrado'; end if;
end $$;

-- 5. Lo cerrado no se cambia: ni asientos con fecha cerrada ni llevar uno a esa fecha. Marcarlo revisado, sí
create or replace function public._proteger_cerrado() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_cerrada date := public._fecha_cerrada(new.empresa_id);
begin
  if v_cerrada is null then return new; end if;
  if tg_op = 'UPDATE' and (new.fecha, new.tipo, new.concepto, new.documento, new.descuadre, new.anulado_en, new.cambiado_en) is not distinct from (old.fecha, old.tipo, old.concepto, old.documento, old.descuadre, old.anulado_en, old.cambiado_en) then return new; end if;
  if new.fecha <= v_cerrada or (tg_op = 'UPDATE' and old.fecha <= v_cerrada) then
    raise exception 'El ejercicio está cerrado a %: no se puede añadir, cambiar ni anular un asiento de esa fecha o anterior', to_char(v_cerrada, 'DD/MM/YYYY');
  end if;
  return new;
end $$;
drop trigger if exists asientos_cerrados on public.asientos;
create trigger asientos_cerrados before insert or update on public.asientos for each row execute function public._proteger_cerrado();

-- 6. La apertura del ejercicio siguiente: el primer asiento tras el cierre, y le da la vuelta al de cierre
create or replace function public.comprobar_apertura(p_empresa smallint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_fecha date := public._fecha_cerrada(p_empresa); v_cierre bigint; v_apertura public.asientos; v_primero public.asientos; v_cuentas text;
begin
  if not (public.es_profesora() or public.mi_empresa() = p_empresa) then raise exception 'No puedes consultar la contabilidad de otra empresa' using errcode = '42501'; end if;
  if v_fecha is null then return null; end if;
  select id into v_cierre from public.asientos where empresa_id = p_empresa and anulado_en is null and tipo = 'cierre' and fecha = v_fecha order by num desc limit 1;
  select * into v_apertura from public.asientos where empresa_id = p_empresa and anulado_en is null and tipo = 'apertura' and fecha > v_fecha order by fecha, num limit 1;
  if v_apertura.id is null then
    return jsonb_build_object('ok', false, 'texto', format('Falta el asiento de apertura del nuevo ejercicio, con fecha posterior al %s', to_char(v_fecha, 'DD/MM/YYYY')));
  end if;
  select * into v_primero from public.asientos where empresa_id = p_empresa and anulado_en is null and fecha > v_fecha order by fecha, num limit 1;
  -- Cada cuenta tiene que quedar con el saldo que tenía antes del cierre: apertura = cierre al revés
  select string_agg(x.cuenta, ', ' order by x.cuenta) into v_cuentas from (
    select l.cuenta, sum(case l.lado when 'debe' then l.importe else -l.importe end) s from public.apuntes l where l.asiento_id in (v_cierre, v_apertura.id) group by l.cuenta
  ) x where x.s <> 0;
  if v_cuentas is not null then
    return jsonb_build_object('ok', false, 'asiento', v_apertura.num, 'texto', format('La apertura (asiento %s) no reabre lo mismo que cerró el cierre. Revisa: %s', v_apertura.num, left(v_cuentas, 200)));
  end if;
  if v_primero.id <> v_apertura.id then
    return jsonb_build_object('ok', false, 'asiento', v_apertura.num, 'texto', format('La apertura (asiento %s) es correcta, pero tiene que ser el primer asiento del ejercicio, y antes va el %s', v_apertura.num, v_primero.num));
  end if;
  return jsonb_build_object('ok', true, 'asiento', v_apertura.num, 'texto', format('La apertura (asiento %s) reabre las cuentas con los saldos del cierre', v_apertura.num));
end $$;

-- 7. Permisos
alter table public.saldos_iniciales enable row level security;
alter table public.ejercicios_cerrados enable row level security;
revoke all on public.saldos_iniciales, public.ejercicios_cerrados from public, anon, authenticated, service_role;
grant select on public.saldos_iniciales, public.ejercicios_cerrados to authenticated;
drop policy if exists saldos_iniciales_propios on public.saldos_iniciales;
drop policy if exists ejercicios_cerrados_propios on public.ejercicios_cerrados;
create policy saldos_iniciales_propios on public.saldos_iniciales for select to authenticated using (public.es_profesora() or empresa_id = public.mi_empresa());
create policy ejercicios_cerrados_propios on public.ejercicios_cerrados for select to authenticated using (public.es_profesora() or empresa_id = public.mi_empresa());
revoke execute on function public._fecha_cerrada(smallint), public._usa_saldo_inicial(smallint,date), public._saldos_a(smallint,date), public.comprobar_cierre(smallint,date), public.cerrar_ejercicio(smallint,date), public.reabrir_ejercicio(smallint), public._proteger_cerrado(), public.comprobar_apertura(smallint) from public, anon, authenticated, service_role;
grant execute on function public.comprobar_cierre(smallint,date), public.cerrar_ejercicio(smallint,date), public.reabrir_ejercicio(smallint), public.comprobar_apertura(smallint) to authenticated;
notify pgrst, 'reload schema';
