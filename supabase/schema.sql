-- =====================================================================
--  Intercambio de deseos · Base de datos para Supabase
--  Cómo usarlo: Supabase > SQL Editor > pegar TODO este archivo > Run.
--  Es para una instalación NUEVA. Si ya lo habías ejecutado antes,
--  usa supabase/actualizacion.sql (conserva tus datos y tu clave).
--  La clave familiar NO va en este archivo: se define aparte (ver README).
-- =====================================================================

-- ---------- Esquema privado (la API de Supabase no lo publica) ----------
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

-- Solo se guarda la "huella" (SHA-256) de la clave, nunca la clave.
create table if not exists privado.clave_familiar (
  huella text primary key
);
alter table privado.clave_familiar enable row level security;

-- Convierte un nombre a una forma comparable: "  José  LUIS " = "jose luis".
create or replace function privado.normalizar(p_nombre text)
returns text
language sql immutable
set search_path = ''
as $$
  select translate(
    lower(btrim(regexp_replace(normalize(p_nombre, NFC), '\s+', ' ', 'g'))),
    'áéíóúàèìòùäëïöü',
    'aeiouaeiouaeiou'
  );
$$;

-- ---------- Tablas de avatares y de deseos ----------
create table if not exists public.avatares (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null check (char_length(nombre) between 1 and 30),
  foto    text,
  creado  timestamptz not null default now()
);

-- No se permiten nombres repetidos.
create unique index if not exists avatares_nombre_unico
  on public.avatares (privado.normalizar(nombre));

-- Cada deseo en su fila: así la portada no carga las fotos.
create table if not exists public.deseos (
  avatar_id uuid     not null references public.avatares (id) on delete cascade,
  posicion  smallint not null check (posicion between 1 and 10),
  texto     text     not null check (char_length(texto) between 1 and 200),
  links     text[]   not null default '{}' check (cardinality(links) <= 5),
  primary key (avatar_id, posicion)
);

-- Fotos de los deseos (hasta 6 por deseo).
-- "posicion" es el deseo al que pertenece; solo queda vacía mientras se guarda.
create table if not exists public.fotos (
  id        uuid primary key default gen_random_uuid(),
  avatar_id uuid     not null references public.avatares (id) on delete cascade,
  posicion  smallint,
  orden     smallint,
  datos     text     not null
);
create index if not exists fotos_por_avatar on public.fotos (avatar_id);

-- RLS activado y SIN políticas: nadie puede leer ni escribir las tablas directo.
alter table public.avatares enable row level security;
alter table public.deseos enable row level security;
alter table public.fotos enable row level security;
revoke all on table public.avatares, public.deseos, public.fotos from public, anon, authenticated;

-- ---------- Definir la clave familiar (solo desde el SQL Editor) ----------
create or replace function privado.definir_clave(p_clave text)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if p_clave is null or p_clave !~ '^[A-Za-z0-9_-]{16,100}$' then
    raise exception 'La clave debe tener de 16 a 100 caracteres: letras sin acento, números, guion o guion bajo.';
  end if;
  delete from privado.clave_familiar where true;
  insert into privado.clave_familiar (huella)
  values (encode(sha256(convert_to(p_clave, 'UTF8')), 'hex'));
  return 'Clave guardada. El enlace termina en #k=' || p_clave;
end;
$$;

