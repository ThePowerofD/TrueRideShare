-- Doble clic: repetir una acción no crea duplicados.
\set QUIET on

do $$ begin perform tests.put('user_lalo', gen_random_uuid()::text); end $$;
insert into auth.users (id, email, raw_user_meta_data) values (tests.uid('lalo'), 'lalo@correo.test', '{"full_name":"Lalo"}');

select tests.login('lalo'); set role authenticated;
do $$
declare a public.workplaces; b public.workplaces; c public.workplaces; rid uuid;
begin
  a := public.create_workplace('Mova', -99.30, 19.60);
  b := public.create_workplace('Mova', -99.30, 19.60);
  c := public.create_workplace('  mova ', -99.30, 19.60);
  assert a.id = b.id and a.id = c.id, 'el mismo nombre otra vez regresa el mismo lugar';
  assert (select count(*) from public.workplaces where created_by = auth.uid()) = 1, 'solo hay un lugar';
  assert (select count(*) from public.workplace_members where workplace_id = a.id) = 1, 'y una sola membresía';
  perform tests.put('wp6', a.id::text);
  perform tests.put('code6', a.join_code);
  begin
    perform public.create_workplace('   ', -99.30, 19.60);
    assert false, 'sin nombre no se crea';
  exception when invalid_parameter_value then null;
  end;

  insert into public.routes (workplace_id, direction, depart_time, days, path)
  values (a.id, 'from_work', '18:00', '{1,2,3,4,5}', 'SRID=4326;LINESTRING(-99.30 19.60, -99.27 19.60)')
  returning id into rid;
  perform tests.put('route6', rid::text);
  begin
    insert into public.routes (workplace_id, direction, depart_time, days, path)
    values (a.id, 'from_work', '18:00', '{1,2,3,4,5}', 'SRID=4326;LINESTRING(-99.30 19.60, -99.27 19.60)');
    assert false, 'la misma ruta dos veces no se guarda';
  exception when unique_violation then
    assert sqlerrm = 'Ya guardaste esta misma ruta', sqlerrm;
  end;
  -- Otra hora sí es otra ruta.
  insert into public.routes (workplace_id, direction, depart_time, days, path)
  values (a.id, 'from_work', '19:00', '{1,2,3,4,5}', 'SRID=4326;LINESTRING(-99.30 19.60, -99.27 19.60)');
end $$;
reset role;

do $$ begin perform tests.put('user_memo', gen_random_uuid()::text); end $$;
insert into auth.users (id, email, raw_user_meta_data) values (tests.uid('memo'), 'memo@correo.test', '{"full_name":"Memo"}');
select tests.login('memo'); set role authenticated;
do $$ begin perform public.join_workplace(tests.get('code6')); end $$;
reset role;
select tests.login('lalo'); set role authenticated;
do $$ begin perform public.review_member(tests.get('wp6')::uuid, tests.uid('memo'), true); end $$;
reset role;

select tests.login('memo'); set role authenticated;
do $$
declare x uuid; y uuid;
begin
  select id into x from public.request_ride(tests.get('route6')::uuid, array[tests.monday(0)], -99.27, 19.601);
  select id into y from public.request_ride(tests.get('route6')::uuid, array[tests.monday(0)], -99.27, 19.601);
  assert x = y, 'pedir dos veces el mismo día regresa la misma solicitud';
  assert (select count(*) from public.ride_requests where rider_id = auth.uid()) = 1;
  perform tests.put('req6', x::text);
end $$;
reset role;

select tests.login('lalo'); set role authenticated;
do $$ begin perform public.respond_request(tests.get('req6')::uuid, true); end $$;
reset role;
update public.ride_requests set ride_date = current_date - 1 where id = tests.get('req6')::uuid;

select tests.login('memo'); set role authenticated;
do $$ begin
  perform public.leave_feedback(tests.get('req6')::uuid, 5, null);
  begin
    perform public.leave_feedback(tests.get('req6')::uuid, 5, null);
    assert false, 'no se califica dos veces';
  exception when unique_violation then
    assert sqlerrm = 'Ya calificaste este viaje', sqlerrm;
  end;
end $$;
reset role;

\echo '  60_sin_duplicados: OK'
