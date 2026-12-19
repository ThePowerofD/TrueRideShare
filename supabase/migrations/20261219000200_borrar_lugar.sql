-- Borrar un lugar de trabajo: solo su administrador, y escribiendo el nombre exacto para confirmar.
-- Se borran con él sus miembros, rutas, solicitudes, reportes y calificaciones (on delete cascade).

-- Lo que se perdería, para mostrarlo antes de confirmar.
create or replace function public.workplace_delete_preview(p_workplace uuid)
returns table (members integer, routes integer, open_requests integer)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.require_user();
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador puede borrar este lugar' using errcode = '42501';
  end if;
  return query select
    (select count(*)::integer from public.workplace_members where workplace_id = p_workplace),
    (select count(*)::integer from public.routes where workplace_id = p_workplace),
    (select count(*)::integer from public.ride_requests q join public.routes r on r.id = q.route_id
      where r.workplace_id = p_workplace and q.status in ('pending', 'accepted') and q.ride_date >= current_date);
end $$;

create or replace function public.delete_workplace(p_workplace uuid, p_confirm_name text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  wp public.workplaces;
begin
  perform public.require_user();
  select * into wp from public.workplaces where id = p_workplace for update;
  if not found or not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador puede borrar este lugar' using errcode = '42501';
  end if;
  if lower(trim(coalesce(p_confirm_name, ''))) <> lower(trim(wp.name)) then
    raise exception 'Escribe el nombre del lugar tal como aparece para confirmar' using errcode = '22023';
  end if;
  delete from public.workplaces where id = p_workplace;
end $$;

revoke execute on function public.delete_workplace(uuid, text) from public, anon;
revoke execute on function public.workplace_delete_preview(uuid) from public, anon;
grant execute on function public.delete_workplace(uuid, text) to authenticated;
grant execute on function public.workplace_delete_preview(uuid) to authenticated;
