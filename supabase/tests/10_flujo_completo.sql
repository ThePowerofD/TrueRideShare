-- Prueba de punta a punta: lugares, aprobación, emparejamiento, solicitudes, contacto y RLS.
-- Coordenadas de ejemplo (un centro de ciudad cualquiera), no de un sitio real.
\set QUIET on

create schema tests;
grant usage on schema tests to authenticated;
create table tests.ctx (k text primary key, v text not null);
grant select, insert, update on tests.ctx to authenticated;

create function tests.put(k text, v text) returns void language sql as $$
  insert into tests.ctx values (k, v) on conflict (k) do update set v = excluded.v
$$;
create function tests.get(k text) returns text language sql stable as $$
  select v from tests.ctx where tests.ctx.k = get.k
$$;
create function tests.uid(name text) returns uuid language sql stable as $$
  select tests.get('user_' || name)::uuid
$$;
-- Lunes próximos (siempre a futuro) y un sábado.
create function tests.monday(n int) returns date language sql stable as $$
  select current_date + (8 - extract(isodow from current_date)::int) + 7 * n
$$;
grant execute on all functions in schema tests to authenticated;

-- Usuarios
do $$
declare n text;
begin
  foreach n in array array['ana','beto','caro','fer','eva'] loop
    perform tests.put('user_' || n, gen_random_uuid()::text);
  end loop;
end $$;
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.uid('ana'),  'ana@correo.test',  '{"full_name":"Ana"}'),
  (tests.uid('beto'), 'beto@correo.test', '{"full_name":"Beto"}'),
  (tests.uid('caro'), 'caro@correo.test', '{}'),
  (tests.uid('fer'),  'fer@correo.test',  '{"full_name":"Fer"}'),
  (tests.uid('eva'),  'eva@ejemplo.com',  '{"full_name":"Eva"}');

do $$ begin
  assert (select display_name from public.profiles where id = tests.uid('caro')) = 'caro',
    'el perfil se crea solo al registrarse';
end $$;

-- Iniciar sesión como alguien: se fija el "sub" del JWT y se cambia al rol authenticated.
create function tests.login(name text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', tests.uid(name), 'role', 'authenticated')::text, false)
$$;

-- ---------------------------------------------------------------- lugares de trabajo
select tests.login('ana'); set role authenticated;
do $$
declare wp public.workplaces;
begin
  wp := public.create_workplace('Oficina Centro', -99.1330, 19.4320);
  perform tests.put('wp', wp.id::text);
  perform tests.put('code', wp.join_code);
  assert length(wp.join_code) = 6, 'el código tiene 6 caracteres';
  assert public.is_admin(wp.id), 'quien crea el lugar queda como administrador';
  insert into public.profile_contacts (user_id, whatsapp) values (auth.uid(), '+52 33 1111 1111');
  insert into public.routes (workplace_id, direction, depart_time, days, seats, max_wait_min, path, zone_label)
  values (wp.id, 'from_work', '18:00', '{1,2,3,4,5}', 1, 15,
          'SRID=4326;LINESTRING(-99.1330 19.4320, -99.1200 19.4320, -99.1000 19.4320)', 'Rumbo al oriente');
  perform tests.put('route', (select id::text from public.routes limit 1));
end $$;
reset role;

select tests.login('caro'); set role authenticated;
do $$
declare wp public.workplaces;
begin
  wp := public.create_workplace('Otro lugar', -99.20, 19.40);
  perform tests.put('wp_caro', wp.id::text);
  assert (select count(*) from public.routes) = 0, 'caro no ve rutas de otro lugar';
  assert (select count(*) from public.workplaces) = 1, 'caro solo ve su propio lugar';
  begin
    perform public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(0), '18:10', 15, -99.105, 19.436, 1000);
    assert false, 'caro no debe poder buscar en otro lugar';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ begin
  assert public.join_workplace(tests.get('code')) = 'pending', 'con código + aprobación queda pendiente';
  assert (select count(*) from public.routes) = 0, 'pendiente no ve rutas';
  begin
    perform public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(0), '18:10', 15, -99.105, 19.436, 1000);
    assert false, 'pendiente no puede buscar';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.review_member(tests.get('wp')::uuid, auth.uid(), true);
    assert false, 'no puede aprobarse a sí mismo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.join_workplace('XXXXXX');
    assert false, 'código inválido';
  exception when no_data_found then null;
  end;
end $$;
reset role;

