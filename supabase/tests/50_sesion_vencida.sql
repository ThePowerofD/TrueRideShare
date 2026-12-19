-- Una sesión de una cuenta que ya no existe recibe un error claro, no uno de llave foránea.
\set QUIET on

do $$ begin perform tests.put('user_fantasma', gen_random_uuid()::text); end $$;
select tests.login('fantasma'); set role authenticated;
do $$ begin
  begin
    perform public.create_workplace('Lugar fantasma', -99.1, 19.4);
    assert false, 'una cuenta borrada no crea lugares';
  exception when invalid_authorization_specification then
    assert sqlerrm like 'Tu sesión ya no es válida%', sqlerrm;
  end;
  begin
    perform public.my_workplaces();
  exception when others then
    assert false, 'leer sus lugares solo regresa vacío: ' || sqlerrm;
  end;
end $$;
reset role;

\echo '  50_sesion_vencida: OK'
