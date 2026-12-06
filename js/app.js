/* ------------------------------------------------------------
   Memorial slideshow — main app
   Photos come from a shared Google Drive folder, stories from a
   Google Sheet (filled by a Google Form). Both are polled so new
   contributions appear on screen during the event.
   ------------------------------------------------------------ */
(function () {
  "use strict";

  var RAW = window.MEMORIAL_CONFIG || {};
  var CFG = normalizeConfig(RAW);
  var DEMO = !!CFG.demo || !CFG.drive.folderId || /[?&]demo\b/.test(location.search);

  // ---- DOM ----------------------------------------------------
  var layers = [document.getElementById("slide-a"), document.getElementById("slide-b")];
  var activeLayer = 0;
  var toastEl = document.getElementById("toast");
  var helpEl = document.getElementById("help");

  // ---- State --------------------------------------------------
  var S = {
    photos: {},          // id -> photo
    photoOrder: [],      // ids for the current pass
    photoPos: 0,
    stories: [],
    storyPos: 0,
    newPhotos: [],       // ids that arrived during the event
    newStories: [],
    photosSinceStory: 0,
    history: [],
    historyPos: -1,
    timer: null,
    paused: false,
    loadedOnce: false,
    lastError: null,
    cursorTimer: null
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
  bindCursorHiding();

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

    var jobs = [window.MemorialGoogle.listPhotos(CFG.drive)];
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
      mergePhotos(results[0].value);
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
    mergePhotos(window.MemorialDemo.photos(9));
    mergeStories(window.MemorialDemo.stories);
    S.loadedOnce = true;
    // Pretend a guest adds a photo and a story a little later.
    setTimeout(function () {
      var extra = window.MemorialDemo.photos(10);
      mergePhotos(extra);
    }, 25000);
    setTimeout(function () {
      mergeStories(window.MemorialDemo.stories.concat([{
        id: "demo-s-late", name: "Someone in the room", text: "I just scanned the code. Hi Gene. We miss you already."
      }]));
    }, 40000);
    return Promise.resolve();
  }

  function mergePhotos(list) {
    var seen = {};
    list.forEach(function (p) {
      seen[p.id] = true;
      if (!S.photos[p.id]) {
        S.photos[p.id] = p;
        if (S.loadedOnce) {
          S.newPhotos.push(p.id);
        }
      }
    });
    // Drop photos that were removed from the folder.
    Object.keys(S.photos).forEach(function (id) {
      if (!seen[id]) delete S.photos[id];
    });
    S.photoOrder = S.photoOrder.filter(function (id) { return S.photos[id]; });
    if (S.loadedOnce && S.newPhotos.length) {
      toast(S.newPhotos.length === 1 ? "A new photo was just added" : S.newPhotos.length + " new photos were just added", true);
    }
  }

  function mergeStories(list) {
    var known = {};
    S.stories.forEach(function (s) { known[s.id] = true; });
    list.forEach(function (s) {
      if (!known[s.id] && S.loadedOnce) S.newStories.push(s);
    });
    S.stories = list;
    if (S.storyPos >= S.stories.length) S.storyPos = 0;
  }

  // ============================================================
  //  Scheduling
  // ============================================================

  function nextItem() {
    var photoIds = Object.keys(S.photos);
    var haveStories = S.stories.length > 0;

    if (S.newPhotos.length) {
      var nid = S.newPhotos.shift();
      if (S.photos[nid]) return { type: "photo", photo: S.photos[nid], isNew: true };
    }
    if (S.newStories.length) {
      return { type: "story", story: S.newStories.shift(), isNew: true };
    }
    if (haveStories && (S.photosSinceStory >= CFG.stories.photosPerStory || !photoIds.length)) {
      S.photosSinceStory = 0;
      var story = S.stories[S.storyPos % S.stories.length];
      S.storyPos = (S.storyPos + 1) % S.stories.length;
      return { type: "story", story: story };
    }
    if (photoIds.length) {
      if (S.photoPos >= S.photoOrder.length) {
        S.photoOrder = CFG.slideshow.shuffle ? shuffle(photoIds.slice()) : photoIds.slice();
        S.photoPos = 0;
      }
      var id = S.photoOrder[S.photoPos++];
      S.photosSinceStory++;
      return { type: "photo", photo: S.photos[id] };
    }
    return { type: "empty" };
  }

  async function advance() {
    clearTimeout(S.timer);
    if (S.historyPos < S.history.length - 1) {
      S.historyPos++;
      return render(S.history[S.historyPos]);
    }
    // Find the next item that can actually be shown (skips broken images).
    var tries = Object.keys(S.photos).length + S.stories.length + 2;
    while (tries-- > 0) {
      var item = nextItem();
      if (item.type === "photo") {
        var ok = await preload(item.photo);
        if (!ok) { delete S.photos[item.photo.id]; continue; }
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
    if (S.paused) {
      clearTimeout(S.timer);
      toast("Paused — press space to continue", true, true);
    } else {
      clearToast();
      advance();
    }
  }

  // ============================================================
  //  Rendering
  // ============================================================

  function render(item) {
    var incoming = layers[1 - activeLayer];
    var outgoing = layers[activeLayer];
    incoming.className = "slide";
    incoming.innerHTML = "";
    var duration;

    if (item.type === "photo") {
      duration = CFG.slideshow.photoSeconds;
      incoming.style.setProperty("--photo-duration", (duration + 2) + "s");
      if (CFG.slideshow.kenBurns) incoming.classList.add("ken-burns");

      var bg = document.createElement("img");
      bg.className = "photo-bg";
      bg.alt = "";
      bg.src = item.photo.loadedSrc || item.photo.src;
      incoming.appendChild(bg);

      var img = document.createElement("img");
      img.className = "photo";
      img.alt = item.photo.name || "Photo";
      img.src = item.photo.loadedSrc || item.photo.src;
      incoming.appendChild(img);

      if (item.isNew && CFG.slideshow.showNewBadge) {
        var badge = document.createElement("div");
        badge.className = "badge";
        badge.textContent = "Just added";
        incoming.appendChild(badge);
      }
    } else if (item.type === "story") {
      var words = item.story.text.split(/\s+/).filter(Boolean).length;
      duration = Math.min(45, Math.max(CFG.slideshow.storySeconds, 3 + words / 2.5));

      incoming.classList.add("story-slide");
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
      incoming.appendChild(wrap);
      if (item.isNew && CFG.slideshow.showNewBadge) {
        var sbadge = document.createElement("div");
        sbadge.className = "badge";
        sbadge.textContent = "New memory";
        incoming.appendChild(sbadge);
      }
    } else {
      duration = 10;
      incoming.appendChild(messageNode(
        "No photos yet",
        "Scan the code to add the first one — it will show up here."
      ));
    }

    // Crossfade
    void incoming.offsetWidth; // flush so the transition runs
    incoming.classList.add("is-visible");
    outgoing.classList.remove("is-visible");
    activeLayer = 1 - activeLayer;

    schedule(duration);
  }

  function showMessage(title, body) {
    clearTimeout(S.timer);
    var incoming = layers[1 - activeLayer];
    var outgoing = layers[activeLayer];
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

  // Loads the image off-screen first so the crossfade never shows a blank.
  function preload(photo) {
    return new Promise(function (resolve) {
      var tryUrl = function (url, next) {
        var img = new Image();
        img.onload = function () { photo.loadedSrc = url; resolve(true); };
        img.onerror = function () { next ? next() : resolve(false); };
        img.src = url;
      };
      tryUrl(photo.src, function () {
        if (photo.fallbackSrc && photo.fallbackSrc !== photo.src) tryUrl(photo.fallbackSrc, null);
        else resolve(false);
      });
    });
  }

  // ---- QR codes -----------------------------------------------

  function renderQrPanel() {
    var panel = document.getElementById("qr-panel");
    panel.innerHTML = "";
    var mainUrl = CFG.qr.url ||
      (CFG.drive.folderId ? "https://drive.google.com/drive/folders/" + CFG.drive.folderId : "") ||
      new URL("share.html", location.href).href;
    panel.appendChild(qrCard(mainUrl, CFG.qr.label));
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

  function bindKeys() {
    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case " ": e.preventDefault(); togglePause(); break;
        case "ArrowRight": S.historyPos = Math.min(S.historyPos, S.history.length - 1); advance(); break;
        case "ArrowLeft": previous(); break;
        case "s": case "S": skipToStory(); break;
        case "f": case "F": toggleFullscreen(); break;
        case "h": case "H": document.body.classList.toggle("hide-overlays"); break;
        case "r": case "R": toast("Refreshing…", true); refresh(); break;
        case "?": helpEl.hidden = !helpEl.hidden; break;
        case "Escape": helpEl.hidden = true; break;
      }
    });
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

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function normalizeConfig(c) {
    var d = c.drive || {}, s = c.stories || {}, q = c.qr || {}, ss = c.slideshow || {};
    var name = c.name || "Gene";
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
        useApprovalColumn: s.useApprovalColumn !== false
      },
      qr: {
        url: (q.url || "").trim(),
        label: q.label || "Scan to add your photos",
        showStoryQr: q.showStoryQr !== false,
        storyLabel: q.storyLabel || "Scan to share a memory"
      },
      slideshow: {
        photoSeconds: Math.max(3, Number(ss.photoSeconds) || 8),
        storySeconds: Math.max(5, Number(ss.storySeconds) || 14),
        shuffle: ss.shuffle !== false,
        kenBurns: ss.kenBurns !== false,
        showNewBadge: ss.showNewBadge !== false
      }
    };
  }
})();