select tests.login('fer'); set role authenticated;
do $$ begin perform public.join_workplace(tests.get('code')); end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ begin
  assert (select count(*) from public.workplace_members where status = 'pending') = 2, 'el admin ve a los pendientes';
  perform public.review_member(tests.get('wp')::uuid, tests.uid('beto'), true);
  perform public.review_member(tests.get('wp')::uuid, tests.uid('fer'), true);
end $$;
reset role;

-- ---------------------------------------------------------------- emparejamiento
select tests.login('beto'); set role authenticated;
do $$
declare
  wp uuid := tests.get('wp')::uuid;
  m record;
  n int;
begin
  insert into public.profile_contacts (user_id, whatsapp) values (auth.uid(), '+52 33 2222 2222');

  -- ~450 m al norte de la línea: te deja cerca.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(0), '18:10', 15, -99.1050, 19.4360, 1000);
  assert m.match_kind = 'near', format('esperaba near, salió %s', m.match_kind);
  assert m.distance_m between 300 and 600, format('distancia %s fuera de rango', m.distance_m);
  assert m.driver_name = 'Ana' and m.seats_left = 1;

  -- Más allá del final de la ruta, pero a menos de la mitad del camino desde el sitio: te acerca.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(0), '18:10', 15, -99.0800, 19.4400, 1000);
  assert m.match_kind = 'closer', format('esperaba closer, salió %s', m.match_kind);

  -- Para el otro lado del sitio: no sirve.
  select count(*) into n from public.match_routes(wp, 'from_work', tests.monday(0), '18:10', 15, -99.1700, 19.4320, 1000);
  assert n = 0, 'una ruta en sentido contrario no debe salir';

  -- Hora fuera de [18:00, 18:15] con margen de 15: no sale. Con 17:50 ± 15 sí entra.
  select count(*) into n from public.match_routes(wp, 'from_work', tests.monday(0), '19:00', 15, -99.1050, 19.4360, 1000);
  assert n = 0, '19:00 ± 15 no cruza con 18:00–18:15';
  select count(*) into n from public.match_routes(wp, 'from_work', tests.monday(0), '17:50', 15, -99.1050, 19.4360, 1000);
  assert n = 1, '17:50 ± 15 sí cruza con 18:00–18:15';

  -- Sentido y día.
  select count(*) into n from public.match_routes(wp, 'to_work', tests.monday(0), '18:10', 15, -99.1050, 19.4360, 1000);
  assert n = 0, 'otro sentido no sale';
  select count(*) into n from public.match_routes(wp, 'from_work', tests.monday(0) + 5, '18:10', 15, -99.1050, 19.4360, 1000);
  assert n = 0, 'el sábado la ruta no sale';

  -- Sin ruta del pasajero, el punto de bajada es el más cercano de la ruta a su destino.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(0), '18:10', 15, -99.1050, 19.4360, 1000);
  assert round(m.dropoff_lat::numeric, 3) = 19.432, 'baja sobre la ruta, frente a su destino';

  -- Contacto: nada antes de una solicitud aceptada; tampoco leyendo la tabla directo.
  assert public.get_contact(tests.uid('ana')) is null, 'sin solicitud aceptada no hay WhatsApp';
  assert (select count(*) from public.profile_contacts where user_id = tests.uid('ana')) = 0,
    'no se lee el WhatsApp de otra persona directo';

  -- Pedir para dos lunes.
  select count(*) into n from public.request_ride(tests.get('route')::uuid, array[tests.monday(0), tests.monday(1)], -99.10512, 19.43611, 'Por el parque');
  assert n = 2, 'una solicitud por fecha';
  assert (select count(*) from public.ride_requests
          where rider_id = auth.uid() and st_y(approx_point::geometry) = 19.435) = 2,
    'el punto del pasajero se guarda redondeado';

  -- Escribir directo en la tabla no se puede.
  begin
    update public.ride_requests set status = 'accepted';
    assert false, 'el pasajero no puede aceptarse solo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.request_ride(tests.get('route')::uuid, array[tests.monday(0) + 5], -99.105, 19.436);
    assert false, 'no se pide en un día que la ruta no sale';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

select tests.login('fer'); set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.request_ride(tests.get('route')::uuid, array[tests.monday(0)], -99.11, 19.435);
  assert n = 1;
  assert (select count(*) from public.ride_requests) = 1, 'fer solo ve su solicitud, no la de beto';
end $$;
reset role;

