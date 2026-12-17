-- Rutas v2: ruta generada y editable, puntos de encuentro, comparación de dos rutas
-- (dónde se baja el pasajero), mensaje corto al pedir, calificación privada y suspensión.

-- ---------------------------------------------------------------------------
-- Suspensión de miembros (la decide el admin del lugar)
-- ---------------------------------------------------------------------------
alter table public.workplace_members add column suspended_at timestamptz;

create or replace function public.is_active_member(wp uuid, uid uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workplace_members
    where workplace_id = wp and user_id = uid and status = 'approved' and suspended_at is null
  )
$$;

create or replace function public.is_member(wp uuid)
returns boolean language sql stable security definer
set search_path = public
as $$ select public.is_active_member(wp, auth.uid()) $$;

create or replace function public.is_admin(wp uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workplace_members
    where workplace_id = wp and user_id = auth.uid() and status = 'approved'
      and suspended_at is null and role = 'admin'
  )
$$;

create or replace function public.shares_workplace(other uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workplace_members a
    join public.workplace_members b using (workplace_id)
    where a.user_id = auth.uid() and a.status = 'approved' and a.suspended_at is null
      and b.user_id = other and b.status = 'approved'
  )
$$;

create or replace function public.suspend_member(p_workplace uuid, p_user uuid, p_suspend boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
declare uid uuid := public.require_user();
begin
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador puede suspender' using errcode = '42501';
  end if;
  if p_user = uid then
    raise exception 'No puedes suspenderte a ti' using errcode = '22023';
  end if;
  update public.workplace_members
  set suspended_at = case when p_suspend then now() end
  where workplace_id = p_workplace and user_id = p_user;
end $$;

-- ---------------------------------------------------------------------------
-- Rutas: puntos de encuentro, máximo por persona y línea oculta a los demás
-- ---------------------------------------------------------------------------
-- Rutas guardadas por conductor en cada lugar. Las pausadas también cuentan.
create or replace function public.max_routes_per_driver() returns integer
language sql immutable as $$ select 5 $$;

-- Lista de 0 a 5 puntos: [{"label": "Puerta principal", "lng": -99.1, "lat": 19.4}]
create or replace function public.valid_meeting_points(p jsonb)
returns boolean language sql immutable
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 5
     and not exists (
       select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e -> 'label') is distinct from 'string'
          or char_length(e ->> 'label') not between 1 and 40
          or jsonb_typeof(e -> 'lng') is distinct from 'number'
          or jsonb_typeof(e -> 'lat') is distinct from 'number'
          or (e ->> 'lng')::float8 not between -180 and 180
          or (e ->> 'lat')::float8 not between -90 and 90
     )
$$;

alter table public.routes
  add column meeting_points jsonb not null default '[]'::jsonb
  check (public.valid_meeting_points(meeting_points));

create or replace function public.enforce_route_limit()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from public.routes
      where driver_id = new.driver_id and workplace_id = new.workplace_id) >= public.max_routes_per_driver() then
    raise exception 'Puedes guardar hasta % rutas; borra una para agregar otra', public.max_routes_per_driver()
      using errcode = '54000';
  end if;
  return new;
end $$;

create trigger routes_limit before insert on public.routes
  for each row execute function public.enforce_route_limit();

-- La línea completa de la ruta solo la lee su dueño (por my_routes). Los demás ven lo básico.
revoke select on public.routes from authenticated;
grant select (id, workplace_id, driver_id, direction, depart_time, days, seats, max_wait_min,
              zone_label, active, created_at, meeting_points)
  on public.routes to authenticated;

drop policy routes_select on public.routes;
create policy routes_select on public.routes for select to authenticated
  using (driver_id = auth.uid()
         or (public.is_member(workplace_id)
             and public.is_active_member(workplace_id, driver_id)
             and not public.is_blocked(auth.uid(), driver_id)));

