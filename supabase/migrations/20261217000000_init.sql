-- True Ride Share: esquema inicial.
-- Postgres + PostGIS en Supabase. Cada fila lleva workplace_id (directo o por su ruta)
-- y las reglas RLS separan un lugar de trabajo de otro.
-- Reglas que no se rompen:
--   * El WhatsApp solo sale por get_contact() si hay una solicitud aceptada entre las dos personas.
--   * Nunca se guarda el domicilio exacto: rutas como líneas aproximadas y puntos redondeados por zona.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.access_mode as enum ('code_approval', 'email_domain');
create type public.member_role as enum ('admin', 'member');
create type public.member_status as enum ('pending', 'approved');
create type public.ride_direction as enum ('to_work', 'from_work');
create type public.request_status as enum ('pending', 'accepted', 'rejected', 'cancelled', 'completed');

-- Tamaño de la rejilla para redondear puntos (~500 m). Así nunca queda un domicilio exacto.
create or replace function public.zone_point(p extensions.geography)
returns extensions.geography
language sql immutable
set search_path = public, extensions
as $$
  select extensions.st_snaptogrid(p::extensions.geometry, 0.005)::extensions.geography
$$;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table public.workplaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  location extensions.geography(Point, 4326) not null,
  join_code text not null unique,
  access_mode public.access_mode not null default 'code_approval',
  allowed_domain text check (allowed_domain is null or allowed_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint domain_required check (access_mode <> 'email_domain' or allowed_domain is not null)
);

create table public.workplace_members (
  workplace_id uuid not null references public.workplaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'member',
  status public.member_status not null default 'pending',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (workplace_id, user_id)
);
create index on public.workplace_members (user_id);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_url text,
  usual_shift text check (char_length(usual_shift) <= 60),
  updated_at timestamptz not null default now()
);

-- El WhatsApp vive aparte: solo su dueño lo lee directo; los demás, por get_contact().
create table public.profile_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  whatsapp text check (whatsapp is null or whatsapp ~ '^\+?[0-9 ]{8,20}$'),
  updated_at timestamptz not null default now()
);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  workplace_id uuid not null references public.workplaces (id) on delete cascade,
  driver_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  direction public.ride_direction not null,
  depart_time time not null,
  days smallint[] not null check (days <@ array[1,2,3,4,5,6,7]::smallint[] and cardinality(days) > 0),
  seats smallint not null check (seats between 1 and 8),
  max_wait_min smallint not null default 10 check (max_wait_min between 0 and 120),
  path extensions.geography(LineString, 4326) not null,
  zone_label text not null default '' check (char_length(zone_label) <= 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.routes (workplace_id, direction) where active;
create index on public.routes using gist (path);

create table public.ride_requests (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes (id) on delete cascade,
  rider_id uuid not null references auth.users (id) on delete cascade,
  ride_date date not null,
  approx_point extensions.geography(Point, 4326) not null,
  zone_label text not null default '' check (char_length(zone_label) <= 80),
  status public.request_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ride_requests_one_open
  on public.ride_requests (route_id, rider_id, ride_date)
  where status in ('pending', 'accepted');
create index on public.ride_requests (rider_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  workplace_id uuid not null references public.workplaces (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 500),
  block boolean not null default false,
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
create index on public.reports (reporter_id, reported_id) where block;

-- ---------------------------------------------------------------------------
-- Ayudantes (security definer para que las reglas RLS no se llamen en círculo)
-- ---------------------------------------------------------------------------
create or replace function public.require_user()
returns uuid language plpgsql stable
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '28000';
  end if;
  return uid;
end $$;

create or replace function public.is_member(wp uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workplace_members
    where workplace_id = wp and user_id = auth.uid() and status = 'approved'
  )
$$;

create or replace function public.is_admin(wp uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workplace_members
    where workplace_id = wp and user_id = auth.uid() and status = 'approved' and role = 'admin'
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
    where a.user_id = auth.uid() and a.status = 'approved'
      and b.user_id = other and b.status = 'approved'
  )
$$;

-- Un bloqueo de cualquiera de los dos oculta a ambos.
create or replace function public.is_blocked(a uuid, b uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.reports
    where block and ((reporter_id = a and reported_id = b) or (reporter_id = b and reported_id = a))
  )
$$;

-- ---------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1), ''), 60)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger profile_contacts_touch before update on public.profile_contacts
  for each row execute function public.touch_updated_at();
