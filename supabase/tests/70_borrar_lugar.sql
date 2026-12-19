-- Borrar un lugar: solo el admin, con el nombre exacto, y se va todo lo suyo.
\set QUIET on

do $$
declare n text;
begin
  foreach n in array array['nora','oscar'] loop
    perform tests.put('user_' || n, gen_random_uuid()::text);
    insert into auth.users (id, email, raw_user_meta_data)
    values (tests.uid(n), n || '@correo.test', json_build_object('full_name', initcap(n))::jsonb);
  end loop;
end $$;

select tests.login('nora'); set role authenticated;
do $$ declare wp public.workplaces; begin
  wp := public.create_workplace('Lugar a borrar', -99.50, 19.80);
  perform tests.put('wp7', wp.id::text);
  perform tests.put('code7', wp.join_code);
  insert into public.routes (workplace_id, direction, depart_time, days, path)
  values (wp.id, 'from_work', '18:00', '{1,2,3,4,5}', 'SRID=4326;LINESTRING(-99.50 19.80, -99.47 19.80)');
  -- Un segundo lugar de la misma persona no se toca.
  perform tests.put('wp7b', (public.create_workplace('Otro de Nora', -99.51, 19.81)).id::text);
end $$;
reset role;

select tests.login('oscar'); set role authenticated;
do $$ begin
  perform public.join_workplace(tests.get('code7'));
end $$;
reset role;
select tests.login('nora'); set role authenticated;
do $$ begin perform public.review_member(tests.get('wp7')::uuid, tests.uid('oscar'), true); end $$;
reset role;

-- Un miembro que no es admin no puede borrar ni ver el resumen.
select tests.login('oscar'); set role authenticated;
do $$ begin
  begin
    perform public.delete_workplace(tests.get('wp7')::uuid, 'Lugar a borrar');
    assert false, 'un miembro no borra el lugar';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.workplace_delete_preview(tests.get('wp7')::uuid);
    assert false, 'un miembro no ve el resumen';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.workplaces where id = tests.get('wp7')::uuid;
    assert false, 'tampoco directo en la tabla';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select tests.login('nora'); set role authenticated;
do $$ declare p record; begin
  select * into p from public.workplace_delete_preview(tests.get('wp7')::uuid);
  assert p.members = 2 and p.routes = 1, format('resumen: %s miembros, %s rutas', p.members, p.routes);
  begin
    perform public.delete_workplace(tests.get('wp7')::uuid, 'Lugar a borra');
    assert false, 'con el nombre mal escrito no se borra';
  exception when invalid_parameter_value then null;
  end;
  begin
    delete from public.workplaces where id = tests.get('wp7')::uuid;
    assert false, 'ni el admin borra directo en la tabla';
  exception when insufficient_privilege then null;
  end;
  perform public.delete_workplace(tests.get('wp7')::uuid, '  lugar a BORRAR ');
end $$;
reset role;

do $$ begin
  assert not exists (select 1 from public.workplaces where id = tests.get('wp7')::uuid), 'el lugar se borró';
  assert not exists (select 1 from public.workplace_members where workplace_id = tests.get('wp7')::uuid), 'y sus miembros';
  assert not exists (select 1 from public.routes where workplace_id = tests.get('wp7')::uuid), 'y sus rutas';
  assert exists (select 1 from public.workplaces where id = tests.get('wp7b')::uuid), 'el otro lugar sigue';
  assert exists (select 1 from auth.users where id = tests.uid('oscar')), 'las cuentas de las personas siguen';
end $$;

\echo '  70_borrar_lugar: OK'
