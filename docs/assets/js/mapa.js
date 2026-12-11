/* ============================================================
   La Lanza de Plata — mapa interactivo
   Solo actúa en la página que tiene <div id="mapa-lanza">.
   Los marcadores viven en assets/data/mapa.json.
   Con ?editar en la dirección, un clic muestra la posición [x, y]
   para copiarla al JSON.
   ============================================================ */
(function () {
  "use strict";

  var script = document.querySelector("script[src*='assets/js/mapa.js']");
  var RAIZ = script ? script.src.replace(/assets\/js\/mapa\.js.*$/, "") : "/";
  var CDN = "https://unpkg.com/leaflet@1.9.4/dist/";
  var CDN2 = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";

  function cuandoListo(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function cargarCss(href) {
    var l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href;
    document.head.appendChild(l);
  }
  function cargarJs(src, ok, error) {
    var s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = error;
    document.head.appendChild(s);
  }
  function cargarLeaflet(listo) {
    if (window.L && window.L.map) { listo(); return; }
    cargarCss(CDN + "leaflet.css");
    cargarJs(CDN + "leaflet.js", listo, function () {
      cargarCss(CDN2 + "leaflet.css");
      cargarJs(CDN2 + "leaflet.js", listo, function () { avisar("No se pudo cargar el mapa. Revisa tu conexión."); });
    });
  }

  var caja;
  function avisar(texto) {
    if (caja) caja.innerHTML = '<p class="lz-mapa-aviso">' + texto + "</p>";
  }

  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* "aaredale.md#x" (relativo a docs/mundo/) -> "../aaredale/#x" */
  function enlaceDe(ruta) {
    if (!ruta) return "";
    if (/^https?:/.test(ruta)) return ruta;
    var partes = ruta.split("#");
    var p = partes[0].replace(/\.md$/, "/").replace(/index\/$/, "");
    var url = "../" + p;
    if (partes[1]) url += "#" + partes[1];
    return url;
  }

  /* Coordenada de 5 dígitos a partir de dos puntos de calibración */
  function hacerCoordenadas(cal) {
    var pts = (cal && cal.puntos) || [];
    if (pts.length < 2) return null;
    var a = pts[0], b = pts[1];
    var ax = parseInt(a.coordenada.slice(0, -3), 10), ay = parseInt(a.coordenada.slice(-3), 10);
    var bx = parseInt(b.coordenada.slice(0, -3), 10), by = parseInt(b.coordenada.slice(-3), 10);
    if (a.px[0] === b.px[0] || a.px[1] === b.px[1]) return null;
    var kx = (bx - ax) / (b.px[0] - a.px[0]);
    var ky = (by - ay) / (b.px[1] - a.px[1]);
    return function (x, y) {
      var cx = Math.round(ax + (x - a.px[0]) * kx);
      var cy = Math.round(ay + (y - a.px[1]) * ky);
      return String(cx) + String(cy).padStart(3, "0");
    };
  }

  function iniciar(datos) {
    var L = window.L;
    var W = datos.ancho, H = datos.alto;
    var editar = /[?&]editar\b/.test(location.search);
    var aCoord = hacerCoordenadas(datos.calibracion);

    caja.innerHTML = "";
    var lienzo = document.createElement("div");
    lienzo.className = "lz-mapa-lienzo";
    caja.appendChild(lienzo);

    var mapa = L.map(lienzo, {
      crs: L.CRS.Simple,
      minZoom: -2, maxZoom: 3, zoomSnap: 0.25, zoomDelta: 0.5,
      attributionControl: false,
      maxBoundsViscosity: 0.8
    });
    var limites = [[0, 0], [H, W]];
    L.imageOverlay(RAIZ + "assets/img/" + datos.imagen, limites).addTo(mapa);
    mapa.fitBounds(limites);
    mapa.setMinZoom(mapa.getZoom() - 0.5);
    mapa.setMaxBounds([[-H * 0.15, -W * 0.15], [H * 1.15, W * 1.15]]);

    function aLatLng(px) { return [H - px[1], px[0]]; }
    function aPx(ll) { return [Math.round(ll.lng), Math.round(H - ll.lat)]; }

    /* ----- Capas ----- */
    var grupos = {}, capasPorId = {};
    (datos.capas || []).forEach(function (c) {
      capasPorId[c.id] = c;
      grupos[c.id] = L.layerGroup();
      if (c.visible !== false) grupos[c.id].addTo(mapa);
    });

    var todos = [];
    (datos.marcadores || []).forEach(function (m) {
      if (m.oculto) return;
      var capa = capasPorId[m.capa] || { id: m.capa, nombre: m.capa, color: "#f4b942", forma: "circulo" };
      if (!grupos[capa.id]) { grupos[capa.id] = L.layerGroup().addTo(mapa); capasPorId[capa.id] = capa; }
      var estado = (m.estado || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "-");
      var icono = L.divIcon({
        className: "",
        html: '<span class="lz-pin lz-pin--' + esc(capa.forma) + (estado ? " lz-pin--" + esc(estado) : "") +
              '" style="--pin:' + esc(capa.color) + '"></span>',
        iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12]
      });
      var html = '<div class="lz-popup">' +
        '<p class="lz-popup-tipo">' + esc(capa.nombre) +
          (m.tier ? ' · <span class="zona ' + esc(m.tier.toLowerCase()) + '"></span>' + esc(m.tier) : "") + "</p>" +
        "<h4>" + esc(m.nombre) + "</h4>" +
        (m.estado ? '<p class="lz-popup-estado">' + esc(m.estado) + "</p>" : "") +
        (m.texto ? "<p>" + esc(m.texto) + "</p>" : "") +
        (m.enlace ? '<p><a href="' + esc(enlaceDe(m.enlace)) + '">Leer más</a></p>' : "") +
        (aCoord ? '<p class="lz-popup-coord">Coordenada ' + aCoord(m.px[0], m.px[1]) + "</p>" : "") +
        "</div>";
      var marca = L.marker(aLatLng(m.px), { icon: icono, title: m.nombre, riseOnHover: true })
        .bindPopup(html, { maxWidth: 280 })
        .bindTooltip(esc(m.nombre), { direction: "top", offset: [0, -10] });
      marca.addTo(grupos[capa.id]);
      todos.push({ m: m, marca: marca, capa: capa.id });
    });

    /* ----- Panel: capas y búsqueda ----- */
    var Panel = L.Control.extend({
      options: { position: "topright" },
      onAdd: function () {
        var d = L.DomUtil.create("div", "lz-mapa-panel");
        L.DomEvent.disableClickPropagation(d);
        L.DomEvent.disableScrollPropagation(d);
        var h = '<details open><summary>Buscar y capas</summary><input type="search" class="lz-mapa-buscar" placeholder="Buscar un lugar…" aria-label="Buscar un lugar en el mapa">';
        h += '<ul class="lz-mapa-sugerencias" hidden></ul><fieldset><legend>Capas</legend>';
        (datos.capas || []).forEach(function (c) {
          h += '<label><input type="checkbox" data-capa="' + esc(c.id) + '"' + (c.visible !== false ? " checked" : "") + '> ' +
               '<span class="lz-pin lz-pin--' + esc(c.forma) + ' lz-pin--mini" style="--pin:' + esc(c.color) + '"></span> ' + esc(c.nombre) + "</label>";
        });
        h += "</fieldset></details>";
        d.innerHTML = h;
        if (window.innerWidth < 700) d.querySelector("details").removeAttribute("open");

        d.querySelectorAll("input[data-capa]").forEach(function (cb) {
          cb.addEventListener("change", function () {
            var g = grupos[cb.getAttribute("data-capa")];
            if (cb.checked) g.addTo(mapa); else mapa.removeLayer(g);
          });
        });

        var buscar = d.querySelector(".lz-mapa-buscar");
        var lista = d.querySelector(".lz-mapa-sugerencias");
        function norm(t) { return (t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
        function ir(item) {
          var g = grupos[item.capa];
          if (!mapa.hasLayer(g)) {
            g.addTo(mapa);
            var cb = d.querySelector('input[data-capa="' + item.capa + '"]');
            if (cb) cb.checked = true;
          }
          mapa.flyTo(item.marca.getLatLng(), Math.max(mapa.getZoom(), 1), { duration: 0.6 });
          setTimeout(function () { item.marca.openPopup(); }, 650);
          lista.hidden = true; buscar.value = item.m.nombre;
        }
        buscar.addEventListener("input", function () {
          var q = norm(buscar.value.trim());
          lista.innerHTML = "";
          if (!q) { lista.hidden = true; return; }
          var hits = todos.filter(function (t) { return norm(t.m.nombre + " " + (t.m.texto || "")).indexOf(q) >= 0; }).slice(0, 8);
          hits.forEach(function (t) {
            var li = document.createElement("li");
            var b = document.createElement("button");
            b.type = "button"; b.textContent = t.m.nombre;
            b.addEventListener("click", function () { ir(t); });
            li.appendChild(b); lista.appendChild(li);
          });
          if (!hits.length) lista.innerHTML = '<li class="lz-vacio">Sin resultados</li>';
          lista.hidden = false;
        });
        buscar.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { var b = lista.querySelector("button"); if (b) b.click(); }
          if (e.key === "Escape") { lista.hidden = true; }
        });
        return d;
      }
    });
    new Panel().addTo(mapa);

    /* ----- Pantalla completa ----- */
    var Completa = L.Control.extend({
      options: { position: "topleft" },
      onAdd: function () {
        var b = L.DomUtil.create("button", "lz-mapa-boton");
        b.type = "button"; b.title = "Pantalla completa"; b.setAttribute("aria-label", "Pantalla completa");
        b.innerHTML = "⛶";
        L.DomEvent.disableClickPropagation(b);
        b.addEventListener("click", function () {
          caja.classList.toggle("lz-mapa--completa");
          document.documentElement.classList.toggle("lz-sin-scroll");
          setTimeout(function () { mapa.invalidateSize(); }, 50);
        });
        return b;
      }
    });
    new Completa().addTo(mapa);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && caja.classList.contains("lz-mapa--completa")) {
        caja.classList.remove("lz-mapa--completa");
        document.documentElement.classList.remove("lz-sin-scroll");
        setTimeout(function () { mapa.invalidateSize(); }, 50);
      }
    });

    /* ----- Lectura de coordenadas ----- */
    var Lectura = L.Control.extend({
      options: { position: "bottomleft" },
      onAdd: function () {
        var d = L.DomUtil.create("div", "lz-mapa-lectura");
        d.textContent = editar ? "Modo edición: haz clic para ver la posición" :
          (aCoord ? "Pasa el cursor para ver la coordenada" : "Haz clic en un marcador para ver qué hay");
        return d;
      }
    });
    var lectura = new Lectura().addTo(mapa).getContainer();
    if (aCoord) {
      mapa.on("mousemove", function (e) {
        var p = aPx(e.latlng);
        if (p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) return;
        lectura.textContent = "Coordenada " + aCoord(p[0], p[1]);
      });
    }
    mapa.on("click", function (e) {
      var p = aPx(e.latlng);
      if (editar) {
        var txt = '"px": [' + p[0] + ", " + p[1] + "]";
        lectura.textContent = txt + (aCoord ? " · " + aCoord(p[0], p[1]) : "");
        L.popup().setLatLng(e.latlng).setContent("<code>" + txt + "</code>").openOn(mapa);
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {});
      } else if (aCoord) {
        L.popup().setLatLng(e.latlng).setContent('<p class="lz-popup-coord">Coordenada <b>' + aCoord(p[0], p[1]) + "</b></p>").openOn(mapa);
      }
    });

    window.LZ = window.LZ || {};
    window.LZ.mapa = mapa;
  }

  cuandoListo(function () {
    caja = document.getElementById("mapa-lanza");
    if (!caja) return;
    caja.innerHTML = '<p class="lz-mapa-aviso">Cargando el mapa…</p>';
    fetch(RAIZ + "assets/data/mapa.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (datos) { cargarLeaflet(function () { iniciar(datos); }); })
      .catch(function () { avisar("No se pudo cargar el mapa."); });
  });
})();
