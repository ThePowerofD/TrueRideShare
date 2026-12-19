-- Si la cuenta se borró (o se volvió a crear) pero el navegador sigue con su sesión vieja,
-- las funciones responden con un error claro (28000) en vez de chocar con una llave foránea.
-- La app lo usa para cerrar esa sesión y pedir que vuelva a entrar.
create or replace function public.require_user()
returns uuid language plpgsql stable security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '28000';
  end if;
  if not exists (select 1 from auth.users u where u.id = uid) then
    raise exception 'Tu sesión ya no es válida. Vuelve a entrar.' using errcode = '28000';
  end if;
  return uid;
end $$;
