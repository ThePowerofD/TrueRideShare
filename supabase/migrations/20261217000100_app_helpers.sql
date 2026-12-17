-- Funciones de lectura para las pantallas de la app.
-- Devuelven coordenadas como números (no como geografía binaria) y juntan datos
-- que la app necesita sin abrir más las reglas RLS.

-- Mis lugares de trabajo, con su ubicación aproximada. El código solo lo ve el admin.
create or replace function public.my_workplaces()
returns table (
  id uuid,
  name text,
  lng double precision,
  lat double precision,
  role public.member_role,
  status public.member_status,
  access_mode public.access_mode,
  allowed_domain text,
  join_code text
)
language sql stable security definer
set search_path = public, extensions
as $$
  select w.id, w.name, st_x(w.location::geometry), st_y(w.location::geometry),
         m.role, m.status, w.access_mode, w.allowed_domain,
         case when m.role = 'admin' and m.status = 'approved' then w.join_code end
  from public.workplace_members m
  join public.workplaces w on w.id = m.workplace_id
  where m.user_id = auth.uid()
  order by w.name
$$;

-- Personas esperando aprobación (solo para el admin del lugar).
create or replace function public.pending_members(p_workplace uuid)
returns table (user_id uuid, display_name text, requested_at timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.require_user();
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador ve las solicitudes de entrada' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, m.created_at
    from public.workplace_members m
    left join public.profiles p on p.id = m.user_id
    where m.workplace_id = p_workplace and m.status = 'pending'
    order by m.created_at;
end $$;

-- Mis rutas como conductor, con la línea en GeoJSON para dibujarla.
create or replace function public.my_routes(p_workplace uuid)
returns table (
  id uuid,
  direction public.ride_direction,
  depart_time time,
  days smallint[],
  seats smallint,
  max_wait_min smallint,
  zone_label text,
  active boolean,
  path_geojson json
)
language sql stable security definer
set search_path = public, extensions
as $$
  select r.id, r.direction, r.depart_time, r.days, r.seats, r.max_wait_min, r.zone_label, r.active,
         st_asgeojson(r.path)::json
  from public.routes r
  where r.driver_id = auth.uid() and r.workplace_id = p_workplace
  order by r.direction, r.depart_time
$$;

-- Mis solicitudes, como pasajero y como conductor, con el nombre de la otra persona.
create or replace function public.my_requests()
returns table (
  id uuid,
  my_role text,
  route_id uuid,
  workplace_id uuid,
  ride_date date,
  status public.request_status,
  direction public.ride_direction,
  depart_time time,
  max_wait_min smallint,
  route_zone text,
  rider_zone text,
  other_user_id uuid,
  other_name text
)
language sql stable security definer
set search_path = public
as $$
  select q.id,
         case when q.rider_id = auth.uid() then 'rider' else 'driver' end,
         r.id, r.workplace_id, q.ride_date, q.status, r.direction, r.depart_time, r.max_wait_min,
         r.zone_label, q.zone_label,
         case when q.rider_id = auth.uid() then r.driver_id else q.rider_id end,
         p.display_name
  from public.ride_requests q
  join public.routes r on r.id = q.route_id
  left join public.profiles p
    on p.id = case when q.rider_id = auth.uid() then r.driver_id else q.rider_id end
  where (q.rider_id = auth.uid() or r.driver_id = auth.uid())
    and q.ride_date >= current_date - 7
    and not public.is_blocked(q.rider_id, r.driver_id)
  order by q.ride_date, r.depart_time
$$;
