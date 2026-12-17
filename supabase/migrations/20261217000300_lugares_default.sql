-- Un ride compartido lleva al menos a dos personas si el conductor no dice otra cosa.
-- El conductor puede elegir de 1 a 8 lugares; cada solicitud aceptada para una fecha ocupa uno.
alter table public.routes alter column seats set default 2;
