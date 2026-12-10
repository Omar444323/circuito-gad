-- Pestañas fijadas del menú. Son de cada persona, aunque entre con la cuenta del grupo, y la siguen a cualquier ordenador
create table if not exists public.pestanas_fijadas (
  perfil_id uuid primary key references public.perfiles(id) on delete cascade,
  rutas text[] not null default '{}'
);

create or replace function public.fijar_pestanas(p_rutas text[]) returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if public.es_profesora() then v_id := auth.uid(); else v_id := (public._actor()).id; end if;
  if cardinality(p_rutas) > 30 then raise exception 'Puedes fijar 30 pestañas como máximo'; end if;
  if exists (select 1 from unnest(p_rutas) r where r is null or r !~ '^/[a-z/-]{0,60}$') then raise exception 'Esa pestaña no se puede fijar'; end if;
  insert into public.pestanas_fijadas (perfil_id, rutas) values (v_id, coalesce(p_rutas, '{}')) on conflict (perfil_id) do update set rutas = excluded.rutas;
end $$;

alter table public.pestanas_fijadas enable row level security;
revoke all on public.pestanas_fijadas from public, anon, authenticated, service_role;
grant select on public.pestanas_fijadas to authenticated;
drop policy if exists pestanas_fijadas_propias on public.pestanas_fijadas;
create policy pestanas_fijadas_propias on public.pestanas_fijadas for select to authenticated
  using (perfil_id = auth.uid() or exists (select 1 from public.perfiles p where p.id = perfil_id and p.empresa_id = public.mi_empresa()));
revoke execute on function public.fijar_pestanas(text[]) from public, anon, authenticated, service_role;
grant execute on function public.fijar_pestanas(text[]) to authenticated;
notify pgrst, 'reload schema';
