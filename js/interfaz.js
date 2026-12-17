// Interfaz: pantallas, botones y formularios.
// Todo texto escrito por la familia se pone con textContent (nunca como HTML).
(function () {
  "use strict";

  const app = document.getElementById("app");
  const MAX = 10; // se guarda con 1 deseo o más
  const MAX_FOTOS = 6, MAX_LINKS = 5;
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

  // Solo direcciones http o https. Devuelve la dirección limpia o null.
  function limpiarLink(escrito) {
    let t = String(escrito).trim();
    const pegado = t.match(/https?:\/\/\S+/i); // "Mira esto https://..." al compartir desde una app
    if (pegado) t = pegado[0];
    else {
      if (/\s/.test(t) || /^[a-z][a-z0-9+.-]*:/i.test(t)) return null;
      if (!/^[^/?#]+\.[a-z]{2,}([/?#]|$)/i.test(t)) return null;
      t = "https://" + t;
    }
    try {
      const u = new URL(t);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return u.href.length <= 2000 ? u.href : null;
    } catch { return null; }
  }

  const sitio = (link) => new URL(link).hostname.replace(/^(www|m)\./, "");

  function botonLink(link) {
    return el("a", { clase: "enlace", href: link, target: "_blank", rel: "noopener noreferrer",
      "aria-label": `Abrir ${sitio(link)} en otra pestaña` },
      el("span", { texto: "🔗 " + sitio(link) }));
  }

  // ---------- Foto en grande ----------
  const visor = document.getElementById("visor");
  let album = { fotos: [], texto: "", actual: 0 };
  function mostrarFoto(n) {
    const total = album.fotos.length;
    album.actual = (n + total) % total;
    const img = document.getElementById("visor-foto");
    img.src = album.fotos[album.actual];
    img.alt = "Foto del deseo: " + album.texto;
    document.getElementById("visor-cuenta").textContent = total > 1 ? `Foto ${album.actual + 1} de ${total}` : "";
    document.getElementById("visor-texto").textContent = album.texto;
    visor.querySelector(".visor-botones").hidden = total < 2;
  }
  function verEnGrande(fotos, n, texto) {
    album = { fotos, texto, actual: 0 };
    mostrarFoto(n);
    visor.showModal();
  }
  document.getElementById("visor-anterior").addEventListener("click", () => mostrarFoto(album.actual - 1));
  document.getElementById("visor-siguiente").addEventListener("click", () => mostrarFoto(album.actual + 1));
  visor.addEventListener("keydown", (e) => {
    if (album.fotos.length < 2) return;
    if (e.key === "ArrowLeft") mostrarFoto(album.actual - 1);
    if (e.key === "ArrowRight") mostrarFoto(album.actual + 1);
  });
  // Tocar fuera de la foto también la cierra.
  visor.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });

  // ---------- Detalle de un deseo ----------
  const detalle = document.getElementById("detalle");
  function verDeseo(numero, texto, fotos, links) {
    document.getElementById("detalle-numero").textContent = "Deseo " + numero;
    document.getElementById("detalle-texto").textContent = texto;
    const zonaFotos = document.getElementById("detalle-fotos");
    zonaFotos.replaceChildren(...fotos.map((datos, n) =>
      el("button", { type: "button", clase: "miniatura", "aria-label": `Ver en grande la foto ${n + 1}`,
        alclick: () => verEnGrande(fotos, n, texto) },
        el("img", { src: datos, alt: "" }))));
    zonaFotos.hidden = !fotos.length;
    const zonaLinks = document.getElementById("detalle-links");
    zonaLinks.replaceChildren(...links.map(botonLink));
    zonaLinks.hidden = !links.length;
    detalle.showModal();
    detalle.scrollTop = 0;
  }
  detalle.addEventListener("click", (e) => { if (e.target === detalle) detalle.close(); });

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
  const volver = () => boton("← Inicio", () => ir("portada"), "secundario volver");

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
    const listos = lista.filter((p) => p.total >= 1).length;

    // Quien ya tiene avatar en este aparato ve primero sus deseos.
    const mio = lista.find((p) => esMio(p.id));
    const heroe = el("header", { clase: "vidrio heroe" },
      el("h1", {}, "Intercambio ", el("span", { texto: "2026" })),
      el("div", { clase: "pasos" },
        el("h2", { texto: "¿Cómo le hacemos?" }),
        // Solo decorativo: no marca avance ni se puede tocar.
        el("ol", { clase: "ruta" },
          [["avatar", "Crea tu avatar"], ["regalo", "Pide tus cositas"], ["listo", "Guarda tu lista"]].map(([dibujo, texto]) =>
            el("li", {},
              el("span", { clase: "ruta-circulo" }, el("img", { src: `assets/paso-${dibujo}.svg`, alt: "" })),
              el("span", { texto })))),
        el("p", { texto: "Para ver qué quiere alguien, toca su foto." })),
      ...(mio
        ? [boton("🎁 Mis deseos", () => ir("editar", mio.id), "entrar"),
           el("button", { type: "button", clase: "discreto", texto: "Crear otro avatar", alclick: () => ir("crear") })]
        : [boton("✨ Crear mi avatar", () => ir("crear"), "entrar")]));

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
            el("span", { clase: "tarjeta-estado", texto: p.total ? `🎁 ${p.total} ${p.total === 1 ? "deseo" : "deseos"}` : "Sin deseos aún" })),
          esMio(p.id) && el("span", { clase: "insignia", texto: "Tú" }))));

    pintar(el("div", { clase: "portada" },
      el("div", { clase: "arriba" }, heroe, datos),
      el("section", { clase: "familia" },
        el("h2", { texto: "La familia" }),
        lista.length
          ? el("ul", { clase: "cuadricula" }, tarjetas)
          : el("p", { clase: "vidrio centro", texto: "Todavía no hay avatares. ¡Sé la primera persona en crear el tuyo!" }))));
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
      autocomplete: "off", enterkeyhint: "done", placeholder: "Ej.: Abuela Rosa",
      alinput: () => { if (!fotoLista) vista.src = avatarPorDefecto(nombre.value.trim()); } });
    const archivo = el("input", { id: "foto", type: "file", accept: "image/*", clase: "oculto",
      alchange: () => {
        const f = archivo.files[0];
        if (!f) return;
        procesando = comprimirAvatar(f).then((datos) => { fotoLista = datos; vista.src = datos; })
          .catch(() => aviso("No pude abrir esa foto. Prueba con otra."));
      } });
    const enviar = el("button", { type: "submit", clase: "boton grande", texto: "Continuar" });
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
          enviar.textContent = "Continuar";
        }
      } },
      el("h1", { texto: "Crear mi avatar" }),
      vista,
      el("label", { for: "foto", clase: "boton secundario", tabindex: "0",
        alkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); archivo.click(); } },
        texto: "📷 Foto (opcional)" }),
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
    const deseos = persona.deseos.map((d, i) => {
      const fotos = (d.fotos || []).map((f) => f.datos).filter(fotoValida);
      const links = (d.links || []).map(limpiarLink).filter(Boolean);
      // Tarjeta pareja: primera foto (o un regalo), número y texto. El resto va en el detalle.
      return el("li", {},
        el("button", { type: "button", clase: "deseo-tarjeta", alclick: () => verDeseo(i + 1, d.texto, fotos, links) },
          el("span", { clase: "deseo-portada" },
            el("img", { src: fotos[0] || "assets/regalo.svg", alt: "" }),
            fotos.length > 1 && el("span", { clase: "mas", texto: "+" + (fotos.length - 1) })),
          el("span", { clase: "deseo-pie" },
            el("span", { clase: "numero", texto: String(i + 1) }),
            el("span", { clase: "deseo-texto", texto: d.texto }))));
    });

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
      el("div", { clase: esMio(persona.id) ? "barra" : "acciones" }, accion));
  }

  // ---------- Editar deseos ----------
  function pantallaEditar(persona) {
    const claveBorrador = "borrador." + persona.id;
    const guardadas = new Map(); // fotos que ya están en la base: id -> datos
    for (const d of persona.deseos) for (const f of d.fotos || []) guardadas.set(f.id, f.datos);

    // Convierte lo guardado (o el borrador) a las filas del formulario.
    function aFila(d) {
      const fotos = (d.fotos || (d.foto ? [{ datos: d.foto }] : [])).map((f) =>
        f.id ? (guardadas.has(f.id) ? { id: f.id, datos: guardadas.get(f.id) } : null)
             : (fotoValida(f.datos) ? { datos: f.datos } : null)).filter(Boolean);
      return {
        texto: d.texto || "",
        fotos: fotos.slice(0, MAX_FOTOS),
        links: (d.links || []).map(limpiarLink).filter(Boolean).slice(0, MAX_LINKS),
        menu: null, linkEscrito: "", preparando: 0
      };
    }
    const filaVacia = () => aFila({});

    const borrador = memoria.leer(claveBorrador, null);
    const filas = (Array.isArray(borrador) ? borrador : persona.deseos).map(aFila)
      .filter((f) => f.texto.trim() || f.fotos.length || f.links.length).slice(0, MAX);
    if (!filas.length) filas.push(filaVacia());
    const pendientes = new Set(); // fotos que se están reduciendo
    const pintores = new Map();   // cómo volver a dibujar los adjuntos de cada fila

    const lista = el("ol", { clase: "deseos" });
    const error = el("p", { clase: "error", role: "alert" });
    const agregar = boton("➕ Agregar otro", () => {
      filas.push(filaVacia());
      recordar();
      pintarFilas();
      lista.lastElementChild.querySelector("textarea").focus();
    }, "secundario");
    const guardar = el("button", { type: "submit", clase: "boton grande", texto: "💾 Guardar mi lista" });

    // Borrador por si se cierra la página. De las fotos ya guardadas basta el id.
    // Si las fotos nuevas no caben en la memoria, se conserva al menos lo demás.
    function recordar() {
      const copia = (conNuevas) => filas.map((f) => ({
        texto: f.texto, links: f.links,
        fotos: f.fotos.filter((x) => x.id || conNuevas).map((x) => x.id ? { id: x.id } : { datos: x.datos })
      }));
      if (!memoria.poner(claveBorrador, copia(true)) && !memoria.poner(claveBorrador, copia(false))) {
        memoria.borrar(claveBorrador);
      }
    }

    // Miniaturas y links ya adjuntos, y el botón "Adjuntar".
    function zonaAdjuntos(fila, i) {
      const zona = el("div", { clase: "adjuntos" });

      // Dos selectores: en algunos Android la galería no ofrece la cámara.
      const selector = (camara) => {
        const entrada = el("input", { type: "file", accept: "image/*", clase: "oculto", tabindex: "-1",
          capture: camara ? "environment" : null, multiple: !camara,
          id: (camara ? "camara-" : "galeria-") + i,
          alchange: () => {
            const elegidas = [...entrada.files];
            entrada.value = "";
            if (elegidas.length) agregarFotos(elegidas);
          } });
        return entrada;
      };
      const camara = selector(true), galeria = selector(false);

      function agregarFotos(archivos) {
        const libres = MAX_FOTOS - fila.fotos.length - fila.preparando;
        if (archivos.length > libres) aviso(`Máximo ${MAX_FOTOS} fotos por deseo. Se agregaron las primeras ${libres}.`);
        const usar = archivos.slice(0, libres);
        fila.preparando += usar.length;
        fila.menu = null;
        redibujar();
        const tarea = (async () => {
          for (const archivo of usar) { // una por una, para no cansar al teléfono
            try { fila.fotos.push({ datos: await comprimirDeseo(archivo) }); recordar(); }
            catch { aviso("No pude abrir una foto. Prueba con otra."); }
            fila.preparando--;
            pintores.get(fila)?.();
          }
        })().finally(() => pendientes.delete(tarea));
        pendientes.add(tarea);
      }

      function agregarLink() {
        const link = limpiarLink(fila.linkEscrito);
        if (!link) return aviso("Ese link no es válido. Copia la dirección completa (empieza con http o https).");
        if (!fila.links.includes(link)) fila.links.push(link);
        fila.linkEscrito = "";
        fila.menu = null;
        recordar();
        redibujar();
      }

      const cancelar = () => el("button", { type: "button", clase: "discreto", texto: "Cancelar",
        alclick: () => { fila.menu = null; fila.linkEscrito = ""; redibujar(); } });

      // Los botones se vuelven a crear: se deja el cursor en el primero útil.
      const abrirMenu = (cual) => {
        fila.menu = cual;
        redibujar();
        zona.querySelector(".panel input, .panel .boton:not(:disabled), .adjuntar")?.focus();
      };

      function redibujar() {
        const partes = [];
        const fotosLlenas = fila.fotos.length + fila.preparando >= MAX_FOTOS;
        const linksLlenos = fila.links.length >= MAX_LINKS;

        if (fila.fotos.length) {
          partes.push(el("div", { clase: "miniaturas" }, fila.fotos.map((f, n) =>
            el("div", { clase: "miniatura" },
              el("img", { src: f.datos, alt: `Foto ${n + 1} del deseo ${i + 1}` }),
              el("button", { type: "button", clase: "equis", texto: "✕ Quitar",
                "aria-label": `Quitar la foto ${n + 1} del deseo ${i + 1}`,
                alclick: () => { fila.fotos.splice(n, 1); recordar(); redibujar(); } })))));
        }
        if (fila.preparando) {
          partes.push(el("p", { clase: "preparando", role: "status", texto: "Preparando fotos…" }));
        }
        if (fila.links.length) {
          partes.push(el("ul", { clase: "links-editar" }, fila.links.map((link, n) =>
            el("li", {},
              botonLink(link),
              el("button", { type: "button", clase: "boton quitar chico", texto: "✕",
                "aria-label": `Quitar el link de ${sitio(link)}`,
                alclick: () => { fila.links.splice(n, 1); recordar(); redibujar(); } })))));
        }

        if (fila.menu === "adjuntar") {
          partes.push(el("div", { clase: "panel" },
            el("button", { type: "button", clase: "boton secundario ancho", disabled: fotosLlenas,
              texto: fotosLlenas ? `Ya hay ${MAX_FOTOS} fotos` : "📷 Foto", alclick: () => abrirMenu("foto") }),
            el("button", { type: "button", clase: "boton secundario ancho", disabled: linksLlenos,
              texto: linksLlenos ? `Ya hay ${MAX_LINKS} links` : "🔗 Link", alclick: () => abrirMenu("link") }),
            cancelar()));
        } else if (fila.menu === "foto") {
          partes.push(el("div", { clase: "panel" },
            boton("📷 Tomar foto", () => camara.click(), "secundario ancho"),
            boton("🖼️ Elegir de la galería", () => galeria.click(), "secundario ancho"),
            cancelar()));
        } else if (fila.menu === "link") {
          const campo = el("input", { type: "url", id: "link-" + i, inputmode: "url", autocomplete: "off",
            placeholder: "Pega aquí el link", "aria-label": "Link de lo que quieres",
            enterkeyhint: "done",
            alinput: () => { fila.linkEscrito = campo.value; },
            alkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); agregarLink(); } } });
          campo.value = fila.linkEscrito;
          partes.push(el("div", { clase: "panel" },
            campo,
            boton("Agregar link", agregarLink, "secundario ancho"),
            cancelar()));
        } else {
          partes.push(boton("📎 Adjuntar foto o link", () => abrirMenu("adjuntar"), "secundario ancho adjuntar"));
        }
        zona.replaceChildren(camara, galeria, ...partes);
      }

      pintores.set(fila, redibujar);
      redibujar();
      return zona;
    }

    function pintarFilas() {
      lista.replaceChildren(...filas.map((fila, i) => {
        const idTexto = "texto-" + i;
        const texto = el("textarea", { id: idTexto, rows: "2", maxlength: "200",
          placeholder: "Ej.: una bufanda", enterkeyhint: "done",
          alinput: () => { fila.texto = texto.value; recordar(); } });
        texto.value = fila.texto;
        return el("li", { clase: "vidrio deseo" },
          el("span", { clase: "numero", texto: String(i + 1) }),
          el("div", { clase: "deseo-cuerpo" },
            el("label", { for: idTexto, clase: "etiqueta", texto: `Deseo ${i + 1}` }),
            texto,
            zonaAdjuntos(fila, i),
            filas.length > 1 && el("button", { type: "button", clase: "discreto", texto: "Quitar este deseo",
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
          const fila = filas[i];
          const texto = fila.texto.trim();
          // Un link escrito pero sin tocar "Agregar link" también cuenta.
          if (fila.linkEscrito.trim()) {
            const link = limpiarLink(fila.linkEscrito);
            if (!link || (fila.links.length >= MAX_LINKS && !fila.links.includes(link))) {
              error.textContent = `Revisa el link del deseo ${i + 1}: no es válido.`;
              document.getElementById("link-" + i)?.focus();
              return;
            }
            if (!fila.links.includes(link)) fila.links.push(link);
            fila.linkEscrito = "";
            fila.menu = null;
            recordar();
            pintores.get(fila)?.();
          }
          // Los campos en blanco se ignoran; uno con fotos o links necesita texto.
          if (!texto && (fila.fotos.length || fila.links.length)) {
            error.textContent = `Escribe qué es el deseo ${i + 1}.`;
            document.getElementById("texto-" + i).focus();
            return;
          }
          if (texto) limpios.push({ texto, links: fila.links, fotos: fila.fotos.map((f) => f.id || f.datos) });
        }
        if (!limpios.length) {
          error.textContent = "Escribe al menos un deseo.";
          document.getElementById("texto-0").focus();
          return;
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
      el("div", { clase: "acciones" }, agregar, error),
      el("div", { clase: "barra" }, guardar));

    const borrarPerfil = boton("🗑️ Borrar perfil", async () => {
      const si = await confirmar(`¿Borrar el perfil de ${persona.nombre}?`,
        `Se borrarán el avatar de ${persona.nombre} y todos sus deseos, fotos y links. Esto no se puede deshacer.`,
        "Sí, borrar");
      if (!si) return;
      borrarPerfil.disabled = true;
      try {
        await Datos.borrar(clave, persona.id);
        memoria.borrar(claveBorrador);
        misIds.delete(persona.id);
        memoria.poner("mios", [...misIds]);
        aviso(`Se borró el perfil de ${persona.nombre}.`);
        reemplazar("portada");
      } catch (err) {
        if (err.tipo === "clave") return mostrarError(err);
        aviso(err.message);
        borrarPerfil.disabled = false;
      }
    }, "quitar");

    pintarFilas();
    pintar(
      volver(),
      encabezado(persona, "Mi carpeta de deseos"),
      formulario,
      el("div", { clase: "zona-borrar" }, borrarPerfil));
  }

  // ---------- Teclado del celular ----------
  // Mientras se escribe, la barra de abajo deja de flotar para no tapar el campo,
  // y el campo se acomoda en la parte visible.
  const esCampo = (n) => n instanceof Element && n.matches("textarea, input[type=text], input[type=url]");
  const vista = window.visualViewport;
  let altoCompleto = 0, anchoVisto = 0, huboTeclado = false;
  function escribiendo(si) { document.body.classList.toggle("escribiendo", si); }
  function acomodar() {
    const campo = document.activeElement;
    if (esCampo(campo)) campo.scrollIntoView({ block: "center" });
  }
  function medir() {
    if (!vista) return;
    if (vista.width !== anchoVisto) { anchoVisto = vista.width; altoCompleto = 0; } // giró el aparato
    altoCompleto = Math.max(altoCompleto, vista.height);
    const abierto = altoCompleto - vista.height > 150;
    if (abierto) { huboTeclado = true; escribiendo(esCampo(document.activeElement)); acomodar(); }
    else if (huboTeclado) { huboTeclado = false; escribiendo(false); } // se cerró el teclado
  }
  document.addEventListener("focusin", (e) => {
    if (!esCampo(e.target)) return;
    escribiendo(true);
    setTimeout(acomodar, 300); // da tiempo a que suba el teclado
  });
  // Con pausa: si no, la barra reaparecería justo debajo del dedo.
  document.addEventListener("focusout", () => setTimeout(() => {
    if (!esCampo(document.activeElement)) escribiendo(false);
  }, 250));
  if (vista) { vista.addEventListener("resize", medir); medir(); }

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