create trigger ride_requests_touch before update on public.ride_requests
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Lugares de trabajo
-- ---------------------------------------------------------------------------
create or replace function public.new_join_code()
returns text language plpgsql volatile
set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- sin 0/O, 1/I/L
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from public.workplaces where join_code = code);
  end loop;
  return code;
end $$;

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

-- Unirse con el código. Con modo "dominio", entra directo si su correo es del dominio;
-- con modo "código + aprobación", queda pendiente hasta que un administrador lo apruebe.
create or replace function public.join_workplace(p_code text)
returns public.member_status
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := public.require_user();
  wp public.workplaces;
  email_domain text;
  new_status public.member_status;
  existing public.member_status;
begin
  select * into wp from public.workplaces where join_code = upper(trim(p_code));
  if not found then
    raise exception 'Código no válido' using errcode = 'P0002';
  end if;

  select status into existing from public.workplace_members
  where workplace_id = wp.id and user_id = uid;
  if found then
    return existing;
  end if;

  if wp.access_mode = 'email_domain' then
    select lower(split_part(email, '@', 2)) into email_domain from auth.users where id = uid;
    if email_domain is distinct from wp.allowed_domain then
      raise exception 'Este lugar solo acepta correos de su dominio' using errcode = '42501';
    end if;
    new_status := 'approved';
  else
    new_status := 'pending';
  end if;

  insert into public.workplace_members (workplace_id, user_id, role, status)
  values (wp.id, uid, 'member', new_status);
  return new_status;
end $$;

