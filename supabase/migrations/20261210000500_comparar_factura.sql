-- Compara el asiento vinculado al diario con la factura aceptada. Solo avisa: no bloquea nada (decisión 61)
create or replace function public.comparar_con_factura(p_id bigint, p_lado text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.facturas; v_asiento bigint; v_iva_cta text; v_ret_cta text; v_lado_base text;
  v_iva numeric; v_base numeric; v_ret numeric; r jsonb := '[]'::jsonb;
begin
  if not public.es_parte_pedido(p_id) then raise exception 'Este pedido no es de tu empresa' using errcode = '42501'; end if;
  if p_lado not in ('comprador','vendedor') then raise exception 'Lado desconocido'; end if;
  -- Cada grupo ve solo su contabilidad: la del otro lado solo la ve la profesora
  if not public.es_profesora() and public.mi_empresa() is distinct from (select case p_lado when 'comprador' then comprador_id else vendedor_id end from public.pedidos where id = p_id) then
    raise exception 'Solo ves la comparación de tu propia contabilidad' using errcode = '42501';
  end if;
  select asiento_id into v_asiento from public.registros_contables where pedido_id = p_id and lado = p_lado and paso = 'diario';
  if v_asiento is null then return null; end if;
  select * into f from public.facturas where pedido_id = p_id and estado = 'aceptada' order by version desc limit 1;
  if not found then return null; end if;
  -- Quien compra: la base va al debe, con el IVA soportado (472) y la retención en el haber (4751).
  -- Quien vende: la base va al haber, con el IVA repercutido (477) y la retención en el debe (473)
  if p_lado = 'comprador' then v_iva_cta := '472'; v_ret_cta := '4751'; v_lado_base := 'debe';
  else v_iva_cta := '477'; v_ret_cta := '473'; v_lado_base := 'haber'; end if;
  select coalesce(sum(importe) filter (where cuenta like v_iva_cta || '%' and lado = v_lado_base), 0),
         coalesce(sum(importe) filter (where cuenta not like v_iva_cta || '%' and lado = v_lado_base), 0),
         coalesce(sum(importe) filter (where cuenta like v_ret_cta || '%' and lado <> v_lado_base), 0)
    into v_iva, v_base, v_ret
    from public.apuntes where asiento_id = v_asiento;
  if abs(v_base - f.base) > 0.01 then
    r := r || jsonb_build_object('nivel', 'aviso', 'texto', format('La base del asiento (%s) no coincide con la de la factura %s (%s)', public._eur(v_base), f.num, public._eur(f.base)));
  end if;
  if abs(v_iva - f.cuota) > 0.01 then
    r := r || jsonb_build_object('nivel', 'aviso', 'texto', format('El IVA en la %s (%s) no coincide con la cuota de la factura (%s)', v_iva_cta, public._eur(v_iva), public._eur(f.cuota)));
  end if;
  if abs(v_ret - f.retencion_imp) > 0.01 then
    r := r || jsonb_build_object('nivel', 'aviso', 'texto', format('La retención en la %s (%s) no coincide con la de la factura (%s)', v_ret_cta, public._eur(v_ret), public._eur(f.retencion_imp)));
  end if;
  return r;
end $$;

revoke execute on function public.comparar_con_factura(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.comparar_con_factura(bigint, text) to authenticated;
