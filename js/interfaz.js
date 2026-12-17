// Interfaz: pantallas, botones y formularios.
// Todo texto escrito por la familia se pone con textContent (nunca como HTML).
(function () {
  "use strict";

  const app = document.getElementById("app");
  const MIN = 3, MAX = 10;
  const AVATARES = ["assets/avatar-1.svg", "assets/avatar-2.svg", "assets/avatar-3.svg"];
  let clave = "";
  let turno = 0; // evita que una respuesta lenta pise una pantalla más nueva

  // ---------- Memoria del dispositivo ----------
  const memoria = {
    leer(k, defecto) {
      try {
        const v = localStorage.getItem("intercambio." + k);
        return v === null ? defecto : JSON.parse(v);
      } catch { return defecto; }
    },
    poner(k, v) {
      try { localStorage.setItem("intercambio." + k, JSON.stringify(v)); return true; }
      catch { return false; /* modo privado o memoria llena */ }
    },
    borrar(k) {
      try { localStorage.removeItem("intercambio." + k); } catch { /* modo privado */ }
    }
  };
  let misIds = new Set(memoria.leer("mios", []));
  function esMio(id) { return misIds.has(id); }
  function hacerMio(id) {
    misIds.add(id);
    memoria.poner("mios", [...misIds]);
  }

  // ---------- Ayudas para crear elementos ----------
  function el(etiqueta, props, ...hijos) {
    const nodo = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "clase") nodo.className = v;
      else if (k === "texto") nodo.textContent = v;
      else if (typeof v === "function")nodo.addEventListener(k.slice(2), v);
      else nodo.setAttribute(k, v === true ? "" : v);
    }
    for (const h of hijos.flat()) {
      if (h !== null && h !== undefined && h !== false) nodo.append(h);
    }
    return nodo;
  }

  function boton(texto, accion, clase) {
    return el("button", { type: "button", clase: "boton " + (clase || ""), texto, alclick: accion });
  }

  function avatarPorDefecto(nombre) {
    let n = 0;
    for (const c of nombre) n = (n + c.codePointAt(0)) % AVATARES.length;
    return AVATARES[n];
  }

  // Solo se muestran fotos guardadas como JPEG dentro de la base de datos.
  const fotoValida = (f) => typeof f === "string" && f.startsWith("data:image/jpeg;base64,");

  function foto(persona, clase) {
    return el("img", { clase, src: fotoValida(persona.foto) ? persona.foto : avatarPorDefecto(persona.nombre), alt: "" });
  }

  let relojAviso;
  function aviso(mensaje) {
    const caja = document.getElementById("aviso");
    caja.textContent = mensaje;
    caja.hidden = false;
    clearTimeout(relojAviso);
    relojAviso = setTimeout(() => { caja.hidden = true; }, 6000);
  }

  function confirmar(titulo, texto, textoSi) {
    const d = document.getElementById("dialogo");
    document.getElementById("dialogo-titulo").textContent = titulo;
    document.getElementById("dialogo-texto").textContent = texto;
    document.getElementById("dialogo-si").textContent = textoSi;
    d.returnValue = "no";
    d.showModal();
    return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue === "si"), { once: true }));
  }

  function verEnGrande(deseo) {
    const img = document.getElementById("visor-foto");
    img.src = deseo.foto;
    img.alt = "Foto del deseo: " + deseo.texto;
    document.getElementById("visor-texto").textContent = deseo.texto;
    document.getElementById("visor").showModal();
  }
  // Tocar fuera de la foto también la cierra.
  document.getElementById("visor").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });

  function pintar(...nodos) {
    app.replaceChildren(...nodos);
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  }

  function mensajePantalla(titulo, texto, accion) {
    pintar(el("section", { clase: "vidrio centro" },
      el("h1", { texto: titulo }),
      el("p", { texto }),
      accion));
  }

  function mostrarError(error) {
    if (error.tipo === "clave") {
      memoria.borrar("clave");
      mensajePantalla("Este enlace no es válido",
        "Pide a tu familia el enlace correcto del intercambio y ábrelo completo.");
    } else if (error.tipo === "config") {
      mensajePantalla("Falta un paso", error.message);
    } else {
      mensajePantalla("Ups…", error.message, el("div", { clase: "acciones" },
        boton("Intentar de nuevo", dibujar),
        history.state && history.state.vista !== "portada" && volver()));
    }
  }

  // ---------- Navegación (la dirección no cambia: conserva la clave) ----------
  function ir(vista, id) {
    history.pushState({ vista, id }, "");
    dibujar();
  }
  function reemplazar(vista, id) {
    history.replaceState({ vista, id }, "");
    dibujar();
  }
  const volver = () => boton("← Volver al inicio", () => ir("portada"), "secundario volver");

  async function dibujar() {
    const miTurno = ++turno;
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    const estado = history.state || { vista: "portada" };
    if (!clave) {
      mensajePantalla("Intercambio 2026",
        "Para entrar, abre el enlace completo que te mandó tu familia.");
      return;
    }
    if (estado.vista === "crear") return pantallaCrear();
    pintar(el("p", { clase: "cargando", texto: "Cargando…" }));
    try {
      if (estado.vista === "portada") {
        const lista = await Datos.listar(clave);
        if (miTurno === turno) pantallaPortada(lista);
      } else {
        const persona = await Datos.ver(clave, estado.id);
        if (miTurno !== turno) return;
        if (estado.vista === "editar" && esMio(persona.id)) pantallaEditar(persona);
        else pantallaVer(persona);
      }
    } catch (error) {
      if (miTurno === turno) mostrarError(error);
    }
  }

  // ---------- Portada ----------
  function diasParaNavidad() {
    const hoy = new Date();
    const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    return Math.round((new Date(2026, 11, 24) - inicio) / 86400000);
  }

  function pantallaPortada(lista) {
    const dias = diasParaNavidad();
    const listos = lista.filter((p) => p.total >= MIN).length;

    const heroe = el("header", { clase: "vidrio heroe" },
      el("p", { clase: "sobretitulo", texto: "Lista de deseos de la familia" }),
      el("h1", {}, "Intercambio ", el("span", { texto: "2026" })),
      el("p", { texto: "Crea tu avatar, escribe lo que te gustaría recibir y mira los deseos de los demás." }),
      boton("✨ Crear mi avatar", () => ir("crear"), "grande"));

    const datos = el("div", { clase: "datos" },
      el("div", { clase: "vidrio dato vino" },
        dias > 0
          ? [el("strong", { texto: String(dias) }), el("span", { texto: dias === 1 ? "día para Nochebuena" : "días para Nochebuena" })]
          : [el("strong", { texto: "🎄" }), el("span", { texto: "¡Feliz Navidad!" })]),
      el("div", { clase: "vidrio dato" },
        el("strong", { texto: `${listos}/${lista.length}` }),
        el("span", { texto: "listas completas" })));

    const tarjetas = lista.map((p) =>
      el("li", {},
        el("button", { type: "button", clase: "tarjeta", alclick: () => ir("ver", p.id) },
          foto(p, "tarjeta-foto"),
          el("span", { clase: "tarjeta-pie" },
            el("span", { clase: "tarjeta-nombre", texto: p.nombre }),
            el("span", { clase: "tarjeta-estado", texto: p.total ? `🎁 ${p.total} deseos` : "Sin deseos aún" })),
          esMio(p.id) && el("span", { clase: "insignia", texto: "Tú" }))));

    pintar(
      el("div", { clase: "arriba" }, heroe, datos),
      el("section", { clase: "familia" },
        el("h2", { texto: "La familia" }),
        lista.length
          ? el("ul", { clase: "cuadricula" }, tarjetas)
          : el("p", { clase: "vidrio centro", texto: "Todavía no hay avatares. ¡Sé la primera persona en crear el tuyo!" })));
  }

  // ---------- Crear avatar ----------
  // Abre la foto elegida (el navegador ya la endereza si se tomó de lado).
  async function conImagen(archivo, usar) {
    const url = URL.createObjectURL(archivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return usar(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Foto de avatar: recorta al centro en cuadro y reduce a 300 px como máximo.
  function comprimirAvatar(archivo) {
    return conImagen(archivo, (img) => {
      const corte = Math.min(img.naturalWidth, img.naturalHeight);
      const lado = Math.min(300, corte);
      const lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = lado;
      const c = lienzo.getContext("2d");
      c.fillStyle = "#fff";
      c.fillRect(0, 0, lado, lado);
      c.drawImage(img, (img.naturalWidth - corte) / 2, (img.naturalHeight - corte) / 2, corte, corte, 0, 0, lado, lado);
      return lienzo.toDataURL("image/jpeg", 0.8);
    });
  }

  // Foto de un deseo: sin recortar, máximo 800 px y menos de 150 KB.
  function comprimirDeseo(archivo) {
    return conImagen(archivo, (img) => {
      const lienzo = document.createElement("canvas");
      for (let maximo = 800; maximo >= 200; maximo = Math.round(maximo * 0.8)) {
        const escala = Math.min(1, maximo / Math.max(img.naturalWidth, img.naturalHeight));
        lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
        lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
        const c = lienzo.getContext("2d");
        c.fillStyle = "#fff";
        c.fillRect(0, 0, lienzo.width, lienzo.height);
        c.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        for (const calidad of [0.82, 0.7, 0.58, 0.46]) {
          const datos = lienzo.toDataURL("image/jpeg", calidad);
          const bytes = (datos.length - datos.indexOf(",") - 1) * 0.75;
          if (bytes < 150000) return datos;
        }
      }
      throw new Error("La foto no se pudo reducir lo suficiente.");
    });
  }

  function pantallaCrear() {
    let fotoLista = null;
    let procesando = Promise.resolve();

    const vista = el("img", { clase: "vista-previa", src: AVATARES[0], alt: "Vista previa de tu avatar" });
    const nombre = el("input", { id: "nombre", type: "text", maxlength: "30", required: true,
      autocomplete: "off", placeholder: "Por ejemplo: Abuela Rosa",
      alinput: () => { if (!fotoLista) vista.src = avatarPorDefecto(nombre.value.trim()); } });
    const archivo = el("input", { id: "foto", type: "file", accept: "image/*", clase: "oculto",
      alchange: () => {
        const f = archivo.files[0];
        if (!f) return;
        procesando = comprimirAvatar(f).then((datos) => { fotoLista = datos; vista.src = datos; })
          .catch(() => aviso("No pude abrir esa foto. Prueba con otra."));
      } });
    const enviar = el("button", { type: "submit", clase: "boton grande", texto: "Crear y escribir mis deseos" });
    const error = el("p", { clase: "error", role: "alert" });

    const formulario = el("form", { clase: "vidrio centro formulario", novalidate: true,
      alsubmit: async (e) => {
        e.preventDefault();
        const n = nombre.value.replace(/\s+/g, " ").trim();
        error.textContent = "";
        if (!n) { error.textContent = "Escribe tu nombre."; nombre.focus(); return; }
        enviar.disabled = true;
        enviar.textContent = "Creando…";
        try {
          await procesando;
          const id = await Datos.crear(clave, n, fotoLista);
          hacerMio(id);
          reemplazar("editar", id); // se abre su carpeta
        } catch (err) {
          if (err.tipo === "clave") return mostrarError(err);
          error.textContent = err.message;
          enviar.disabled = false;
          enviar.textContent = "Crear y escribir mis deseos";
        }
      } },
      el("h1", { texto: "Crear mi avatar" }),
      vista,
      el("label", { for: "foto", clase: "boton secundario", tabindex: "0",
        alkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); archivo.click(); } },
        texto: "📷 Elegir foto (opcional)" }),
      archivo,
      el("label", { for: "nombre", clase: "etiqueta", texto: "¿Cómo te llamas?" }),
      nombre,
      error,
      enviar);

    pintar(volver(), formulario);
  }

  // ---------- Ver deseos ----------
  function encabezado(persona, titulo) {
    return el("div", { clase: "vidrio carpeta-cabeza" },
      foto(persona, "carpeta-foto"),
      el("div", {},
        el("p", { clase: "sobretitulo", texto: titulo }),
        el("h1", { texto: persona.nombre })));
  }

  function pantallaVer(persona) {
    const deseos = persona.deseos.map((d, i) =>
      el("li", { clase: "vidrio tarjeta-deseo" },
        fotoValida(d.foto) && el("button", { type: "button", clase: "deseo-foto",
          "aria-label": "Ver en grande la foto del deseo " + (i + 1), alclick: () => verEnGrande(d) },
          el("img", { src: d.foto, alt: "Foto del deseo: " + d.texto }),
          el("span", { clase: "lupa", texto: "🔍 Ver en grande" })),
        el("div", { clase: "deseo" },
          el("span", { clase: "numero", texto: String(i + 1) }),
          el("div", { clase: "deseo-cuerpo" }, el("p", { texto: d.texto })))));

    let accion;
    if (esMio(persona.id)) {
      accion = boton("✏️ Editar mis deseos", () => ir("editar", persona.id), "grande");
    } else {
      accion = el("button", { type: "button", clase: "discreto", texto: "Soy yo, cambié de celular",
        alclick: async () => {
          const si = await confirmar("¿De verdad eres tú?",
            `Este aparato podrá editar los deseos de ${persona.nombre}. Acepta solo si ese avatar es tuyo.`,
            "Sí, soy yo");
          if (!si) return;
          hacerMio(persona.id);
          aviso("Listo. Ya puedes editar tu lista en este aparato.");
          dibujar();
        } });
    }

    pintar(
      volver(),
      encabezado(persona, "Los deseos de"),
      deseos.length
        ? el("ol", { clase: "deseos tarjetas-deseos" }, deseos)
        : el("p", { clase: "vidrio centro", texto: "Todavía no ha escrito sus deseos." }),
      el("div", { clase: "acciones" }, accion));
  }

  // ---------- Editar deseos ----------
  function pantallaEditar(persona) {
    const claveBorrador = "borrador." + persona.id;
    const guardados = persona.deseos;
    const borrador = memoria.leer(claveBorrador, null);
    let filas = (Array.isArray(borrador) ? borrador : guardados)
      .slice(0, MAX).map((d) => ({ texto: d.texto || "", foto: fotoValida(d.foto) ? d.foto : null }));
    while (filas.length < MIN) filas.push({ texto: "", foto: null });
    const pendientes = new Set(); // fotos que se están reduciendo
    const pintores = new Map();   // cómo volver a dibujar la foto de cada fila

    const lista = el("ol", { clase: "deseos" });
    const error = el("p", { clase: "error", role: "alert" });
    const agregar = boton("➕ Agregar otro", () => {
      filas.push({ texto: "", foto: null });
      recordar();
      pintarFilas();
      lista.lastElementChild.querySelector("textarea").focus();
    }, "secundario");
    const guardar = el("button", { type: "submit", clase: "boton grande", texto: "💾 Guardar mi lista" });
    // Borrador por si se cierra la página; si no cabe, no se deja uno viejo.
    const recordar = () => { if (!memoria.poner(claveBorrador, filas)) memoria.borrar(claveBorrador); };

    // Botón "Agregar foto", vista previa y opciones para cambiarla o quitarla.
    function zonaFoto(fila, i) {
      const zona = el("div", { clase: "zona-foto" });
      let eligiendo = false;

      // Dos selectores: en algunos Android la galería no ofrece la cámara.
      const selector = (camara) => {
        const entrada = el("input", { type: "file", accept: "image/*", clase: "oculto", tabindex: "-1",
          capture: camara ? "environment" : null, id: (camara ? "camara-" : "galeria-") + i,
          alchange: () => {
            const archivo = entrada.files[0];
            if (!archivo) return;
            fila.procesando = true;
            eligiendo = false;
            pintar();
            const tarea = comprimirDeseo(archivo)
              .then((datos) => { fila.foto = datos; recordar(); })
              .catch(() => aviso("No pude abrir esa foto. Prueba con otra."))
              .finally(() => {
                fila.procesando = false;
                pendientes.delete(tarea);
                pintores.get(fila)?.();
              });
            pendientes.add(tarea);
          } });
        return entrada;
      };
      const camara = selector(true), galeria = selector(false);

      function pintar() {
        const partes = [];
        if (fila.procesando) {
          partes.push(el("p", { clase: "cargando", role: "status", texto: "Preparando la foto…" }));
        } else {
          if (fila.foto) {
            partes.push(el("img", { clase: "previa", src: fila.foto, alt: `Foto del deseo ${i + 1}` }));
          }
          if (eligiendo) {
            partes.push(
              boton("📷 Tomar foto", () => camara.click(), "secundario ancho"),
              boton("🖼️ Elegir de la galería", () => galeria.click(), "secundario ancho"),
              el("button", { type: "button", clase: "discreto", texto: "Cancelar",
                alclick: () => { eligiendo = false; pintar(); } }));
          } else {
            partes.push(boton(fila.foto ? "🔄 Cambiar foto" : "📷 Agregar foto",
              () => { eligiendo = true; pintar(); zona.querySelector(".boton").focus(); }, "secundario ancho"));
            if (fila.foto) {
              partes.push(el("button", { type: "button", clase: "boton quitar ancho", texto: "🗑️ Quitar foto",
                alclick: () => { fila.foto = null; recordar(); pintar(); } }));
            }
          }
        }
        zona.replaceChildren(camara, galeria, ...partes);
      }

      pintores.set(fila, pintar);
      pintar();
      return zona;
    }

    function pintarFilas() {
      lista.replaceChildren(...filas.map((fila, i) => {
        const idTexto = "texto-" + i;
        const texto = el("textarea", { id: idTexto, rows: "2", maxlength: "200",
          placeholder: "Por ejemplo: una bufanda color vino",
          alinput: () => { fila.texto = texto.value; recordar(); } });
        texto.value = fila.texto;
        return el("li", { clase: "vidrio deseo" },
          el("span", { clase: "numero", texto: String(i + 1) }),
          el("div", { clase: "deseo-cuerpo" },
            el("label", { for: idTexto, clase: "etiqueta", texto: i < MIN ? `Deseo ${i + 1}` : `Deseo ${i + 1} (extra)` }),
            texto,
            el("p", { clase: "etiqueta chica", texto: "Foto (opcional): lo que quieres o cómo lo quieres" }),
            zonaFoto(fila, i),
            i >= MIN && el("button", { type: "button", clase: "discreto", texto: "Quitar este deseo",
              alclick: () => { filas.splice(i, 1); recordar(); pintarFilas(); } })));
      }));
      agregar.hidden = filas.length >= MAX;
    }

    const formulario = el("form", { novalidate: true,
      alsubmit: async (e) => {
        e.preventDefault();
        error.textContent = "";
        guardar.disabled = true;
        guardar.textContent = "Preparando fotos…";
        await Promise.all(pendientes);
        guardar.disabled = false;
        guardar.textContent = "💾 Guardar mi lista";
        const limpios = [];
        for (let i = 0; i < filas.length; i++) {
          const texto = filas[i].texto.trim();
          let problema = "";
          if (!texto && i < MIN) problema = `Falta escribir el deseo ${i + 1}. Los primeros ${MIN} son obligatorios.`;
          else if (!texto && filas[i].foto) problema = `Escribe qué es el deseo ${i + 1}.`;
          if (problema) {
            error.textContent = problema;
            document.getElementById("texto-" + i).focus();
            return;
          }
          if (texto) limpios.push({ texto, foto: filas[i].foto });
        }
        guardar.disabled = true;
        guardar.textContent = "Guardando…";
        try {
          await Datos.guardar(clave, persona.id, limpios);
          memoria.borrar(claveBorrador);
          aviso("🎄 ¡Tu lista quedó guardada!");
          reemplazar("ver", persona.id);
        } catch (err) {
          if (err.tipo === "clave") return mostrarError(err);
          error.textContent = err.message;
          guardar.disabled = false;
          guardar.textContent = "💾 Guardar mi lista";
        }
      } },
      lista,
      el("div", { clase: "acciones" }, agregar, error, guardar));

    pintarFilas();
    pintar(
      volver(),
      encabezado(persona, "Mi carpeta de deseos"),
      el("p", { clase: "vidrio nota", texto: `Escribe al menos ${MIN} deseos (puedes poner hasta ${MAX}). Al final toca “Guardar mi lista”.` }),
      formulario);
  }

  // ---------- Arranque ----------
  function leerClave() {
    const deLaDireccion = new URLSearchParams(location.hash.slice(1)).get("k");
    if (deLaDireccion) {
      memoria.poner("clave", deLaDireccion);
      return deLaDireccion;
    }
    const recordada = memoria.leer("clave", "");
    if (recordada) history.replaceState(history.state, "", "#k=" + encodeURIComponent(recordada));
    return recordada;
  }

  window.addEventListener("popstate", () => { clave = leerClave(); dibujar(); });
  window.addEventListener("hashchange", () => { clave = leerClave(); dibujar(); });

  clave = leerClave();
  if (!history.state) history.replaceState({ vista: "portada" }, "");
  dibujar();
})();
