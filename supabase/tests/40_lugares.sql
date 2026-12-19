-- Lugares por coche: 2 por defecto, cada aceptación por fecha ocupa uno, las pendientes no ocupan,
-- no se acepta a más pasajeros que lugares y una ruta llena no sale en la búsqueda de esa fecha.
\set QUIET on

do $$
declare n text;
begin
  foreach n in array array['hugo','iris','juan','kim'] loop
    perform tests.put('user_' || n, gen_random_uuid()::text);
    insert into auth.users (id, email, raw_user_meta_data)
    values (tests.uid(n), n || '@correo.test', json_build_object('full_name', initcap(n))::jsonb);
  end loop;
end $$;

select tests.login('hugo'); set role authenticated;
do $$ declare wp public.workplaces; rid uuid; begin
  wp := public.create_workplace('Lugar de lugares', -99.20, 19.50);
  perform tests.put('wp4', wp.id::text);
  perform tests.put('code4', wp.join_code);
  insert into public.routes (workplace_id, direction, depart_time, days, max_wait_min, path)
  values (wp.id, 'from_work', '18:00', '{1,2,3,4,5}', 10, 'SRID=4326;LINESTRING(-99.20 19.50, -99.17 19.50)')
  returning id into rid;
  perform tests.put('route4', rid::text);
  assert (select seats from public.routes where id = rid) = 2, 'si no dice cuántos, ofrece 2 lugares';
end $$;
reset role;

do $$
declare n text;
begin
  foreach n in array array['iris','juan','kim'] loop
    perform tests.login(n); set role authenticated;
    perform public.join_workplace(tests.get('code4'));
    reset role;
  end loop;
  perform tests.login('hugo'); set role authenticated;
  foreach n in array array['iris','juan','kim'] loop
    perform public.review_member(tests.get('wp4')::uuid, tests.uid(n), true);
  end loop;
  reset role;
end $$;

-- Tres personas piden lugar el mismo lunes: pedir no ocupa lugar.
do $$
declare n text;
begin
  foreach n in array array['iris','juan','kim'] loop
    perform tests.login(n); set role authenticated;
    perform tests.put('req4_' || n, (select id from public.request_ride(tests.get('route4')::uuid, array[tests.monday(0)], -99.17, 19.501))::text);
    reset role;
  end loop;
  assert public.seats_left(tests.get('route4')::uuid, tests.monday(0)) = 2, 'las pendientes no ocupan lugar';
end $$;

select tests.login('hugo'); set role authenticated;
do $$ begin
  perform public.respond_request(tests.get('req4_iris')::uuid, true);
  assert public.seats_left(tests.get('route4')::uuid, tests.monday(0)) = 1, 'la primera aceptada ocupa un lugar';
  perform public.respond_request(tests.get('req4_juan')::uuid, true);
  assert public.seats_left(tests.get('route4')::uuid, tests.monday(0)) = 0, 'la segunda llena el coche';
  begin
    perform public.respond_request(tests.get('req4_kim')::uuid, true);
    assert false, 'no se acepta a un tercero con 2 lugares';
  exception when invalid_parameter_value then null;
  end;
  assert (select status from public.ride_requests where id = tests.get('req4_kim')::uuid) = 'pending',
    'la tercera sigue pendiente; se puede rechazar o esperar a que alguien cancele';
end $$;
reset role;

select tests.login('kim'); set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.match_routes(tests.get('wp4')::uuid, 'from_work', tests.monday(0), '18:00', 15, -99.17, 19.501, 1000);
  assert n = 0, 'la ruta llena no sale ese lunes';
  select count(*) into n from public.match_routes(tests.get('wp4')::uuid, 'from_work', tests.monday(1), '18:00', 15, -99.17, 19.501, 1000);
  assert n = 1, 'el lunes siguiente sí sale, con sus 2 lugares';
  begin
    perform public.request_ride(tests.get('route4')::uuid, array[tests.monday(0)], -99.17, 19.501);
    assert false, 'no se pide una fecha llena';
  exception when invalid_parameter_value or unique_violation then null;
  end;
end $$;
reset role;

-- Si alguien cancela, el lugar se libera y ya se puede aceptar al tercero.
select tests.login('juan'); set role authenticated;
do $$ begin perform public.cancel_request(tests.get('req4_juan')::uuid); end $$;
reset role;
select tests.login('hugo'); set role authenticated;
do $$ begin
  perform public.respond_request(tests.get('req4_kim')::uuid, true);
  assert public.seats_left(tests.get('route4')::uuid, tests.monday(0)) = 0;
end $$;
reset role;

\echo '  40_lugares: OK'
