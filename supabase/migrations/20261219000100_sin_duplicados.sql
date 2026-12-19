-- Evita duplicados por doble clic (o dos pestañas): cada acción que crea algo se atiende de una en una
-- por persona (pg_advisory_xact_lock) y, si ya existe lo mismo, se regresa lo que ya hay o se explica.

-- Lugar de trabajo: mismo nombre (sin importar mayúsculas) por la misma persona = el mismo lugar.
create or replace function public.create_workplace(
  p_name text, p_lng double precision, p_lat double precision,
  p_access_mode public.access_mode default 'code_approval',
  p_allowed_domain text default null
)
returns public.workplaces
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  uid uuid := public.require_user();
  wp public.workplaces;
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Ponle nombre al lugar' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('create_workplace:' || uid::text, 0));

  select * into wp from public.workplaces
  where created_by = uid and lower(name) = lower(trim(p_name))
  order by created_at limit 1;
  if found then
    return wp;
  end if;

  insert into public.workplaces (name, location, join_code, access_mode, allowed_domain, created_by)
  values (
    trim(p_name),
    public.zone_point(st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
    public.new_join_code(),
    p_access_mode,
    nullif(lower(trim(p_allowed_domain)), ''),
    uid
  )
  returning * into wp;

  insert into public.workplace_members (workplace_id, user_id, role, status)
  values (wp.id, uid, 'admin', 'approved');
  return wp;
end $$;

-- Rutas: se revisan de una en una por conductor; la misma ruta dos veces se rechaza con un mensaje claro.
create or replace function public.enforce_route_limit()
returns trigger language plpgsql security definer
set search_path = public, extensions
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('routes:' || new.driver_id::text, 0));
  if exists (
    select 1 from public.routes
    where driver_id = new.driver_id and workplace_id = new.workplace_id
      and direction = new.direction and depart_time = new.depart_time and days = new.days
      and st_equals(path::geometry, new.path::geometry)
  ) then
    raise exception 'Ya guardaste esta misma ruta' using errcode = '23505';
  end if;
  if (select count(*) from public.routes
      where driver_id = new.driver_id and workplace_id = new.workplace_id) >= public.max_routes_per_driver() then
    raise exception 'Puedes guardar hasta % rutas; borra una para agregar otra', public.max_routes_per_driver()
      using errcode = '54000';
  end if;
  return new;
end $$;

-- Pedir lugar: la misma fecha abierta no se duplica; se regresa la solicitud que ya existe.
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
  existing public.ride_requests;
begin
  -- Un doble clic manda dos llamadas casi juntas: se atienden de una en una por persona y ruta.
  perform pg_advisory_xact_lock(hashtextextended('request_ride:' || uid::text || ':' || p_route::text, 0));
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
    -- Si ya pidió ese día y sigue abierta, se regresa la misma solicitud en vez de fallar o duplicar.
    select * into existing from public.ride_requests
    where route_id = r.id and rider_id = uid and ride_date = d and status in ('pending', 'accepted');
    if found then
      return next existing;
      continue;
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


-- Calificar dos veces: mensaje claro en vez del error de llave primaria.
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

  begin
    insert into public.ride_feedback (request_id, author_id, about_id, workplace_id, rating, comment)
    values (q.id, uid, other, r.workplace_id, p_rating, nullif(left(trim(coalesce(p_comment, '')), 500), ''));
  exception when unique_violation then
    raise exception 'Ya calificaste este viaje' using errcode = '23505';
  end;

  update public.ride_requests set status = 'completed' where id = q.id and status = 'accepted';
end $$;