-- ---------------------------------------------------------------------------
-- Comparar dos rutas
-- ---------------------------------------------------------------------------
-- Deja la línea empezando en el lugar de trabajo (la voltea si hace falta).
create or replace function public.from_site(p_line extensions.geography, p_site extensions.geography)
returns extensions.geography language sql immutable
set search_path = public, extensions
as $$
  select case
    when st_distance(st_startpoint(p_line::geometry)::geography, p_site)
       > st_distance(st_endpoint(p_line::geometry)::geography, p_site)
    then st_reverse(p_line::geometry)::geography
    else p_line
  end
$$;

-- Recorre la ruta del pasajero desde el sitio, cada ~50 m, mientras siga a <= p_tol metros
-- de la ruta del conductor. El último punto compartido es donde se separan: ahí se baja.
create or replace function public.route_overlap(
  p_driver extensions.geography, p_rider extensions.geography, p_tol double precision
)
returns table (shared_m double precision, total_m double precision, split_lng double precision, split_lat double precision)
language plpgsql immutable
set search_path = public, extensions
as $$
declare
  g geometry := p_rider::geometry;
  len double precision := st_length(p_rider);
  n integer := greatest(2, least(400, ceil(st_length(p_rider) / 50)::integer));
  last_ok integer := -1;
  pt geometry;
begin
  for i in 0..n loop
    pt := st_lineinterpolatepoint(g, i::float8 / n);
    exit when not st_dwithin(pt::geography, p_driver, p_tol);
    last_ok := i;
  end loop;
  pt := st_lineinterpolatepoint(g, greatest(last_ok, 0)::float8 / n);
  shared_m := case when last_ok < 0 then 0 else len * last_ok / n end;
  total_m := len;
  split_lng := st_x(pt);
  split_lat := st_y(pt);
  return next;
end $$;

-- ---------------------------------------------------------------------------
-- Emparejamiento v2
-- ---------------------------------------------------------------------------
-- Con p_rider_path (la ruta del pasajero del sitio a su destino, en EWKT), el punto de bajada
-- es donde las dos rutas dejan de ir juntas, y "te falta" se mide sobre la ruta del pasajero.
-- Si el destino queda a pie de la ruta del conductor y eso es mejor, se usa el punto más cercano.
-- Sin p_rider_path se usa solo la distancia del destino a la ruta (como antes).
drop function public.match_routes(uuid, public.ride_direction, date, time, integer,
                                  double precision, double precision, integer);

create or replace function public.match_routes(
  p_workplace uuid,
  p_direction public.ride_direction,
  p_date date,
  p_time time,
  p_margin_min integer,
  p_lng double precision,
  p_lat double precision,
  p_max_walk_m integer,
  p_rider_path text default null,
  p_tolerance_m integer default 200
)
returns table (
  route_id uuid,
  driver_id uuid,
  driver_name text,
  depart_time time,
  max_wait_min smallint,
  zone_label text,
  meeting_points jsonb,
  seats_left integer,
  distance_m integer,
  shared_m integer,
  remaining_m integer,
  match_kind text,
  dropoff_lng double precision,
  dropoff_lat double precision
)
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  uid uuid := public.require_user();
  dest geography;
  site geography;
  rider_line geography;
  full_m double precision;
  rider_min integer := extract(hour from p_time) * 60 + extract(minute from p_time);
