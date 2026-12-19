-- Rutas v2: comparar dos rutas, puntos de encuentro, máximo de rutas, línea oculta,
-- punto de bajada movido, mensaje, calificación privada y suspensión.
-- Usa los datos de 10 y 20. Ruta de ana (sale del trabajo): -99.1330 → -99.1000 sobre lat 19.4320.
\set QUIET on

select tests.login('ana'); set role authenticated;
do $$ begin
  update public.routes set meeting_points =
    '[{"label":"Puerta principal","lng":-99.1331,"lat":19.4322},{"label":"Salida norte","lng":-99.1329,"lat":19.4330}]'
  where id = tests.get('route')::uuid;
  begin
    update public.routes set meeting_points = '[{"lng":-99.1,"lat":19.4}]' where id = tests.get('route')::uuid;
    assert false, 'un punto de encuentro sin nombre no se acepta';
  exception when check_violation then null;
  end;
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$
declare
  wp uuid := tests.get('wp')::uuid;
  -- Del sitio va junto con ana hasta -99.1100 y luego sube al norte ~1.4 km.
  rider text := 'SRID=4326;LINESTRING(-99.1330 19.4320, -99.1200 19.4320, -99.1100 19.4320, -99.1100 19.4450)';
  m record;
  n int;
begin
  -- La línea completa de la ruta de otro no se puede leer.
  begin
    perform path from public.routes limit 1;
    assert false, 'la línea de la ruta de otro debe estar oculta';
  exception when insufficient_privilege then null;
  end;
  assert (select zone_label from public.routes where id = tests.get('route')::uuid) = 'Rumbo al oriente',
    'lo básico de la ruta sí se ve';

  -- Comparar rutas: se separan cerca de -99.1100 y le faltan ~1.4 km.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(3), '18:10', 15, -99.1100, 19.4450, 1000, rider);
  assert m.match_kind = 'closer', format('esperaba closer, salió %s', m.match_kind);
  assert abs(m.dropoff_lng - (-99.11)) < 0.001 and abs(m.dropoff_lat - 19.432) < 0.002,
    format('punto de bajada fuera de lugar: %s, %s', m.dropoff_lng, m.dropoff_lat);
  assert m.shared_m between 2200 and 2700, format('comparten %s m', m.shared_m);
  assert m.remaining_m between 1200 and 1600, format('le faltan %s m', m.remaining_m);
  assert jsonb_array_length(m.meeting_points) = 2, 'trae los puntos de encuentro';

  -- Si acepta caminar 2 km, la misma ruta "te deja cerca".
  select * into m from public.match_routes(wp, 'from_work', tests.monday(3), '18:10', 15, -99.1100, 19.4450, 2000, rider);
  assert m.match_kind = 'near';

  -- La misma ruta del pasajero al revés (destino → sitio) da lo mismo.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(3), '18:10', 15, -99.1100, 19.4450, 1000,
    'SRID=4326;LINESTRING(-99.1100 19.4450, -99.1100 19.4320, -99.1200 19.4320, -99.1330 19.4320)');
  assert m.match_kind = 'closer' and abs(m.dropoff_lng - (-99.11)) < 0.001, 'el sentido de la línea no importa';

  -- Destino del lado contrario: no comparten camino.
  select count(*) into n from public.match_routes(wp, 'from_work', tests.monday(3), '18:10', 15, -99.1500, 19.4450, 1000,
    'SRID=4326;LINESTRING(-99.1330 19.4320, -99.1500 19.4320, -99.1500 19.4450)');
  assert n = 0, 'una ruta que se va para otro lado no sale';

  -- Si el destino queda a pie de la ruta, gana el punto más cercano aunque la ruta del pasajero se separe antes.
  select * into m from public.match_routes(wp, 'from_work', tests.monday(3), '18:10', 15, -99.1050, 19.4360, 1000,
    'SRID=4326;LINESTRING(-99.1330 19.4320, -99.1330 19.4400, -99.1050 19.4400, -99.1050 19.4360)');
  assert m.match_kind = 'near' and m.remaining_m between 300 and 600, 'el destino a pie de la ruta gana';

  -- Pedir con punto de bajada movido (a ~300 m de la ruta), punto de encuentro y mensaje.
  select count(*) into n from public.request_ride(tests.get('route')::uuid, array[tests.monday(3)], -99.1100, 19.4450,
    'Rumbo al norte', -99.1095, 19.4347, 'Salida norte', 'Hola, voy a la parada de la avenida');
  assert n = 1;
  begin
    perform public.request_ride(tests.get('route')::uuid, array[tests.monday(4)], -99.11, 19.445, '',
      -99.1100, 19.4700, null, null);
    assert false, 'un punto de bajada a 4 km de la ruta no se acepta';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.request_ride(tests.get('route')::uuid, array[tests.monday(4)], -99.11, 19.445, '',
      null, null, 'Puerta trasera', null);
    assert false, 'un punto de encuentro que no es de la ruta no se acepta';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

