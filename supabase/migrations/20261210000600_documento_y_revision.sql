-- Normas 3.3 y 3.8: cada asiento lleva su documento justificativo (salvo los internos) y dice quién lo revisó.
-- Ver decisiones 64 y 65 en docs/decisiones.md
alter table public.asientos
  add column if not exists documento text check (documento is null or length(documento) between 1 and 60),
  add column if not exists revisado_id uuid references public.perfiles(id),
  add column if not exists revisado_nombre text,
  add column if not exists revisado_en timestamptz;

-- Asientos internos de liquidación, ajuste, regularización y cierre: no necesitan documento (punto 3.3).
-- La aportación de capital y «Otro» lo admiten, pero no se exige ni se busca en el archivo
create or replace function public._documento_obligatorio(p_tipo text) returns boolean language sql immutable security definer set search_path = '' as $$
  select p_tipo not in ('apertura','amortizacion','existencias','iva','regularizacion','cierre','aportacion','otro')
$$;

-- Números de documento de mi empresa: los del archivo (también los importados) y los justificantes del banco
create or replace function public.documentos_para_asiento() returns table (num text, tipo text, fecha date) language plpgsql stable security definer set search_path = '' as $$
declare v_emp smallint := public.mi_empresa();
begin
  if v_emp is null then return; end if;
  return query
    select distinct on (upper(x.num)) x.num, x.tipo, x.fecha from (
      select d.num, d.tipo, d.fecha from public.archivo_documentos(v_emp) d where d.num is not null
      union all select m.justificante, 'justificante', m.fecha from public.movimientos_banco m where m.empresa_id = v_emp and m.justificante is not null
    ) x order by upper(x.num), x.fecha desc;
end $$;