-- ---------------------------------------------------------------- aceptar
select tests.login('ana'); set role authenticated;
do $$
declare beto_req uuid; fer_req uuid;
begin
  assert (select count(*) from public.ride_requests) = 3, 'quien maneja ve las solicitudes de su ruta';
  select id into beto_req from public.ride_requests where rider_id = tests.uid('beto') and ride_date = tests.monday(0);
  select id into fer_req from public.ride_requests where rider_id = tests.uid('fer');
  perform tests.put('beto_req', beto_req::text);
  perform public.respond_request(beto_req, true);
  begin
    perform public.respond_request(fer_req, true);
    assert false, 'no se acepta si ya no hay lugares';
  exception when invalid_parameter_value then null;
  end;
  perform public.respond_request(fer_req, false);
  assert public.get_contact(tests.uid('beto')) = '+52 33 2222 2222', 'quien maneja ve el WhatsApp del pasajero aceptado';
  assert public.get_contact(tests.uid('fer')) is null, 'rechazado no comparte contacto';
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ declare n int; begin
  assert public.get_contact(tests.uid('ana')) = '+52 33 1111 1111', 'el pasajero aceptado ve el WhatsApp';
  begin
    perform public.respond_request(tests.get('beto_req')::uuid, false);
    assert false, 'el pasajero no responde solicitudes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select tests.login('fer'); set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(0), '18:10', 15, -99.105, 19.436, 1000);
  assert n = 0, 'una ruta llena no sale para esa fecha';
  select count(*) into n from public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(1), '18:10', 15, -99.105, 19.436, 1000);
  assert n = 1, 'otra fecha sigue con lugar';
end $$;
reset role;

select tests.login('caro'); set role authenticated;
do $$ begin
  assert public.get_contact(tests.uid('ana')) is null, 'alguien de otro lugar no ve contactos';
  assert (select count(*) from public.profiles where id = tests.uid('ana')) = 0, 'ni perfiles de otro lugar';
end $$;
reset role;

-- ---------------------------------------------------------------- cancelar y bloquear
select tests.login('beto'); set role authenticated;
do $$ declare n int; begin
  perform public.cancel_request(tests.get('beto_req')::uuid);
  assert public.seats_left(tests.get('route')::uuid, tests.monday(0)) = 1, 'cancelar libera el lugar';
  assert public.get_contact(tests.uid('ana')) is null, 'sin solicitud aceptada vigente no hay WhatsApp';

  insert into public.reports (workplace_id, reported_id, reason, block)
  values (tests.get('wp')::uuid, tests.uid('ana'), 'prueba', true);
  select count(*) into n from public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(1), '18:10', 15, -99.105, 19.436, 1000);
  assert n = 0, 'un bloqueo oculta la ruta';
  assert (select count(*) from public.routes) = 0, 'ni se ve en la tabla';
end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ begin
  assert (select count(*) from public.reports) = 1, 'el admin ve los reportes de su lugar';
end $$;
reset role;

-- ---------------------------------------------------------------- acceso por dominio
select tests.login('ana'); set role authenticated;
do $$ declare wp public.workplaces; begin
  wp := public.create_workplace('Por dominio', -99.15, 19.42, 'email_domain', 'Ejemplo.com');
  perform tests.put('code_dom', wp.join_code);
end $$;
reset role;

select tests.login('eva'); set role authenticated;
do $$ begin
  assert public.join_workplace(lower(tests.get('code_dom'))) = 'approved', 'correo del dominio entra directo';
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ begin
  perform public.join_workplace(tests.get('code_dom'));
  assert false, 'correo de otro dominio no entra';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ---------------------------------------------------------------- borrar cuenta
select tests.login('fer'); set role authenticated;
do $$ begin perform public.delete_my_account(); end $$;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = tests.uid('fer')), 'la cuenta se borra';
  assert not exists (select 1 from public.ride_requests where rider_id = tests.uid('fer')), 'y sus solicitudes';
  assert not exists (select 1 from public.profiles where id = tests.uid('fer')), 'y su perfil';
end $$;

-- ---------------------------------------------------------------- limpieza automática
update public.ride_requests set ride_date = current_date - 31 where rider_id = tests.uid('beto');
do $$ begin
  assert public.purge_old_requests() = 2, 'se borran las solicitudes viejas';
end $$;

select tests.login('beto'); set role authenticated;
do $$ begin
  perform public.purge_old_requests();
  assert false, 'un usuario no puede correr la limpieza';
exception when insufficient_privilege then null;
end $$;
reset role;

\echo '  10_flujo_completo: OK'