-- ---------------------------------------------------------------- ana revisa y acepta
select tests.login('ana'); set role authenticated;
do $$
declare r record;
begin
  select * into r from public.my_requests() where ride_date = tests.monday(3);
  assert r.message = 'Hola, voy a la parada de la avenida' and r.meeting_label = 'Salida norte',
    'el conductor ve el mensaje y el punto de encuentro';
  assert round(r.dropoff_lat::numeric, 4) = 19.4347, 'y el punto de bajada';
  perform tests.put('req3', r.id::text);
  perform public.respond_request(r.id, true);
  begin
    perform public.leave_feedback(r.id, 5, 'Puntual');
    assert false, 'no se califica antes del día del viaje';
  exception when invalid_parameter_value then null;
  end;
end $$;
reset role;

-- El viaje ya pasó.
update public.ride_requests set ride_date = current_date - 1 where id = tests.get('req3')::uuid;

select tests.login('beto'); set role authenticated;
do $$ begin
  perform public.leave_feedback(tests.get('req3')::uuid, 2, 'Llegó tarde');
  assert (select status from public.ride_requests where id = tests.get('req3')::uuid) = 'completed',
    'calificar marca el viaje como hecho';
  assert (select i_rated from public.my_requests() where id = tests.get('req3')::uuid);
  begin
    perform public.leave_feedback(tests.get('req3')::uuid, 4, null);
    assert false, 'solo se califica una vez';
  exception when unique_violation then null;
  end;
  begin
    perform public.member_feedback_summary(tests.get('wp')::uuid);
    assert false, 'un miembro no ve las calificaciones';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.ride_feedback) = 1, 'cada quien ve solo lo que escribió';
end $$;
reset role;

select tests.login('caro'); set role authenticated;
do $$ begin
  perform public.leave_feedback(tests.get('req3')::uuid, 1, null);
  assert false, 'alguien ajeno no califica';
exception when no_data_found then null;
end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ declare s record; begin
  perform public.leave_feedback(tests.get('req3')::uuid, 5, null);
  select * into s from public.member_feedback_summary(tests.get('wp')::uuid) where user_id = tests.uid('ana');
  assert s.ratings = 1 and s.avg_rating = 2 and s.low_ratings = 1, 'el admin ve el resumen de calificaciones';
  assert (select comment from public.member_feedback(tests.get('wp')::uuid, tests.uid('ana'))) = 'Llegó tarde';
end $$;
reset role;

-- ---------------------------------------------------------------- máximo de rutas
select tests.login('ana'); set role authenticated;
do $$ begin
  for i in 1..4 loop
    insert into public.routes (workplace_id, direction, depart_time, days, seats, path)
    values (tests.get('wp')::uuid, 'to_work', make_time(7, i, 0), '{1}', 1, 'SRID=4326;LINESTRING(-99.10 19.40, -99.1330 19.4320)');
  end loop;
  begin
    insert into public.routes (workplace_id, direction, depart_time, days, seats, path)
    values (tests.get('wp')::uuid, 'to_work', '07:30', '{1}', 1, 'SRID=4326;LINESTRING(-99.10 19.40, -99.1330 19.4320)');
    assert false, 'no se guardan más de 5 rutas por persona';
  exception when program_limit_exceeded then null;
  end;
end $$;
reset role;

-- ---------------------------------------------------------------- suspensión
select tests.login('ana'); set role authenticated;
do $$ begin
  begin
    perform public.suspend_member(tests.get('wp')::uuid, auth.uid(), true);
    assert false, 'el admin no se suspende a sí mismo';
  exception when invalid_parameter_value then null;
  end;
  perform public.suspend_member(tests.get('wp')::uuid, tests.uid('beto'), true);
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ begin
  assert (select suspended from public.my_workplaces() where id = tests.get('wp')::uuid), 've que está suspendido';
  assert (select count(*) from public.routes where driver_id <> auth.uid()) = 0, 'suspendido no ve rutas';
  perform public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(3), '18:10', 15, -99.11, 19.445, 1000);
  assert false, 'suspendido no busca';
exception when insufficient_privilege then null;
end $$;
reset role;

select tests.login('ana'); set role authenticated;
do $$ begin
  perform public.suspend_member(tests.get('wp')::uuid, tests.uid('beto'), false);
end $$;
reset role;

select tests.login('beto'); set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.match_routes(tests.get('wp')::uuid, 'from_work', tests.monday(4), '18:10', 15, -99.105, 19.436, 1000);
  assert n = 1, 'al reactivarlo vuelve a buscar';
end $$;
reset role;

\echo '  30_rutas_v2: OK'