create or replace function public._revisar_documento(p_tipo text, p_documento text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v text := nullif(trim(coalesce(p_documento, '')), '');
begin
  if not public._documento_obligatorio(p_tipo) then
    return case when v is null and p_tipo = 'otro' then '[{"nivel":"aviso","texto":"Si no es un asiento interno de ajuste, indica el documento que lo justifica"}]'::jsonb else '[]'::jsonb end;
  end if;
  if v is null then return '[{"nivel":"error","texto":"Falta el documento justificativo: escribe su número (factura, nómina, justificante…)"}]'::jsonb; end if;
  -- Una factura corregida sale en el archivo como «F1-0003 v2»: vale con su número
  if not exists (select 1 from public.documentos_para_asiento() d where upper(d.num) = upper(v) or upper(split_part(d.num, ' v', 1)) = upper(v)) then
    return jsonb_build_array(jsonb_build_object('nivel', 'error', 'texto', format('El documento %s no está en el archivo de tu empresa', v)));
  end if;
  return '[]'::jsonb;
end $$;

drop function if exists public.guardar_asiento(bigint, text, date, text, jsonb);
create or replace function public.guardar_asiento(p_id bigint, p_tipo text, p_fecha date, p_concepto text, p_lineas jsonb, p_documento text default null) returns bigint language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._actor(); a public.asientos; v_id bigint; v_avisos jsonb; v_error boolean; v_dif numeric; v_doc text := nullif(trim(coalesce(p_documento, '')), '');
begin
  if not exists (select 1 from public.tipos_asiento where clave = p_tipo) then raise exception 'Elige el tipo de asiento'; end if;
  if p_fecha is null then raise exception 'Indica la fecha'; end if;
  if p_fecha > public.hoy() then raise exception 'La fecha no puede ser posterior a hoy'; end if;
  if length(trim(coalesce(p_concepto, ''))) not between 1 and 200 then raise exception 'Escribe el concepto, con 200 caracteres como máximo'; end if;
  if length(coalesce(v_doc, '')) > 60 then raise exception 'El número de documento admite 60 caracteres como máximo'; end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'Añade al menos una línea'; end if;
  if jsonb_array_length(p_lineas) > 100 then raise exception 'Un asiento admite 100 líneas como máximo'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) as x(cuenta text) where coalesce(x.cuenta, '') !~ '^[1-9][0-9]{0,9}$') then raise exception 'Escribe cada cuenta con su número, por ejemplo 572'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) as x(lado text, importe numeric) where x.importe is null or coalesce(x.lado, '') not in ('debe','haber')) then raise exception 'Cada línea necesita un importe en el debe o en el haber'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) as x(importe numeric) where x.importe < 0) then raise exception 'No uses importes negativos: ponlos en el otro lado'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) as x(importe numeric) where x.importe >= 1000000000) then raise exception 'El importe es demasiado grande'; end if;
  v_avisos := public._revisar_documento(p_tipo, v_doc) || public.revisar_asiento(p_tipo, p_lineas);
  v_error := v_avisos @> '[{"nivel":"error"}]';
  select coalesce(sum(round(x.importe, 2) * case x.lado when 'debe' then 1 else -1 end), 0) into v_dif from jsonb_to_recordset(p_lineas) as x(lado text, importe numeric);
  if p_id is null then
    -- El bloqueo de la empresa evita dos asientos con el mismo número
    perform 1 from public.empresas where id = yo.empresa_id for update;
    insert into public.asientos (empresa_id, num, fecha, tipo, concepto, documento, descuadre, avisos, con_error, elaboro_id, elaboro_nombre)
      values (yo.empresa_id, (select coalesce(max(num), 0) + 1 from public.asientos where empresa_id = yo.empresa_id), p_fecha, p_tipo, trim(p_concepto), v_doc, v_dif, v_avisos, v_error, yo.id, yo.nombre) returning id into v_id;
  else
    select * into a from public.asientos where id = p_id and empresa_id = yo.empresa_id for update;
    if not found then raise exception 'Ese asiento no es de tu empresa' using errcode = '42501'; end if;
    if a.anulado_en is not null then raise exception 'Ese asiento está anulado'; end if;
    -- Un cambio deja el asiento sin revisar: la revisión era de la versión anterior
    update public.asientos set fecha = p_fecha, tipo = p_tipo, concepto = trim(p_concepto), documento = v_doc, descuadre = v_dif, avisos = v_avisos, con_error = v_error, cambio_nombre = yo.nombre, cambiado_en = now(),
      revisado_id = null, revisado_nombre = null, revisado_en = null where id = p_id;
    delete from public.apuntes where asiento_id = p_id;
    v_id := p_id;
  end if;
  insert into public.apuntes (asiento_id, orden, cuenta, nombre, lado, importe)
    select v_id, e.n, e.x->>'cuenta', coalesce(public._nombre_cuenta(e.x->>'cuenta'), 'Cuenta desconocida'), e.x->>'lado', round((e.x->>'importe')::numeric, 2) from jsonb_array_elements(p_lineas) with ordinality as e(x, n);
  return v_id;
end $$;

-- Punto 3.8: lo revisa otra persona del equipo, distinta de quien lo hizo y de quien lo corrigió por última vez
create or replace function public.marcar_asiento_revisado(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := public._actor(); a public.asientos;
begin
  select * into a from public.asientos where id = p_id and empresa_id = yo.empresa_id for update;
  if not found then raise exception 'Ese asiento no es de tu empresa' using errcode = '42501'; end if;
  if a.anulado_en is not null then raise exception 'Ese asiento está anulado'; end if;
  if a.revisado_en is not null then raise exception 'Ese asiento ya está revisado'; end if;
  if lower(yo.nombre) = lower(coalesce(a.cambio_nombre, a.elaboro_nombre)) then raise exception 'Lo tiene que revisar otra persona del equipo, no quien lo escribió'; end if;
  update public.asientos set revisado_id = yo.id, revisado_nombre = yo.nombre, revisado_en = now() where id = p_id;
end $$;

revoke execute on function public._documento_obligatorio(text), public.documentos_para_asiento(), public._revisar_documento(text,text), public.guardar_asiento(bigint,text,date,text,jsonb,text), public.marcar_asiento_revisado(bigint) from public, anon, authenticated, service_role;
grant execute on function public.documentos_para_asiento(), public.guardar_asiento(bigint,text,date,text,jsonb,text), public.marcar_asiento_revisado(bigint) to authenticated;