create or replace function privado.exigir_clave(p_clave text)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not exists (
    select 1 from privado.clave_familiar
    where huella = encode(sha256(convert_to(coalesce(p_clave, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'CLAVE_INVALIDA';
  end if;
end;
$$;

revoke execute on all functions in schema privado from public, anon, authenticated;

-- ---------- Funciones que usa la página ----------

-- Lista para la portada (sin los deseos ni sus fotos).
create or replace function public.listar_avatares(p_clave text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  perform privado.exigir_clave(p_clave);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id,
             'nombre', a.nombre,
             'foto', a.foto,
             'total', (select count(*) from public.deseos d where d.avatar_id = a.id)
           ) order by a.creado)
    from public.avatares a
  ), '[]'::jsonb);
end;
$$;

-- Un avatar con sus deseos, fotos y links (solo al abrir su carpeta).
create or replace function public.ver_avatar(p_clave text, p_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_resultado jsonb;
begin
  perform privado.exigir_clave(p_clave);
  select jsonb_build_object(
           'id', a.id,
           'nombre', a.nombre,
           'foto', a.foto,
           'deseos', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'texto', d.texto,
                      'links', to_jsonb(d.links),
                      'fotos', coalesce((
                        select jsonb_agg(jsonb_build_object('id', f.id, 'datos', f.datos) order by f.orden)
                        from public.fotos f
                        where f.avatar_id = a.id and f.posicion = d.posicion
                      ), '[]'::jsonb)
                    ) order by d.posicion)
             from public.deseos d
             where d.avatar_id = a.id
           ), '[]'::jsonb))
    into v_resultado
    from public.avatares a
   where a.id = p_id;
  if v_resultado is null then
    raise exception 'Ese avatar ya no existe.';
  end if;
  return v_resultado;
end;
$$;

