/* Interfaz de la demo: lee model.json, arma el formulario y muestra la predicción y su explicación.
 * Todo se ejecuta en el navegador (sin servidor). Usa PopModel (model.js) para la inferencia. */
(function () {
  "use strict";

  var OTHER = "__otra__";
  var GROUP_LABELS = {
    subscriber_count: "Suscriptores", channel_video_count: "Videos del canal", channel_age_days: "Antigüedad del canal",
    subscriber_hidden: "Suscriptores ocultos", duration_sec: "Duración", description_length: "Largo de descripción",
    tags_count: "Etiquetas", title_length: "Largo del título", pub_hour: "Hora de publicación",
    pub_weekday: "Día de publicación", category_id: "Categoría", default_language: "Idioma",
    definition: "Definición (HD/SD)", has_caption: "Subtítulos", title: "Palabras del título"
  };
  var CATEGORY_LABELS = {
    "1": "Cine y animación", "2": "Autos y vehículos", "10": "Música", "15": "Mascotas y animales", "17": "Deportes",
    "19": "Viajes y eventos", "20": "Videojuegos", "22": "Personas y blogs", "23": "Comedia", "24": "Entretenimiento",
    "25": "Noticias y política", "26": "Cómo hacer y estilo", "27": "Educación", "28": "Ciencia y tecnología",
    "29": "ONG y activismo"
  };
  var LANG_LABELS = {
    en: "Inglés", es: "Español", pt: "Portugués", fr: "Francés", de: "Alemán", it: "Italiano", ru: "Ruso",
    ja: "Japonés", zh: "Chino", ko: "Coreano", desconocido: "Sin idioma definido"
  };
  var WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  var CLASS_TEXT = { baja: "Popularidad baja", media: "Popularidad media", alta: "Popularidad alta" };

  var PRESETS = [
    { name: "Canal pequeño, título genérico", v: { title: "my indie game update", duration: 4, tags: 5, desc: 200, category: "20", lang: "en", weekday: 2, hour: 15, defn: "hd", caption: "false", subs: 300, hiddenSubs: false, videos: 15, ageYears: 1 } },
    { name: "Canal mediano, tutorial", v: { title: "godot tutorial: how to make a platformer in 10 minutes", duration: 12, tags: 12, desc: 900, category: "20", lang: "en", weekday: 2, hour: 17, defn: "hd", caption: "true", subs: 25000, hiddenSubs: false, videos: 120, ageYears: 4 } },
    { name: "Canal grande, devlog", v: { title: "devlog: boss fight and pixel art for our new indie game", duration: 18, tags: 15, desc: 1200, category: "20", lang: "en", weekday: 4, hour: 16, defn: "hd", caption: "true", subs: 250000, hiddenSubs: false, videos: 400, ageYears: 7 } },
    { name: "Canal que oculta suscriptores", v: { title: "mi primer juego indie en unity", duration: 9, tags: 8, desc: 400, category: "20", lang: "es", weekday: 5, hour: 20, defn: "hd", caption: "false", subs: 0, hiddenSubs: true, videos: 40, ageYears: 2 } }
  ];

  var model = null;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function num(id) {
    var raw = $(id).value;
    if (raw === "" || raw === null || raw === undefined) return null;
    var v = Number(raw);
    return isFinite(v) ? v : null;
  }
  function pct(p) { return (p * 100).toFixed(1) + "%"; }
  function signed(v) { return (v >= 0 ? "+" : "") + v.toFixed(2); }

  function showNotice(message, kind) {
    var box = $("notice");
    box.textContent = message;
    box.className = "notice " + kind;
    box.hidden = false;
  }

  function fillSelect(select, options) {
    clear(select);
    options.forEach(function (o) {
      var opt = el("option", "", o.label);
      opt.value = o.value;
      select.appendChild(opt);
    });
  }

  function columnOptions(col, labels, withOther) {
    var map = (model.cat && model.cat.values[col]) || {};
    var keys = Object.keys(map);
    if (col === "category_id") keys.sort(function (a, b) { return Number(a) - Number(b); });
    else keys.sort(function (a, b) { return a === "desconocido" ? 1 : b === "desconocido" ? -1 : a.localeCompare(b); });
    var opts = keys.map(function (k) { return { value: k, label: labels[k] ? (col === "category_id" ? k + " · " + labels[k] : labels[k]) : k }; });
    if (withOther && model.cat && model.cat.infrequent[col] !== null && model.cat.infrequent[col] !== undefined) {
      opts.push({ value: OTHER, label: "Otra (poco frecuente)" });
    }
    return opts;
  }

  function setupForm() {
    fillSelect($("category"), columnOptions("category_id", CATEGORY_LABELS, true));
    fillSelect($("lang"), columnOptions("default_language", LANG_LABELS, true));
    fillSelect($("defn"), columnOptions("definition", { hd: "Alta definición (HD)", sd: "Definición estándar (SD)" }, false));
    fillSelect($("caption"), columnOptions("has_caption", { "true": "Con subtítulos", "false": "Sin subtítulos" }, false));
    fillSelect($("weekday"), WEEKDAYS.map(function (d, i) { return { value: String(i), label: d }; }));

    var bar = $("presets");
    PRESETS.forEach(function (p) {
      var b = el("button", "", p.name);
      b.type = "button";
      b.addEventListener("click", function () { applyPreset(p.v); });
      bar.appendChild(b);
    });

    var pending = false;
    var schedule = function () {
      if (pending) return;
      pending = true;
      var raf = (typeof window !== "undefined" && window.requestAnimationFrame) || function (fn) { return setTimeout(fn, 16); };
      raf(function () { pending = false; render(); });
    };
    ["title", "duration", "tags", "desc", "category", "lang", "weekday", "hour", "defn", "caption", "subs", "hiddenSubs", "videos", "ageYears"]
      .forEach(function (id) {
        $(id).addEventListener("input", schedule);
        $(id).addEventListener("change", schedule);
      });
  }

  function setSelect(id, value) {
    var select = $(id);
    var has = false;
    var kids = select.children || [];
    for (var i = 0; i < kids.length; i++) if (kids[i].value === String(value)) has = true;
    select.value = has || kids.length === 0 ? String(value) : (kids.length && kids[kids.length - 1].value === OTHER ? OTHER : kids[0].value);
  }

  function applyPreset(v) {
    $("title").value = v.title;
    $("duration").value = v.duration;
    $("tags").value = v.tags;
    $("desc").value = v.desc;
    setSelect("category", v.category);
    setSelect("lang", v.lang);
    setSelect("weekday", v.weekday);
    $("hour").value = v.hour;
    setSelect("defn", v.defn);
    setSelect("caption", v.caption);
    $("subs").value = v.subs;
    $("hiddenSubs").checked = v.hiddenSubs;
    $("videos").value = v.videos;
    $("ageYears").value = v.ageYears;
    render();
  }

  function readInputs() {
    var hidden = $("hiddenSubs").checked;
    $("subs").disabled = hidden;
    var age = num("ageYears");
    var dur = num("duration");
    return {
      title: $("title").value,
      duration_sec: dur === null ? null : dur * 60,
      description_length: num("desc"),
      tags_count: num("tags"),
      category_id: $("category").value === OTHER ? "__otra__" : $("category").value,
      default_language: $("lang").value === OTHER ? "__otra__" : $("lang").value,
      definition: $("defn").value,
      has_caption: $("caption").value,
      pub_hour: num("hour"),
      pub_weekday: num("weekday"),
      subscriber_count: hidden ? null : num("subs"),
      channel_video_count: num("videos"),
      channel_age_days: age === null ? null : age * 365.25
    };
  }

  function render() {
    var input = readInputs();
    var r = PopModel.predict(model, input);
    var classes = model.meta.classes;
    var iLow = classes.indexOf("baja");
    var iHigh = classes.indexOf("alta");

    $("durationOut").textContent = (input.duration_sec === null ? "–" : Math.round(input.duration_sec / 60)) + " min";
    $("hourOut").textContent = (input.pub_hour === null ? "–" : input.pub_hour) + ":00";

    var verdict = $("verdict");
    clear(verdict);
    verdict.className = "verdict " + classes[r.pred];
    verdict.appendChild(document.createTextNode(CLASS_TEXT[classes[r.pred]] || classes[r.pred]));
    verdict.appendChild(el("small", "", "Probabilidad estimada: " + pct(r.proba[r.pred])));

    var probs = $("probs");
    clear(probs);
    classes.forEach(function (c, k) {
      var row = el("div", "prob");
      var track = el("div", "track");
      var fill = el("div", "fill " + c);
      fill.style.width = (r.proba[k] * 100).toFixed(1) + "%";
      track.appendChild(fill);
      row.appendChild(el("span", "", c.charAt(0).toUpperCase() + c.slice(1)));
      row.appendChild(track);
      row.appendChild(el("span", "num", pct(r.proba[k])));
      probs.appendChild(row);
    });

    // Contribución de cada factor al eje "alta menos baja" del puntaje
    var rows = Object.keys(r.groups).map(function (g) {
      return { label: GROUP_LABELS[g] || g, value: r.groups[g][iHigh] - r.groups[g][iLow] };
    }).filter(function (x) { return Math.abs(x.value) >= 0.005; })
      .sort(function (a, b) { return Math.abs(b.value) - Math.abs(a.value); })
      .slice(0, 8);
    var maxAbs = rows.reduce(function (m, x) { return Math.max(m, Math.abs(x.value)); }, 0.05);
    var contrib = $("contrib");
    clear(contrib);
    rows.forEach(function (x) {
      var row = el("div", "crow");
      var axis = el("div", "axis");
      var fill = el("div", "cfill " + (x.value >= 0 ? "pos" : "neg"));
      fill.style.width = (Math.abs(x.value) / maxAbs * 50).toFixed(1) + "%";
      if (x.value >= 0) fill.style.left = "50%"; else fill.style.right = "50%";
      axis.appendChild(fill);
      row.appendChild(el("span", "clabel", x.label));
      row.appendChild(axis);
      row.appendChild(el("span", "cval", signed(x.value)));
      contrib.appendChild(row);
    });

    // Palabras del título que más influyen
    var words = $("words");
    clear(words);
    r.terms.map(function (t) { return { term: t.term, value: t.contrib[iHigh] - t.contrib[iLow] }; })
      .filter(function (t) { return Math.abs(t.value) >= 0.01; })
      .sort(function (a, b) { return Math.abs(b.value) - Math.abs(a.value); })
      .slice(0, 6)
      .forEach(function (t) {
        words.appendChild(el("span", "chip " + (t.value >= 0 ? "pos" : "neg"), "“" + t.term + "” " + signed(t.value)));
      });
  }

  function paintHeatmap() {
    var cells = document.querySelectorAll ? document.querySelectorAll("#heat td[data-v]") : [];
    for (var i = 0; i < cells.length; i++) {
      var v = Number(cells[i].getAttribute("data-v"));
      cells[i].style.background = "rgba(42, 111, 219, " + (0.12 + v * 0.75).toFixed(2) + ")";
      cells[i].style.color = v > 0.45 ? "#ffffff" : "inherit";
    }
  }

  function setupGallery() {
    var imgs = document.querySelectorAll ? document.querySelectorAll("#gallery img") : [];
    var failed = 0;
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener("error", function (e) {
        var fig = e.target.parentNode;
        if (fig) fig.hidden = true;
        failed++;
        if (failed >= imgs.length) $("galleryHint").hidden = false;
      });
    }
  }

  function showModelInfo() {
    var m = model.meta;
    var parts = [m.model, "preprocesamiento " + m.preprocessing];
    if (typeof m.C === "number") parts.push("C = " + m.C.toFixed(3));
    if (m.training_videos) parts.push("entrenado con " + m.training_videos + " videos");
    if (m.exported_on) parts.push("exportado el " + m.exported_on);
    $("modelinfo").textContent = "Modelo: " + parts.join(" · ") + ".";
    if (m.is_demo) {
      showNotice("Estás viendo un modelo de DEMOSTRACIÓN entrenado con datos sintéticos: sus predicciones no reflejan YouTube real. " +
        "Reemplaza docs/model.json con el modelo exportado de tu notebook (ver README).", "warn");
    }
  }

  // En GitHub Pages (usuario.github.io/repo) se arma solo el enlace al repositorio
  function setRepoLink() {
    var host = (typeof location !== "undefined" && location.hostname) || "";
    var m = host.match(/^([^.]+)\.github\.io$/);
    var repo = ((typeof location !== "undefined" && location.pathname) || "").split("/")[1];
    if (m && repo) $("repoLink").href = "https://github.com/" + m[1] + "/" + repo;
  }

  function main() {
    setRepoLink();
    paintHeatmap();
    setupGallery();
    fetch("model.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (json) {
        model = json;
        setupForm();
        showModelInfo();
        applyPreset(PRESETS[1].v);
      })
      .catch(function (err) {
        showNotice("No se pudo cargar model.json (" + err.message + "). Si abriste index.html directamente desde el disco, " +
          "sirve la carpeta docs con un servidor local: python -m http.server 8000, y abre http://localhost:8000.", "error");
      });
  }

  main();
})();