begin
  if not public.is_member(p_workplace) then
    raise exception 'No eres miembro de este lugar' using errcode = '42501';
  end if;
  if p_margin_min not between 0 and 120 or p_max_walk_m not between 0 and 5000
     or p_tolerance_m not between 25 and 1000 then
    raise exception 'Parámetros fuera de rango' using errcode = '22023';
  end if;

  dest := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  select w.location into site from public.workplaces w where w.id = p_workplace;

  if p_rider_path is not null then
    rider_line := st_geomfromewkt(p_rider_path)::geography;
    if geometrytype(rider_line::geometry) <> 'LINESTRING' or st_npoints(rider_line::geometry) > 1000 then
      raise exception 'La ruta del pasajero no es válida' using errcode = '22023';
    end if;
    rider_line := public.from_site(rider_line, site);
    full_m := st_length(rider_line);
  else
    full_m := st_distance(site, dest);
  end if;

  return query
  with candidates as (
    select
      r.*,
      public.from_site(r.path, site) as line,
      st_distance(r.path, dest) as dist,
      (extract(hour from r.depart_time) * 60 + extract(minute from r.depart_time))::integer as drv_min,
      public.seats_left(r.id, p_date) as free
    from public.routes r
    where r.workplace_id = p_workplace
      and r.active
      and r.direction = p_direction
      and r.driver_id <> uid
      and extract(isodow from p_date)::smallint = any (r.days)
      and public.is_active_member(p_workplace, r.driver_id)
      and not public.is_blocked(uid, r.driver_id)
  ),
  timed as (
    select c.* from candidates c
    where rider_min - p_margin_min <= c.drv_min + c.max_wait_min
      and rider_min + p_margin_min >= c.drv_min
      and c.free > 0
  ),
  compared as (
    select t.*, o.shared_m as ov_shared, o.split_lng, o.split_lat,
           st_closestpoint(t.line::geometry, dest::geometry) as near_pt
    from timed t
    left join lateral (
      select * from public.route_overlap(t.line, rider_line, p_tolerance_m)
      where rider_line is not null
    ) o on true
  ),
  chosen as (
    select c.*,
      case
        when c.ov_shared is null or (c.dist <= p_max_walk_m and c.dist < full_m - c.ov_shared)
          then 'nearest' else 'split'
      end as how
    from compared c
  ),
  scored as (
    select ch.*,
      case when ch.how = 'nearest' then ch.dist else full_m - ch.ov_shared end as left_m,
      case when ch.how = 'nearest' then st_x(ch.near_pt) else ch.split_lng end as d_lng,
      case when ch.how = 'nearest' then st_y(ch.near_pt) else ch.split_lat end as d_lat
    from chosen ch
  ),
  kinded as (
    select s.*,
      case
        when s.left_m <= p_max_walk_m then 'near'
        when s.left_m <= full_m / 2 then 'closer'
      end as kind
    from scored s
  )
  select
    k.id, k.driver_id, p.display_name, k.depart_time, k.max_wait_min, k.zone_label, k.meeting_points,
    k.free, round(k.dist)::integer, round(coalesce(k.ov_shared, full_m - k.left_m))::integer,
    round(k.left_m)::integer, k.kind,
    round(k.d_lng::numeric, 5)::float8, round(k.d_lat::numeric, 5)::float8
  from kinded k
  join public.profiles p on p.id = k.driver_id
  where k.kind is not null
  order by (k.kind = 'closer'), k.left_m, k.depart_time;
end $$;

-- ---------------------------------------------------------------------------
-- Solicitudes v2: punto de bajada, punto de encuentro y mensaje corto
-- ---------------------------------------------------------------------------
alter table public.ride_requests
  add column dropoff_point extensions.geography(Point, 4326),
  add column meeting_label text check (char_length(meeting_label) <= 40),
  add column message text check (char_length(message) <= 280);

drop function public.request_ride(uuid, date[], double precision, double precision, text);

-- p_lng/p_lat: destino del pasajero (se guarda redondeado por zona).
-- p_dropoff_*: dónde se baja o lo recogen (el que propone la app o el que él movió).
create or replace function public.request_ride(
  p_route uuid,
  p_dates date[],
  p_lng double precision,
  p_lat double precision,
  p_zone_label text default '',
  p_dropoff_lng double precision default null,
  p_dropoff_lat double precision default null,
  p_meeting_label text default null,
  p_message text default null
)
returns setof public.ride_requests
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  uid uuid := public.require_user();
  r public.routes;
  d date;
  drop_pt geography;