-- Crear un avatar nuevo. Devuelve su id.
create or replace function public.crear_avatar(p_clave text, p_nombre text, p_foto text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nombre text;
  v_id uuid;
begin
  perform privado.exigir_clave(p_clave);

  v_nombre := btrim(regexp_replace(normalize(coalesce(p_nombre, ''), NFC), '\s+', ' ', 'g'));
  if char_length(v_nombre) not between 1 and 30 then
    raise exception 'Escribe un nombre de 1 a 30 letras.';
  end if;

  if p_foto is not null and (
       char_length(p_foto) > 200000
       or p_foto !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
     ) then
    raise exception 'La foto no es válida o es demasiado grande.';
  end if;

  if (select count(*) from public.avatares) >= 60 then
    raise exception 'Ya se llegó al máximo de 60 avatares.';
  end if;

  begin
    insert into public.avatares (nombre, foto)
    values (v_nombre, p_foto)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay un avatar con ese nombre. Usa otro, por ejemplo con tu apellido.';
  end;

  return v_id;
end;
$$;

-- Guardar la lista de deseos (de 1 a 10). Reemplaza la anterior.
-- Cada deseo: { "texto": "...", "links": [...], "fotos": [...] }
-- En "fotos" va el id de una foto ya guardada, o una foto nueva (JPEG de menos de 150 KB).
create or replace function public.guardar_lista(p_clave text, p_id uuid, p_deseos jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_posicion bigint;
  v_texto text;
  v_links jsonb;
  v_fotos jsonb;
  v_valor jsonb;
  v_orden bigint;
  v_foto text;
begin
  perform privado.exigir_clave(p_clave);

  if p_deseos is null or jsonb_typeof(p_deseos) <> 'array' then
    raise exception 'La lista de deseos no es válida.';
  end if;
  if jsonb_array_length(p_deseos) not between 1 and 10 then
    raise exception 'La lista debe tener de 1 a 10 deseos.';
  end if;

  -- Bloquea el avatar para que dos aparatos no guarden a la vez.
  perform 1 from public.avatares where id = p_id for update;
  if not found then
    raise exception 'Ese avatar ya no existe.';
  end if;

  -- Si algo falla más adelante, todo esto se deshace.
  delete from public.deseos where avatar_id = p_id;
  update public.fotos set posicion = null, orden = null where avatar_id = p_id;

  for v_item, v_posicion in
    select t.valor, t.n from jsonb_array_elements(p_deseos) with ordinality as t(valor, n)
  loop
    if jsonb_typeof(v_item) <> 'object' or coalesce(jsonb_typeof(v_item -> 'texto'), '') <> 'string' then
      raise exception 'La lista de deseos no es válida.';
    end if;

    v_texto := btrim(v_item ->> 'texto');
    if char_length(v_texto) not between 1 and 200 then
      raise exception 'Cada deseo debe tener de 1 a 200 letras.';
    end if;

    v_links := coalesce(v_item -> 'links', '[]'::jsonb);
    v_fotos := coalesce(v_item -> 'fotos', '[]'::jsonb);
    if jsonb_typeof(v_links) <> 'array' or jsonb_typeof(v_fotos) <> 'array' then
      raise exception 'La lista de deseos no es válida.';
    end if;
    if jsonb_array_length(v_links) > 5 then
      raise exception 'Máximo 5 links por deseo.';
    end if;
    if jsonb_array_length(v_fotos) > 6 then
      raise exception 'Máximo 6 fotos por deseo.';
    end if;

    -- Solo direcciones http o https.
    if exists (
      select 1 from jsonb_array_elements(v_links) as l(valor)
      where jsonb_typeof(l.valor) <> 'string'
         or char_length(l.valor #>> '{}') > 2000
         or (l.valor #>> '{}') !~* '^https?://[^[:space:]]+$'
    ) then
      raise exception 'Un link no es válido. Debe empezar con http o https.';
    end if;

    insert into public.deseos (avatar_id, posicion, texto, links)
    values (p_id, v_posicion, v_texto,
            array(select t.valor from jsonb_array_elements_text(v_links) with ordinality as t(valor, n) order by t.n));

    for v_valor, v_orden in
      select t.valor, t.n from jsonb_array_elements(v_fotos) with ordinality as t(valor, n)
    loop
      if jsonb_typeof(v_valor) <> 'string' then
        raise exception 'Una foto no es válida.';
      end if;
      v_foto := v_valor #>> '{}';

      if v_foto ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        -- Foto que ya estaba guardada: solo se vuelve a colocar.
        update public.fotos set posicion = v_posicion, orden = v_orden
         where id = v_foto::uuid and avatar_id = p_id and posicion is null;
        if not found then
          raise exception 'Una foto ya no existe. Vuelve a abrir tu carpeta.';
        end if;
      else
        -- 150000 bytes en base64 son 200000 caracteres, más el encabezado.
        if char_length(v_foto) > 200023
           or v_foto !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
          raise exception 'Una foto no es válida o es demasiado grande.';
        end if;
        insert into public.fotos (avatar_id, posicion, orden, datos)
        values (p_id, v_posicion, v_orden, v_foto);
      end if;
    end loop;
  end loop;

  -- Las fotos que se quitaron se borran.
  delete from public.fotos where avatar_id = p_id and posicion is null;
end;
$$;

-- Borrar un perfil con todos sus deseos, fotos y links.
create or replace function public.borrar_avatar(p_clave text, p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform privado.exigir_clave(p_clave);
  delete from public.avatares where id = p_id;
  if not found then
    raise exception 'Ese avatar ya no existe.';
  end if;
end;
$$;

-- Permitir que la página (rol anon) llame SOLO a estas cinco funciones.
revoke execute on function public.listar_avatares(text) from public;
revoke execute on function public.ver_avatar(text, uuid) from public;
revoke execute on function public.crear_avatar(text, text, text) from public;
revoke execute on function public.guardar_lista(text, uuid, jsonb) from public;
revoke execute on function public.borrar_avatar(text, uuid) from public;

grant execute on function public.listar_avatares(text) to anon, authenticated;
grant execute on function public.ver_avatar(text, uuid) to anon, authenticated;
grant execute on function public.crear_avatar(text, text, text) to anon, authenticated;
grant execute on function public.guardar_lista(text, uuid, jsonb) to anon, authenticated;
grant execute on function public.borrar_avatar(text, uuid) to anon, authenticated;

-- Avisar a la API que hay funciones nuevas.
notify pgrst, 'reload schema';
