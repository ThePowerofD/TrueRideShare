-- Funciones de lectura de la app. Usa los usuarios y datos que dejó 10_flujo_completo.sql.
\set QUIET on

select tests.login('ana'); set role authenticated;
do $$
declare w record;
begin
  select * into w from public.my_workplaces() where id = tests.get('wp')::uuid;
  assert w.role = 'admin' and w.join_code = tests.get('code'), 'el admin ve su código';
  assert round(w.lng::numeric, 3) = -99.135 and round(w.lat::numeric, 3) = 19.430, 'ubicación redondeada';
  assert (select count(*) from public.my_routes(tests.get('wp')::uuid)) = 1;
  assert (select path_geojson ->> 'type' from public.my_routes(tests.get('wp')::uuid)) = 'LineString';
end $$;
reset role;

-- Alguien nuevo pide entrar: el admin lo ve en pendientes; el miembro no puede verlos.
insert into auth.users (id, email, raw_user_meta_data)
values (gen_random_uuid(), 'gabo@correo.test', '{"full_name":"Gabo"}');
select tests.put('user_gabo', (select id::text from auth.users where email = 'gabo@correo.test'));

select tests.login('gabo'); set role authenticated;
do $$ declare w record; begin
  perform public.join_workplace(tests.get('code'));
  select * into w from public.my_workplaces();
  assert w.status = 'pending' and w.join_code is null, 'un pendiente no ve el código';
end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ begin
  assert (select display_name from public.pending_members(tests.get('wp')::uuid)) = 'Gabo',
    'el admin ve el nombre de quien pide entrar';
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ begin
  perform public.pending_members(tests.get('wp')::uuid);
  assert false, 'un miembro no ve los pendientes';
exception when insufficient_privilege then null;
end $$;
reset role;

-- my_requests: cada lado ve la solicitud con el nombre del otro; el bloqueo la oculta.
-- Quitar el bloqueo de la prueba anterior (como superusuario).
delete from public.reports;

select tests.login('beto'); set role authenticated;
do $$ declare r record; begin
  perform public.request_ride(tests.get('route')::uuid, array[tests.monday(2)], -99.105, 19.436);
  select * into r from public.my_requests() where ride_date = tests.monday(2);
  assert r.my_role = 'rider' and r.other_name = 'Ana' and r.status = 'pending';
end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ declare r record; begin
  select * into r from public.my_requests() where ride_date = tests.monday(2);
  assert r.my_role = 'driver' and r.other_name = 'Beto';
end $$;
reset role;

\echo '  20_funciones_app: OK'