begin
  select * into r from public.routes where id = p_route and active;
  if not found or not public.is_member(r.workplace_id)
     or not public.is_active_member(r.workplace_id, r.driver_id)
     or public.is_blocked(uid, r.driver_id) then
    raise exception 'Ruta no disponible' using errcode = 'P0002';
  end if;
  if r.driver_id = uid then
    raise exception 'No puedes pedir lugar en tu propia ruta' using errcode = '22023';
  end if;
  if cardinality(p_dates) is null or cardinality(p_dates) = 0 or cardinality(p_dates) > 14 then
    raise exception 'Elige de 1 a 14 fechas' using errcode = '22023';
  end if;
  if p_meeting_label is not null and not exists (
    select 1 from jsonb_array_elements(r.meeting_points) e where e ->> 'label' = p_meeting_label
  ) then
    raise exception 'Ese punto de encuentro no es de esta ruta' using errcode = '22023';
  end if;
  if p_dropoff_lng is not null and p_dropoff_lat is not null then
    drop_pt := st_setsrid(st_makepoint(round(p_dropoff_lng::numeric, 4)::float8,
                                       round(p_dropoff_lat::numeric, 4)::float8), 4326)::geography;
    if st_distance(drop_pt, r.path) > 1500 then
      raise exception 'El punto de bajada queda muy lejos de la ruta' using errcode = '22023';
    end if;
  end if;

  foreach d in array p_dates loop
    if d < current_date then
      raise exception 'La fecha % ya pasó', d using errcode = '22023';
    end if;
    if not (extract(isodow from d)::smallint = any (r.days)) then
      raise exception 'La ruta no sale el %', d using errcode = '22023';
    end if;
    if public.seats_left(r.id, d) <= 0 then
      raise exception 'Ya no hay lugares el %', d using errcode = '22023';
    end if;
    return query
      insert into public.ride_requests
        (route_id, rider_id, ride_date, approx_point, zone_label, dropoff_point, meeting_label, message)
      values (
        r.id, uid, d,
        public.zone_point(st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
        left(coalesce(p_zone_label, ''), 80),
        drop_pt,
        p_meeting_label,
        nullif(left(trim(coalesce(p_message, '')), 280), '')
      )
      returning *;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Calificación privada después del viaje
-- ---------------------------------------------------------------------------
create table public.ride_feedback (
  request_id uuid not null references public.ride_requests (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  about_id uuid not null references auth.users (id) on delete cascade,
  workplace_id uuid not null references public.workplaces (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  primary key (request_id, author_id)
);
create index on public.ride_feedback (workplace_id, about_id);

alter table public.ride_feedback enable row level security;
create policy feedback_select on public.ride_feedback for select to authenticated
  using (author_id = auth.uid() or public.is_admin(workplace_id));
revoke insert, update, delete on public.ride_feedback from authenticated;

-- Cada uno califica al otro una vez, el día del viaje o después. Marca el viaje como hecho.
create or replace function public.leave_feedback(p_request uuid, p_rating integer, p_comment text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := public.require_user();
  q public.ride_requests;
  r public.routes;
  other uuid;
begin
  select * into q from public.ride_requests where id = p_request;
  select * into r from public.routes where id = q.route_id;
  if q.id is null or uid not in (q.rider_id, r.driver_id) then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if q.status not in ('accepted', 'completed') or q.ride_date > current_date then
    raise exception 'Solo puedes calificar un viaje aceptado, el día del viaje o después' using errcode = '22023';
  end if;
  other := case when uid = q.rider_id then r.driver_id else q.rider_id end;

  insert into public.ride_feedback (request_id, author_id, about_id, workplace_id, rating, comment)
  values (q.id, uid, other, r.workplace_id, p_rating, nullif(left(trim(coalesce(p_comment, '')), 500), ''));

  update public.ride_requests set status = 'completed' where id = q.id and status = 'accepted';
end $$;

-- Resumen por persona para el administrador: calificaciones recibidas, bajas y reportes.
create or replace function public.member_feedback_summary(p_workplace uuid)
returns table (
  user_id uuid,
  display_name text,
  role public.member_role,
  suspended boolean,
  ratings integer,
  avg_rating numeric,
  low_ratings integer,
  reports integer
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.require_user();
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador ve las calificaciones' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, m.role, m.suspended_at is not null,
           count(f.rating)::integer,
           round(avg(f.rating), 1),
           count(*) filter (where f.rating <= 2)::integer,
           (select count(*)::integer from public.reports x
            where x.workplace_id = p_workplace and x.reported_id = m.user_id)
    from public.workplace_members m
    left join public.profiles p on p.id = m.user_id
    left join public.ride_feedback f on f.workplace_id = p_workplace and f.about_id = m.user_id
    where m.workplace_id = p_workplace and m.status = 'approved'
    group by m.user_id, p.display_name, m.role, m.suspended_at
    order by count(*) filter (where f.rating <= 2) desc, p.display_name;
end $$;

-- Comentarios recibidos por una persona (solo admin).
create or replace function public.member_feedback(p_workplace uuid, p_user uuid)
returns table (rating smallint, comment text, created_at timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.require_user();
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador ve las calificaciones' using errcode = '42501';
  end if;
  return query
    select f.rating, f.comment, f.created_at from public.ride_feedback f
    where f.workplace_id = p_workplace and f.about_id = p_user
    order by f.created_at desc limit 50;
end $$;

-- ---------------------------------------------------------------------------
-- Funciones de lectura actualizadas
-- ---------------------------------------------------------------------------
drop function public.my_workplaces();
create or replace function public.my_workplaces()
returns table (
  id uuid, name text, lng double precision, lat double precision,
  role public.member_role, status public.member_status, suspended boolean,
  access_mode public.access_mode, allowed_domain text, join_code text
)
language sql stable security definer
set search_path = public, extensions
as $$
  select w.id, w.name, st_x(w.location::geometry), st_y(w.location::geometry),
         m.role, m.status, m.suspended_at is not null, w.access_mode, w.allowed_domain,
         case when m.role = 'admin' and m.status = 'approved' then w.join_code end
  from public.workplace_members m
  join public.workplaces w on w.id = m.workplace_id
  where m.user_id = auth.uid()
  order by w.name
$$;

drop function public.my_routes(uuid);
create or replace function public.my_routes(p_workplace uuid)
returns table (
  id uuid, direction public.ride_direction, depart_time time, days smallint[], seats smallint,
  max_wait_min smallint, zone_label text, active boolean, meeting_points jsonb, path_geojson json
)
language sql stable security definer
set search_path = public, extensions
as $$
  select r.id, r.direction, r.depart_time, r.days, r.seats, r.max_wait_min, r.zone_label, r.active,
         r.meeting_points, st_asgeojson(r.path)::json
  from public.routes r
  where r.driver_id = auth.uid() and r.workplace_id = p_workplace
  order by r.direction, r.depart_time
$$;

drop function public.my_requests();
create or replace function public.my_requests()
returns table (
  id uuid, my_role text, route_id uuid, workplace_id uuid, ride_date date,
  status public.request_status, direction public.ride_direction, depart_time time,
  max_wait_min smallint, route_zone text, rider_zone text, other_user_id uuid, other_name text,
  meeting_label text, message text, dropoff_lng double precision, dropoff_lat double precision,
  i_rated boolean
)
language sql stable security definer
set search_path = public, extensions
as $$
  select q.id,
         case when q.rider_id = auth.uid() then 'rider' else 'driver' end,
         r.id, r.workplace_id, q.ride_date, q.status, r.direction, r.depart_time, r.max_wait_min,
         r.zone_label, q.zone_label,
         case when q.rider_id = auth.uid() then r.driver_id else q.rider_id end,
         p.display_name,
         q.meeting_label, q.message,
         st_x(q.dropoff_point::geometry), st_y(q.dropoff_point::geometry),
         exists (select 1 from public.ride_feedback f where f.request_id = q.id and f.author_id = auth.uid())
  from public.ride_requests q
  join public.routes r on r.id = q.route_id
  left join public.profiles p
    on p.id = case when q.rider_id = auth.uid() then r.driver_id else q.rider_id end
  where (q.rider_id = auth.uid() or r.driver_id = auth.uid())
    and q.ride_date >= current_date - 7
    and not public.is_blocked(q.rider_id, r.driver_id)
  order by q.ride_date, r.depart_time
$$;
