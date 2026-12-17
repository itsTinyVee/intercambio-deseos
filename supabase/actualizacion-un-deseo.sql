-- =====================================================================
--  Actualización: se puede guardar la lista con 1 deseo (hasta 10).
--  Cómo usarla: Supabase > SQL Editor > New query > pegar TODO > Run.
--  Solo cambia la función que guarda. No toca tablas, así que conserva
--  perfiles, deseos, fotos, links y la clave familiar.
--  Requiere haber ejecutado antes actualizacion.sql (o schema.sql).
-- =====================================================================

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

notify pgrst, 'reload schema';
