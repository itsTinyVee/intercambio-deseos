// Acceso a datos: lo único de la página que habla con Supabase.
// Solo llama a las cinco funciones SQL de supabase/schema.sql.
(function () {
  "use strict";

  class ErrorDatos extends Error {
    constructor(tipo, mensaje) {
      super(mensaje);
      this.tipo = tipo; // "config" | "red" | "clave" | "aviso" | "servidor"
    }
  }

  function configurado() {
    const c = window.CONFIG || {};
    return Boolean(c.SUPABASE_URL && c.SUPABASE_ANON_KEY);
  }

  async function llamar(funcion, parametros) {
    if (!configurado()) {
      throw new ErrorDatos("config", "Falta configurar Supabase en config.js.");
    }
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.CONFIG;
    const cabeceras = { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY };
    // Las claves antiguas (JWT) también van en Authorization.
    if (SUPABASE_ANON_KEY.startsWith("eyJ")) {
      cabeceras.Authorization = "Bearer " + SUPABASE_ANON_KEY;
    }

    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), 60000) /* las fotos tardan en subir */;
    let respuesta, cuerpo;
    try {
      respuesta = await fetch(`${SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/${funcion}`, {
        method: "POST",
        headers: cabeceras,
        body: JSON.stringify(parametros),
        signal: control.signal
      });
      const texto = await respuesta.text();
      cuerpo = texto ? JSON.parse(texto) : null;
    } catch (e) {
      throw new ErrorDatos("red", "No hay conexión. Revisa tu internet e inténtalo de nuevo.");
    } finally {
      clearTimeout(reloj);
    }

    if (respuesta.ok) return cuerpo;

    const mensaje = (cuerpo && cuerpo.message) || "";
    if (mensaje === "CLAVE_INVALIDA") {
      throw new ErrorDatos("clave", "Este enlace no es válido.");
    }
    // P0001 = mensajes escritos por nosotros en las funciones SQL.
    if (cuerpo && cuerpo.code === "P0001") {
      throw new ErrorDatos("aviso", mensaje);
    }
    throw new ErrorDatos("servidor", "Algo salió mal. Inténtalo de nuevo en un momento.");
  }

  window.Datos = {
    configurado,
    listar: (clave) => llamar("listar_avatares", { p_clave: clave }),
    ver: (clave, id) => llamar("ver_avatar", { p_clave: clave, p_id: id }),
    crear: (clave, nombre, foto) => llamar("crear_avatar", { p_clave: clave, p_nombre: nombre, p_foto: foto }),
    guardar: (clave, id, deseos) => llamar("guardar_lista", { p_clave: clave, p_id: id, p_deseos: deseos }),
    borrar: (clave, id) => llamar("borrar_avatar", { p_clave: clave, p_id: id })
  };
})();
