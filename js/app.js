/* ------------------------------------------------------------
   Memorial slideshow — main app
   Photos and videos come from a shared Google Drive folder, stories
   from a Google Sheet (filled by a Google Form). Both are polled so
   new contributions appear on screen during the event.
   ------------------------------------------------------------ */
(function () {
  "use strict";

  var RAW = window.MEMORIAL_CONFIG || {};
  var CFG = normalizeConfig(RAW);
  var DEMO = !!CFG.demo || !CFG.drive.folderId || /[?&]demo\b/.test(location.search);
  var DEBUG = /[?&]debug\b/.test(location.search);

  // ---- DOM ----------------------------------------------------
  var layers = [document.getElementById("slide-a"), document.getElementById("slide-b")];
  var activeLayer = 0;
  var toastEl = document.getElementById("toast");
  var helpEl = document.getElementById("help");

  // ---- State --------------------------------------------------
  var S = {
    media: {},           // id -> photo or video item
    mediaOrder: [],      // ids for the current pass
    mediaPos: 0,
    stories: [],
    storyShown: {},      // story id -> when it was last shown
    forceStory: false,
    newMedia: [],        // ids that arrived during the event
    newStories: [],
    photosSinceStory: 0,
    broken: {},          // ids that failed to load this session
    history: [],
    historyPos: -1,
    timer: null,
    paused: false,
    loadedOnce: false,
    lastError: null,
    cursorTimer: null,
    current: null        // { item, slide, img, bg, video }
  };
  window.__memorial = S; // handy for debugging in the browser console

  // ============================================================
  //  Boot
  // ============================================================

  document.title = CFG.heading;
  document.getElementById("heading").textContent = CFG.heading;
  if (CFG.subtitle) {
    var sub = document.getElementById("subtitle");
    sub.textContent = CFG.subtitle;
    sub.hidden = false;
  }
  renderQrPanel();
  bindKeys();
  bindPointer();
  bindCursorHiding();
  window.addEventListener("resize", reframeCurrent);

  showMessage("Gathering photos…", DEMO ? "Demo mode — sample photos and stories" : "Connecting to Google Drive");
  refresh().then(function () { advance(); });
  if (!DEMO) setInterval(refresh, CFG.drive.refreshSeconds * 1000);

  // ============================================================
  //  Data loading
  // ============================================================

  async function refresh() {
    if (DEMO) return loadDemo();

    if (!CFG.drive.apiKey) {
      error("Add your Google API key to config.js (drive.apiKey). See the README.");
      return;
    }

    var jobs = [window.MemorialGoogle.listMedia(CFG.drive, CFG.videos.enabled)];
    if (CFG.stories.sheetId) {
      jobs.push(window.MemorialGoogle.fetchStories({
        sheetId: CFG.stories.sheetId,
        sheetName: CFG.stories.sheetName,
        apiKey: CFG.drive.apiKey,
        maxChars: CFG.stories.maxChars,
        useApprovalColumn: CFG.stories.useApprovalColumn
      }));
    }
    var results = await Promise.allSettled(jobs);

    var errors = [];
    if (results[0].status === "fulfilled") {
      mergeMedia(results[0].value);
    } else {
      errors.push("Couldn't read the Drive folder — " + explain(results[0].reason));
    }
    if (results[1]) {
      if (results[1].status === "fulfilled") {
        mergeStories(results[1].value);
      } else {
        errors.push("Couldn't read the stories sheet — " + explain(results[1].reason));
      }
    }
    if (errors.length) error(errors.join("  •  "));
    else clearError();
    S.loadedOnce = true;
  }

  function loadDemo() {
    mergeMedia(window.MemorialDemo.photos(9));
    mergeStories(window.MemorialDemo.stories);
    S.loadedOnce = true;
    // Pretend a guest adds a photo and a story a little later.
    setTimeout(function () { mergeMedia(window.MemorialDemo.photos(10)); }, 25000);
    setTimeout(function () {
      mergeStories(window.MemorialDemo.stories.concat([{
        id: "demo-s-late", name: "Someone in the room", text: "I just scanned the code. Hi Gene. We miss you already."
      }]));
    }, 40000);
    return Promise.resolve();
  }

  function mergeMedia(list) {
    var seen = {};
    var added = 0;
    list.forEach(function (m) {
      seen[m.id] = true;
      if (!S.media[m.id]) {
        S.media[m.id] = m;
        if (S.loadedOnce && !S.broken[m.id]) {
          S.newMedia.push(m.id);
          added++;
        }
      }
    });
    // Drop items that were removed from the folder.
    Object.keys(S.media).forEach(function (id) {
      if (!seen[id]) delete S.media[id];
    });
    S.mediaOrder = S.mediaOrder.filter(function (id) { return S.media[id]; });
    if (added) {
      toast(added === 1 ? "Something new was just added" : added + " new items were just added", true);
    }
  }

  function mergeStories(list) {
    var known = {};
    S.stories.forEach(function (s) { known[s.id] = true; });
    list.forEach(function (s) {
      if (!known[s.id] && S.loadedOnce) S.newStories.push(s);
    });
    S.stories = list;
  }

  // ============================================================
  //  Scheduling
  // ============================================================

  function availableIds() {
    return Object.keys(S.media).filter(function (id) { return !S.broken[id]; });
  }

  function nextItem() {
    var ids = availableIds();
    var haveStories = S.stories.length > 0;

    while (S.newMedia.length) {
      var nid = S.newMedia.shift();
      if (S.media[nid] && !S.broken[nid]) return { type: "media", media: S.media[nid], isNew: true };
    }
    if (S.newStories.length) {
      var fresh = S.newStories.shift();
      S.storyShown[fresh.id] = Date.now();
      return { type: "story", story: fresh, isNew: true };
    }
    if (haveStories && (S.photosSinceStory >= CFG.stories.photosPerStory || !ids.length)) {
      var story = pickStory(!ids.length || S.forceStory);
      S.forceStory = false;
      if (story) {
        S.photosSinceStory = 0;
        return { type: "story", story: story };
      }
    }
    if (ids.length) {
      if (S.mediaPos >= S.mediaOrder.length) {
        S.mediaOrder = CFG.slideshow.shuffle ? shuffle(ids.slice()) : ids.slice();
        S.mediaPos = 0;
      }
      var id = S.mediaOrder[S.mediaPos++];
      if (!S.media[id] || S.broken[id]) return nextItem();
      S.photosSinceStory++;
      return { type: "media", media: S.media[id], companions: companionsFor(S.media[id]) };
    }
    return { type: "empty" };
  }

  // The memory shown longest ago, as long as it hasn't been up within
  // stories.repeatMinutes. With only a few memories this spaces them out
  // instead of looping them; with many it never gets in the way.
  function pickStory(force) {
    var now = Date.now();
    var gap = CFG.stories.repeatMinutes * 60000;
    var best = null, bestTime = Infinity;
    S.stories.forEach(function (st) {
      var t = S.storyShown[st.id] || 0;
      if (t < bestTime) { best = st; bestTime = t; }
    });
    if (!best) return null;
    if (!force && bestTime && now - bestTime < gap) return null;
    S.storyShown[best.id] = now;
    return best;
  }

  // Pull a few more photos of the same orientation out of the upcoming queue
  // so they can share the screen: 2-3 portraits side by side, or 2 landscapes.
  function companionsFor(m) {
    if (!CFG.slideshow.groupPhotos || m.kind !== "photo" || !m.width || !m.height) return [];
    if (window.innerWidth < window.innerHeight) return []; // phones in portrait: one at a time
    var portrait = m.height > m.width;
    // A wide landscape photo often deserves the screen to itself.
    if (!portrait && Math.random() < 0.5) return [];
    var want = CFG.slideshow.maxPerSlide - 1;
    if (want <= 0) return [];
    // Vary the group size so the show doesn't feel mechanical.
    want = 1 + Math.floor(Math.random() * want);
    var out = [];
    var i = S.mediaPos, looked = 0;
    while (i < S.mediaOrder.length && looked < 10 && out.length < want) {
      var c = S.media[S.mediaOrder[i]];
      looked++;
      if (c && !S.broken[c.id] && c.kind === "photo" && c.width && c.height) {
        out.push(c);
        S.mediaOrder.splice(i, 1);
        S.photosSinceStory++;
      } else {
        i++;
      }
    }
    return out;
  }

  async function advance() {
    clearTimeout(S.timer);
    if (S.historyPos < S.history.length - 1) {
      S.historyPos++;
      return render(S.history[S.historyPos]);
    }
    // Find the next item that can actually be shown (skips broken files).
    var tries = Object.keys(S.media).length + S.stories.length + 2;
    while (tries-- > 0) {
      var item = nextItem();
      if (item.type === "media") {
        var ok = await preload(item.media);
        if (!ok) { S.broken[item.media.id] = true; continue; }
        var kept = [];
        var extras = item.companions || [];
        for (var k = 0; k < extras.length; k++) {
          if (await preload(extras[k])) kept.push(extras[k]); else S.broken[extras[k].id] = true;
        }
        item.companions = kept;
      }
      S.history.push(item);
      if (S.history.length > 100) S.history.shift();
      S.historyPos = S.history.length - 1;
      return render(item);
    }
    render({ type: "empty" });
  }

  function previous() {
    clearTimeout(S.timer);
    if (S.historyPos > 0) {
      S.historyPos--;
      render(S.history[S.historyPos]);
    }
  }

  function skipToStory() {
    if (!S.stories.length) return toast("No stories yet", true);
    S.photosSinceStory = CFG.stories.photosPerStory;
    S.forceStory = true;
    S.historyPos = S.history.length - 1;
    advance();
  }

  function schedule(seconds) {
    clearTimeout(S.timer);
    if (S.paused) return;
    S.timer = setTimeout(advance, seconds * 1000);
  }

  function togglePause() {
    S.paused = !S.paused;
    var v = S.current && S.current.video;
    if (S.paused) {
      clearTimeout(S.timer);
      if (v) v.pause();
      toast("Paused — press space to continue", true, true);
    } else {
      clearToast();
      if (v && !v.ended) {
        v.play().catch(function () {});
        schedule(remainingVideoSeconds(v));
      } else {
        advance();
      }
    }
  }

  // ============================================================
  //  Rendering
  // ============================================================

  function render(item) {
    var incoming = layers[1 - activeLayer];
    var outgoing = layers[activeLayer];
    stopVideo(outgoing);
    incoming.className = "slide";
    incoming.innerHTML = "";
    S.current = null;
    var duration;

    if (item.type === "media" && item.media.kind === "video") {
      duration = renderVideo(incoming, item);
    } else if (item.type === "media" && item.companions && item.companions.length) {
      duration = renderGroup(incoming, item);
    } else if (item.type === "media") {
      duration = renderPhoto(incoming, item);
    } else if (item.type === "story") {
      duration = renderStory(incoming, item);
    } else {
      duration = 10;
      incoming.appendChild(messageNode(
        "No photos yet",
        "Scan the code to add the first one — it will show up here."
      ));
    }

    if (DEBUG) debugInfo(item);

    // Crossfade
    void incoming.offsetWidth; // flush so the transition runs
    incoming.classList.add("is-visible");
    outgoing.classList.remove("is-visible");
    activeLayer = 1 - activeLayer;

    schedule(duration);
  }

  function renderPhoto(slide, item) {
    var m = item.media;
    var duration = CFG.slideshow.photoSeconds;
    slide.style.setProperty("--photo-duration", (duration + 2) + "s");
    if (CFG.slideshow.kenBurns) slide.classList.add("ken-burns");

    var bg = document.createElement("img");
    bg.className = "photo-bg";
    bg.alt = "";
    bg.src = m.loadedSrc || m.src;
    slide.appendChild(bg);

    var img = document.createElement("img");
    img.className = "photo";
    img.alt = m.name || "Photo";
    img.src = m.loadedSrc || m.src;
    slide.appendChild(img);

    S.current = { item: item, slide: slide, img: img, bg: bg };
    framePhoto(slide, img, bg, m);

    if (item.isNew && CFG.slideshow.showNewBadge) slide.appendChild(badge("Just added"));
    return duration;
  }

  function renderGroup(slide, item) {
    var all = [item.media].concat(item.companions);
    var duration = CFG.slideshow.photoSeconds + 1.5 * (all.length - 1);
    slide.style.setProperty("--photo-duration", (duration + 2) + "s");
    if (CFG.slideshow.kenBurns) slide.classList.add("ken-burns");

    var bg = document.createElement("img");
    bg.className = "photo-bg";
    bg.alt = "";
    bg.src = item.media.loadedSrc || item.media.src;
    slide.appendChild(bg);

    var group = document.createElement("div");
    group.className = "group";
    var imgs = all.map(function (m) {
      var img = document.createElement("img");
      img.className = "photo in-group";
      img.alt = m.name || "Photo";
      img.src = m.loadedSrc || m.src;
      var f = m.faces;
      img.style.transformOrigin = pct(f ? f.cx : 0.5) + " " + pct(f ? f.cy : 0.5);
      return img;
    });
    slide.appendChild(group);
    var f0 = item.media.faces;
    bg.style.objectPosition = pct(f0 ? f0.cx : 0.5) + " " + pct(f0 ? f0.cy : 0.5);

    S.current = { item: item, slide: slide, imgs: imgs, bg: bg, group: group, all: all };
    layoutGroup(S.current);
    return duration;
  }

  // ---- Justified layout for several photos --------------------
  // Photos in a row share a height; row widths add up to the screen width.
  // One or two rows are tried and the arrangement with the largest smallest
  // photo wins, so nothing ends up tiny.

  function layoutGroup(c) {
    var pad = 0.03 * Math.min(window.innerWidth, window.innerHeight);
    var gap = 0.025 * Math.min(window.innerWidth, window.innerHeight);
    var W = c.slide.clientWidth - 2 * pad, H = c.slide.clientHeight - 2 * pad;
    var aspects = c.all.map(function (m) {
      var w = m.naturalWidth || m.width, h = m.naturalHeight || m.height;
      return (w && h) ? w / h : 1.5;
    });
    var best = null;
    var n = aspects.length;
    var splits = [[n]];
    for (var k = 1; k < n; k++) splits.push([k, n - k]);
    splits.forEach(function (rowsSpec) {
      var rows = [], idx = 0;
      rowsSpec.forEach(function (count) { rows.push(aspects.slice(idx, idx + count)); idx += count; });
      var heights = rows.map(function (row) {
        var sum = row.reduce(function (a, b) { return a + b; }, 0);
        return (W - gap * (row.length - 1)) / sum;
      });
      var total = heights.reduce(function (a, b) { return a + b; }, 0) + gap * (rows.length - 1);
      var scale = Math.min(1, H / total);
      heights = heights.map(function (h) { return h * scale; });
      var smallest = Infinity;
      rows.forEach(function (row, r) { row.forEach(function (a) { smallest = Math.min(smallest, a * heights[r] * heights[r]); }); });
      if (!best || smallest > best.smallest) best = { rows: rowsSpec, heights: heights, smallest: smallest };
    });

    c.group.innerHTML = "";
    c.group.style.gap = gap + "px";
    c.group.style.padding = pad + "px";
    var i = 0;
    best.rows.forEach(function (count, r) {
      var row = document.createElement("div");
      row.className = "row";
      row.style.gap = gap + "px";
      for (var j = 0; j < count; j++, i++) {
        var img = c.imgs[i];
        img.style.height = best.heights[r] + "px";
        img.style.width = (aspects[i] * best.heights[r]) + "px";
        row.appendChild(img);
      }
      c.group.appendChild(row);
    });
  }

  function renderVideo(slide, item) {
    var m = item.media;
    slide.classList.add("video-slide");

    if (m.poster) {
      var bg = document.createElement("img");
      bg.className = "photo-bg";
      bg.alt = "";
      bg.src = m.poster;
      bg.onerror = function () { bg.remove(); };
      slide.appendChild(bg);
    }

    var video = m.element || document.createElement("video");
    m.element = null; // the preloaded element is used once
    video.className = "video";
    video.src = m.src;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.muted = CFG.videos.muted;
    video.controls = false;
    video.preload = "auto";
    if (m.poster) video.poster = m.poster;
    slide.appendChild(video);

    var maxSeconds = CFG.videos.maxSeconds;
    var known = (m.durationMs ? m.durationMs / 1000 : 0) || video.duration || 0;
    var duration = known ? Math.min(known, maxSeconds) + 1.5 : maxSeconds;

    video.addEventListener("ended", function () {
      if (S.current && S.current.video === video && !S.paused) advance();
    });
    video.addEventListener("error", function () {
      S.broken[m.id] = true;
      if (S.current && S.current.video === video && !S.paused) advance();
    });
    var p = video.play();
    if (p && p.catch) {
      p.catch(function () {
        // Autoplay with sound was blocked: fall back to muted playback.
        video.muted = true;
        video.play().catch(function () {});
      });
    }

    S.current = { item: item, slide: slide, video: video };
    if (item.isNew && CFG.slideshow.showNewBadge) slide.appendChild(badge("Just added"));
    return duration;
  }

  function renderStory(slide, item) {
    var words = item.story.text.split(/\s+/).filter(Boolean).length;
    var duration = Math.min(30, Math.max(CFG.slideshow.storySeconds, 2 + words / 3.5));

    slide.classList.add("story-slide");
    var wrap = document.createElement("figure");
    wrap.className = "story";
    var text = document.createElement("blockquote");
    text.className = "story-text" + (item.story.text.length > 280 ? " is-long" : item.story.text.length < 80 ? " is-short" : "");
    text.textContent = item.story.text;
    wrap.appendChild(text);
    if (item.story.name) {
      var by = document.createElement("figcaption");
      by.className = "story-by";
      by.textContent = item.story.name;
      wrap.appendChild(by);
    }
    slide.appendChild(wrap);
    if (item.isNew && CFG.slideshow.showNewBadge) slide.appendChild(badge("New memory"));
    return duration;
  }

  function badge(text) {
    var el = document.createElement("div");
    el.className = "badge";
    el.textContent = text;
    return el;
  }

  function stopVideo(slide) {
    var v = slide.querySelector("video");
    if (v) {
      try { v.pause(); v.removeAttribute("src"); v.load(); } catch (_) { /* ignore */ }
    }
  }

  function remainingVideoSeconds(v) {
    var total = isFinite(v.duration) ? Math.min(v.duration, CFG.videos.maxSeconds) : CFG.videos.maxSeconds;
    return Math.max(1, total - (v.currentTime || 0)) + 1.5;
  }

  // ---- Framing: keep faces centred and visible ----------------

  function framePhoto(slide, img, bg, m) {
    var vw = slide.clientWidth || window.innerWidth;
    var vh = slide.clientHeight || window.innerHeight;
    var iw = m.naturalWidth || m.width, ih = m.naturalHeight || m.height;
    var f = m.faces || null;
    var mode = CFG.slideshow.framing;

    var useCover = false;
    if (iw && ih) {
      if (mode === "cover") useCover = true;
      else if (mode === "smart" && f) {
        var imgAr = iw / ih, viewAr = vw / vh;
        var keep = Math.min(imgAr / viewAr, viewAr / imgAr);
        useCover = keep >= CFG.slideshow.coverMinKeep;
      }
    }

    var cx = f ? f.cx : 0.5, cy = f ? f.cy : 0.5;
    bg.style.objectPosition = pct(cx) + " " + pct(cy);

    if (useCover) {
      img.classList.add("is-cover");
      var scale = Math.max(vw / iw, vh / ih);
      var dw = iw * scale, dh = ih * scale;
      var pad = 0.06 * Math.min(vw, vh);
      var ox = cx * dw - vw / 2, oy = cy * dh - vh / 2;
      if (f) {
        // Make sure the whole face box stays inside the visible crop.
        ox = Math.min(ox, f.x * dw - pad);
        ox = Math.max(ox, (f.x + f.w) * dw + pad - vw);
        oy = Math.min(oy, f.y * dh - pad);
        oy = Math.max(oy, (f.y + f.h) * dh + pad - vh);
      }
      ox = clamp(ox, 0, Math.max(0, dw - vw));
      oy = clamp(oy, 0, Math.max(0, dh - vh));
      img.style.objectPosition = (-ox) + "px " + (-oy) + "px";
      img.style.transformOrigin = (cx * dw - ox) + "px " + (cy * dh - oy) + "px";
    } else {
      img.classList.remove("is-cover");
      img.style.objectPosition = "";
      img.style.transformOrigin = pct(cx) + " " + pct(cy);
    }
  }

  // ?debug=1 writes what's on screen (and why) into #debug for checking.
  function debugInfo(item) {
    var el = document.getElementById("debug");
    if (!el) return;
    var out = { type: item.type, at: new Date().toISOString(), detector: window.MemorialFaces ? window.MemorialFaces.state : "not loaded", webgl: hasWebGL() };
    if (item.type === "media") {
      var m = item.media, c = S.current;
      out.kind = m.kind; out.name = m.name; out.size = [m.naturalWidth || m.width, m.naturalHeight || m.height];
      out.faces = m.faces || null;
      if (c && c.img) { out.cover = c.img.classList.contains("is-cover"); out.objectPosition = c.img.style.objectPosition; out.transformOrigin = c.img.style.transformOrigin; }
      if (item.companions && item.companions.length) {
        out.group = item.companions.map(function (x) { return { name: x.name, size: [x.naturalWidth, x.naturalHeight], faces: x.faces || null }; });
      }
    }
    el.textContent = JSON.stringify(out);
    el.hidden = false;
  }

  function reframeCurrent() {
    var c = S.current;
    if (!c) return;
    if (c.img) framePhoto(c.slide, c.img, c.bg, c.item.media);
    if (c.group) layoutGroup(c);
  }

  function showMessage(title, body) {
    clearTimeout(S.timer);
    var incoming = layers[1 - activeLayer];
    var outgoing = layers[activeLayer];
    stopVideo(outgoing);
    incoming.className = "slide";
    incoming.innerHTML = "";
    incoming.appendChild(messageNode(title, body));
    void incoming.offsetWidth;
    incoming.classList.add("is-visible");
    outgoing.classList.remove("is-visible");
    activeLayer = 1 - activeLayer;
  }

  function messageNode(title, body) {
    var box = document.createElement("div");
    box.className = "message";
    var h = document.createElement("h2");
    h.textContent = title;
    var p = document.createElement("p");
    p.textContent = body;
    box.appendChild(h);
    box.appendChild(p);
    return box;
  }

  // ---- Preloading ---------------------------------------------
  // Loads media off-screen first so the crossfade never shows a blank,
  // and runs face detection on photos while they're off-screen.

  function preload(m) {
    return m.kind === "video" ? preloadVideo(m) : preloadPhoto(m);
  }

  function preloadPhoto(m) {
    var urls = [m.src];
    if (m.fallbackSrc && m.fallbackSrc !== m.src) urls.push(m.fallbackSrc);

    return new Promise(function (resolve) {
      var attempt = 0;
      var tryNext = function () {
        if (attempt >= urls.length * 2) return resolve(false);
        var url = urls[attempt % urls.length];
        var withCors = attempt < urls.length; // first pass: CORS (needed for face detection)
        attempt++;
        var img = new Image();
        if (withCors) img.crossOrigin = "anonymous";
        img.onload = async function () {
          m.loadedSrc = url;
          m.naturalWidth = img.naturalWidth;
          m.naturalHeight = img.naturalHeight;
          if (withCors && m.faces === undefined) m.faces = await detectFaces(img);
          resolve(true);
        };
        img.onerror = tryNext;
        img.src = url;
      };
      tryNext();
    });
  }

  function preloadVideo(m) {
    return new Promise(function (resolve) {
      var v = document.createElement("video");
      var done = false;
      var finish = function (ok) {
        if (done) return;
        done = true;
        clearTimeout(t);
        if (ok) { m.element = v; } else { try { v.removeAttribute("src"); v.load(); } catch (_) { /* ignore */ } }
        resolve(ok);
      };
      var t = setTimeout(function () { finish(false); }, 20000);
      v.preload = "metadata";
      v.muted = true;
      v.playsInline = true;
      v.addEventListener("loadedmetadata", function () {
        if (!m.durationMs && isFinite(v.duration)) m.durationMs = v.duration * 1000;
        finish(true);
      });
      v.addEventListener("error", function () { finish(false); });
      v.src = m.src;
    });
  }

  async function detectFaces(img) {
    var F = window.MemorialFaces;
    if (!F || !F.ready) return null;
    try {
      // Don't hold the show up for a slow first load of the detector.
      var ok = await Promise.race([F.ready, new Promise(function (r) { setTimeout(function () { r(false); }, 8000); })]);
      if (!ok) return null;
      return await F.detect(img);
    } catch (_) {
      return null;
    }
  }

  // ---- QR codes -----------------------------------------------

  function renderQrPanel() {
    var panel = document.getElementById("qr-panel");
    panel.innerHTML = "";
    var mainUrl = CFG.qr.url || new URL("share.html", location.href).href;
    panel.appendChild(qrCard(mainUrl, CFG.qr.label));
    var cta = document.createElement("a");
    cta.className = "corner-cta";
    cta.href = mainUrl;
    cta.textContent = "Add photos or share a memory";
    panel.appendChild(cta);
    if (CFG.qr.showStoryQr && CFG.stories.formUrl && CFG.stories.formUrl !== mainUrl) {
      panel.appendChild(qrCard(CFG.stories.formUrl, CFG.qr.storyLabel));
    }
  }

  function qrCard(url, label) {
    var card = document.createElement("a");
    card.className = "qr-card";
    card.href = url;
    card.target = "_blank";
    card.rel = "noopener";
    try {
      var qr = window.qrcode(0, "M");
      qr.addData(url);
      qr.make();
      card.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch (e) {
      var fail = document.createElement("span");
      fail.textContent = "QR unavailable";
      card.appendChild(fail);
    }
    var span = document.createElement("span");
    span.textContent = label;
    card.appendChild(span);
    return card;
  }

  // ---- Toasts -------------------------------------------------

  var toastTimer = null;
  function toast(msg, info, sticky) {
    toastEl.textContent = msg;
    toastEl.className = "toast" + (info ? " is-info" : "");
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    if (!sticky) toastTimer = setTimeout(clearToast, 6000);
  }
  function clearToast() {
    if (S.lastError) { toast(S.lastError, false, true); return; }
    toastEl.hidden = true;
  }
  function error(msg) {
    S.lastError = msg;
    console.error(msg);
    toast(msg, false, true);
  }
  function clearError() {
    if (!S.lastError) return;
    S.lastError = null;
    toastEl.hidden = true;
  }
  function explain(err) {
    var m = ((err && err.message) || String(err)).replace(/\.\s*$/, "");
    if (/HTTP 403/.test(m)) return m + ". Usually the API key isn't allowed on this domain, or the Drive/Sheets API isn't enabled.";
    if (/HTTP 404/.test(m)) return m + ". Check the folder / sheet ID and that it's shared with \"Anyone with the link\".";
    if (/HTTP 400/.test(m)) return m + ". Check the API key and the sheet tab name.";
    if (/Failed to fetch|NetworkError/.test(m)) return "no internet connection.";
    return m;
  }

  // ---- Keys + cursor ------------------------------------------

  function bindPointer() {
    var stage = document.getElementById("stage");
    var startX = null, startY = null, startT = 0;
    stage.addEventListener("touchstart", function (e) {
      var t = e.changedTouches[0];
      startX = t.clientX; startY = t.clientY; startT = Date.now();
    }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (startX === null) return;
      var t = e.changedTouches[0];
      var dx = t.clientX - startX, dy = t.clientY - startY;
      startX = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0) next(); else previous();
      } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - startT < 500) {
        tap(t.clientX);
      }
      lastTouch = Date.now();
    }, { passive: true });
    var lastTouch = 0;
    stage.addEventListener("click", function (e) {
      if (Date.now() - lastTouch < 800) return; // already handled as a tap
      tap(e.clientX);
    });
    function tap(x) {
      if (helpEl && !helpEl.hidden) { helpEl.hidden = true; return; }
      if (x < window.innerWidth * 0.2) previous(); else next();
    }
  }

  function next() {
    S.historyPos = Math.min(S.historyPos, S.history.length - 1);
    advance();
  }

  function bindKeys() {
    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case " ": e.preventDefault(); togglePause(); break;
        case "ArrowRight": next(); break;
        case "ArrowLeft": previous(); break;
        case "s": case "S": skipToStory(); break;
        case "f": case "F": toggleFullscreen(); break;
        case "h": case "H": document.body.classList.toggle("hide-overlays"); break;
        case "m": case "M": toggleMute(); break;
        case "r": case "R": toast("Refreshing…", true); refresh(); break;
        case "?": helpEl.hidden = !helpEl.hidden; break;
        case "Escape": helpEl.hidden = true; break;
      }
    });
  }

  function toggleMute() {
    CFG.videos.muted = !CFG.videos.muted;
    var v = S.current && S.current.video;
    if (v) v.muted = CFG.videos.muted;
    toast(CFG.videos.muted ? "Videos muted" : "Video sound on", true);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(function () {});
  }

  function bindCursorHiding() {
    var hide = function () { document.body.classList.add("hide-cursor"); };
    document.addEventListener("mousemove", function () {
      document.body.classList.remove("hide-cursor");
      clearTimeout(S.cursorTimer);
      S.cursorTimer = setTimeout(hide, 3000);
    });
    S.cursorTimer = setTimeout(hide, 3000);
  }

  // ---- Helpers ------------------------------------------------

  function pct(n) { return (n * 100).toFixed(2) + "%"; }
  function hasWebGL() {
    try { var c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (_) { return false; }
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function normalizeConfig(c) {
    var d = c.drive || {}, s = c.stories || {}, q = c.qr || {}, ss = c.slideshow || {}, v = c.videos || {};
    var name = c.name || "Gene";
    var framing = ["smart", "contain", "cover"].indexOf(ss.framing) >= 0 ? ss.framing : "contain";
    return {
      name: name,
      heading: c.heading || ("Remembering " + name),
      subtitle: c.subtitle || "",
      demo: !!c.demo,
      drive: {
        folderId: (d.folderId || "").trim(),
        apiKey: (d.apiKey || "").trim(),
        refreshSeconds: Math.max(15, Number(d.refreshSeconds) || 60),
        includeSubfolders: d.includeSubfolders !== false,
        imageWidth: Number(d.imageWidth) || 1920
      },
      stories: {
        sheetId: (s.sheetId || "").trim(),
        sheetName: s.sheetName || "Form Responses 1",
        formUrl: (s.formUrl || "").trim(),
        maxChars: Number(s.maxChars) || 500,
        photosPerStory: Math.max(1, Number(s.photosPerStory) || 3),
        repeatMinutes: Math.max(0, Number(s.repeatMinutes) || 0) || 5,
        useApprovalColumn: s.useApprovalColumn !== false
      },
      qr: {
        url: (q.url || "").trim(),
        label: q.label || "Scan to add photos or share a memory",
        showStoryQr: q.showStoryQr === true,
        storyLabel: q.storyLabel || "Scan to share a memory"
      },
      videos: {
        enabled: v.enabled !== false,
        maxSeconds: Math.max(5, Number(v.maxSeconds) || 90),
        muted: v.muted === true
      },
      slideshow: {
        photoSeconds: Math.max(3, Number(ss.photoSeconds) || 8),
        storySeconds: Math.max(5, Number(ss.storySeconds) || 14),
        shuffle: ss.shuffle !== false,
        kenBurns: ss.kenBurns !== false,
        showNewBadge: ss.showNewBadge !== false,
        framing: framing,
        coverMinKeep: clamp(Number(ss.coverMinKeep) || 0.6, 0.2, 1),
        groupPhotos: ss.groupPhotos !== false,
        maxPerSlide: clamp(Math.round(Number(ss.maxPerSlide) || 4), 1, 4)
      }
    };
  }
})();