create or replace function public.review_member(p_workplace uuid, p_user uuid, p_approve boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
declare uid uuid := public.require_user();
begin
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador puede aprobar' using errcode = '42501';
  end if;
  if p_approve then
    update public.workplace_members set status = 'approved', invited_by = uid
    where workplace_id = p_workplace and user_id = p_user and status = 'pending';
  else
    delete from public.workplace_members
    where workplace_id = p_workplace and user_id = p_user and status = 'pending';
  end if;
end $$;

create or replace function public.regenerate_join_code(p_workplace uuid)
returns text
language plpgsql security definer
set search_path = public
as $$
declare code text;
begin
  perform public.require_user();
  if not public.is_admin(p_workplace) then
    raise exception 'Solo el administrador puede cambiar el código' using errcode = '42501';
  end if;
  code := public.new_join_code();
  update public.workplaces set join_code = code where id = p_workplace;
  return code;
end $$;

-- ---------------------------------------------------------------------------
-- Emparejamiento
-- ---------------------------------------------------------------------------
-- Asientos que quedan en una ruta para una fecha.
create or replace function public.seats_left(p_route uuid, p_date date)
returns integer language sql stable security definer
set search_path = public
as $$
  select r.seats - (
    select count(*) from public.ride_requests q
    where q.route_id = r.id and q.ride_date = p_date and q.status = 'accepted'
  )::integer
  from public.routes r where r.id = p_route
$$;

-- Busca rutas para un pasajero. Una punta siempre es el lugar de trabajo; se compara la otra
-- punta (p_lng, p_lat) contra la línea de cada ruta.
--   * "near"  (te deja cerca): la línea pasa a <= p_max_walk_m del punto.
--   * "closer" (te acerca): pasa más lejos, pero queda a <= la mitad de la distancia al sitio.
-- La hora del pasajero (± p_margin_min) se cruza con [hora del conductor, hora + espera máxima].
create or replace function public.match_routes(
  p_workplace uuid,
  p_direction public.ride_direction,
  p_date date,
  p_time time,
  p_margin_min integer,
  p_lng double precision,
  p_lat double precision,
  p_max_walk_m integer
)
returns table (
  route_id uuid,
  driver_id uuid,
  driver_name text,
  depart_time time,
  max_wait_min smallint,
  zone_label text,
  seats_left integer,
  distance_m integer,
  match_kind text,
  closest_lng double precision,
  closest_lat double precision
)
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  uid uuid := public.require_user();
  rider_pt geography;
  site_dist double precision;
  rider_min integer := extract(hour from p_time) * 60 + extract(minute from p_time);
begin
  if not public.is_member(p_workplace) then
    raise exception 'No eres miembro de este lugar' using errcode = '42501';
  end if;
  if p_margin_min not between 0 and 120 or p_max_walk_m not between 0 and 5000 then
    raise exception 'Parámetros fuera de rango' using errcode = '22023';
  end if;

  rider_pt := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  select st_distance(w.location, rider_pt) into site_dist from public.workplaces w where w.id = p_workplace;

  return query
  with candidates as (
    select
      r.*,
      st_distance(r.path, rider_pt) as dist,
      (extract(hour from r.depart_time) * 60 + extract(minute from r.depart_time))::integer as drv_min,
      public.seats_left(r.id, p_date) as free
    from public.routes r
    where r.workplace_id = p_workplace
      and r.active
      and r.direction = p_direction
      and r.driver_id <> uid
      and extract(isodow from p_date)::smallint = any (r.days)
      and not public.is_blocked(uid, r.driver_id)
  ),
  scored as (
    select c.*,
      case
        when c.dist <= p_max_walk_m then 'near'
        when c.dist <= site_dist / 2 then 'closer'
      end as kind
    from candidates c
    where rider_min - p_margin_min <= c.drv_min + c.max_wait_min
      and rider_min + p_margin_min >= c.drv_min
      and c.free > 0
  )
  select
    s.id, s.driver_id, p.display_name, s.depart_time, s.max_wait_min, s.zone_label,
    s.free, round(s.dist)::integer, s.kind,
    st_x(public.zone_point(st_closestpoint(s.path::geometry, rider_pt::geometry)::geography)::geometry),
    st_y(public.zone_point(st_closestpoint(s.path::geometry, rider_pt::geometry)::geography)::geometry)
  from scored s
  join public.profiles p on p.id = s.driver_id
  where s.kind is not null
  order by (s.kind = 'closer'), s.dist, s.depart_time;
end $$;

-- ---------------------------------------------------------------------------
-- Solicitudes
-- ---------------------------------------------------------------------------
-- Pide lugar para una o varias fechas. Cada fecha es una solicitud que se acepta aparte.
create or replace function public.request_ride(
  p_route uuid, p_dates date[], p_lng double precision, p_lat double precision, p_zone_label text default ''
)
returns setof public.ride_requests
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  uid uuid := public.require_user();
  r public.routes;
  d date;
begin
  select * into r from public.routes where id = p_route and active;
  if not found or not public.is_member(r.workplace_id) then
    raise exception 'Ruta no disponible' using errcode = 'P0002';
  end if;
  if r.driver_id = uid then
    raise exception 'No puedes pedir lugar en tu propia ruta' using errcode = '22023';
  end if;
  if public.is_blocked(uid, r.driver_id) then
    raise exception 'Ruta no disponible' using errcode = 'P0002';
  end if;
  if cardinality(p_dates) is null or cardinality(p_dates) = 0 or cardinality(p_dates) > 14 then
    raise exception 'Elige de 1 a 14 fechas' using errcode = '22023';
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
      insert into public.ride_requests (route_id, rider_id, ride_date, approx_point, zone_label)
      values (
        r.id, uid, d,
        public.zone_point(st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography),
        left(coalesce(p_zone_label, ''), 80)
      )
      returning *;
  end loop;
end $$;

create or replace function public.respond_request(p_request uuid, p_accept boolean)
returns public.ride_requests
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := public.require_user();
  q public.ride_requests;
  r public.routes;
begin
  select * into q from public.ride_requests where id = p_request for update;
  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  select * into r from public.routes where id = q.route_id for update;
  if r.driver_id <> uid then
    raise exception 'Solo quien maneja puede responder' using errcode = '42501';
  end if;
  if q.status <> 'pending' then
    raise exception 'La solicitud ya no está pendiente' using errcode = '22023';
  end if;
  if p_accept and public.seats_left(r.id, q.ride_date) <= 0 then
    raise exception 'Ya no hay lugares ese día' using errcode = '22023';
  end if;

  update public.ride_requests
  set status = case when p_accept then 'accepted'::public.request_status else 'rejected' end
  where id = p_request
  returning * into q;
  return q;
end $$;

-- Cualquiera de los dos puede cancelar una solicitud pendiente o aceptada.
create or replace function public.cancel_request(p_request uuid)
returns public.ride_requests
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := public.require_user();
  q public.ride_requests;
begin
  update public.ride_requests rr
  set status = 'cancelled'
  from public.routes r
  where rr.id = p_request and r.id = rr.route_id
    and rr.status in ('pending', 'accepted')
    and uid in (rr.rider_id, r.driver_id)
  returning rr.* into q;
  if not found then
    raise exception 'No se puede cancelar esta solicitud' using errcode = '22023';
  end if;
  return q;
end $$;

-- WhatsApp de la otra persona, solo con una solicitud aceptada entre las dos y sin bloqueo.
create or replace function public.get_contact(p_other uuid)
returns text
language plpgsql stable security definer
set search_path = public
as $$
declare uid uuid := public.require_user();
begin
  if public.is_blocked(uid, p_other) then
    return null;
  end if;
  if not exists (
    select 1 from public.ride_requests q
    join public.routes r on r.id = q.route_id
    where q.status = 'accepted'
      and ((q.rider_id = uid and r.driver_id = p_other) or (q.rider_id = p_other and r.driver_id = uid))
  ) then
    return null;
  end if;
  return (select whatsapp from public.profile_contacts where user_id = p_other);
end $$;

-- Borra solicitudes viejas (más de 30 días después de su fecha). Programar con pg_cron:
--   select cron.schedule('purge-old-requests', '0 9 * * *', 'select public.purge_old_requests()');
create or replace function public.purge_old_requests()
returns integer
language sql security definer
set search_path = public
as $$
  with gone as (
    delete from public.ride_requests where ride_date < current_date - 30 returning 1
  )
  select count(*)::integer from gone
$$;

-- Borrar mi cuenta: elimina el usuario y, en cascada, todos sus datos.
create or replace function public.delete_my_account()
returns void
language plpgsql security definer
set search_path = public
as $$
declare uid uuid := public.require_user();
begin
  delete from auth.users where id = uid;
end $$;

-- ---------------------------------------------------------------------------
-- Permisos y reglas RLS
-- ---------------------------------------------------------------------------
alter table public.workplaces enable row level security;
alter table public.workplace_members enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.routes enable row level security;
alter table public.ride_requests enable row level security;
alter table public.reports enable row level security;

revoke all on all tables in schema public from anon;
revoke all on function public.purge_old_requests() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- workplaces: lo ven sus miembros (también los pendientes, para saber a dónde pidieron entrar).
create policy workplaces_select on public.workplaces for select to authenticated
  using (exists (select 1 from public.workplace_members m
                 where m.workplace_id = workplaces.id and m.user_id = auth.uid()));
create policy workplaces_update on public.workplaces for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

-- workplace_members: cada quien ve su fila; los miembros ven a los aprobados; el admin ve a todos.
create policy members_select on public.workplace_members for select to authenticated
  using (user_id = auth.uid()
         or public.is_admin(workplace_id)
         or (status = 'approved' and public.is_member(workplace_id)));
create policy members_leave on public.workplace_members for delete to authenticated
  using (user_id = auth.uid() or public.is_admin(workplace_id));

-- profiles: ves el tuyo y el de tus compañeros aprobados.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_workplace(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- profile_contacts: solo el dueño. Nadie más lo lee directo.
create policy contacts_own on public.profile_contacts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- routes: las ven los miembros del lugar (salvo bloqueos); cada quien maneja las suyas.
create policy routes_select on public.routes for select to authenticated
  using (public.is_member(workplace_id) and not public.is_blocked(auth.uid(), driver_id));
create policy routes_insert on public.routes for insert to authenticated
  with check (driver_id = auth.uid() and public.is_member(workplace_id));
create policy routes_update on public.routes for update to authenticated
  using (driver_id = auth.uid()) with check (driver_id = auth.uid() and public.is_member(workplace_id));
create policy routes_delete on public.routes for delete to authenticated
  using (driver_id = auth.uid());

-- ride_requests: solo las ven el pasajero y quien maneja. Se escriben por funciones.
create policy requests_select on public.ride_requests for select to authenticated
  using (rider_id = auth.uid()
         or exists (select 1 from public.routes r where r.id = route_id and r.driver_id = auth.uid()));

-- reports: cada quien crea los suyos; el admin del lugar los ve.
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.is_member(workplace_id));
create policy reports_select on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin(workplace_id));

-- Las solicitudes no se escriben directo, solo por las funciones de arriba.
revoke insert, update, delete on public.ride_requests from authenticated;
revoke insert, delete on public.workplaces from authenticated;
revoke insert, update on public.workplace_members from authenticated;
