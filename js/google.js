/* ------------------------------------------------------------
   Google Drive + Google Sheets access (API key only, read-only)
   Exposes window.MemorialGoogle = { listMedia, fetchStories }
   ------------------------------------------------------------ */
(function () {
  "use strict";

  var DRIVE = "https://www.googleapis.com/drive/v3/files";
  var SHEETS = "https://sheets.googleapis.com/v4/spreadsheets/";

  function GoogleError(status, message) {
    var e = new Error(message);
    e.status = status;
    return e;
  }

  async function getJson(url) {
    var res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      var detail = "";
      try {
        var body = await res.json();
        detail = (body.error && body.error.message) || "";
      } catch (_) { /* ignore */ }
      throw GoogleError(res.status, "HTTP " + res.status + (detail ? ": " + detail : ""));
    }
    return res.json();
  }

  // ---- Drive --------------------------------------------------

  async function listFolder(folderId, apiKey) {
    var files = [];
    var pageToken = null;
    do {
      var q = "'" + folderId + "' in parents and trashed = false";
      var params = new URLSearchParams({
        q: q,
        key: apiKey,
        pageSize: "1000",
        orderBy: "createdTime",
        fields: "nextPageToken,files(id,name,mimeType,createdTime,size," +
          "imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height,durationMillis))",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true"
      });
      if (pageToken) params.set("pageToken", pageToken);
      var data = await getJson(DRIVE + "?" + params.toString());
      files = files.concat(data.files || []);
      pageToken = data.nextPageToken || null;
    } while (pageToken);
    return files;
  }

  function thumbUrl(id, width) {
    return "https://drive.google.com/thumbnail?id=" + id + "&sz=w" + width;
  }

  // Returns media items:
  //  photo: { kind:"photo", id, name, createdTime, width, height, src, fallbackSrc }
  //  video: { kind:"video", id, name, createdTime, width, height, durationMs, src, poster }
  async function listMedia(cfg, videosEnabled) {
    var folderIds = [cfg.folderId];
    var seenFolders = {};
    var items = [];
    var depth = 0;
    var width = cfg.imageWidth || 1920;

    while (folderIds.length && depth < 4) {
      var next = [];
      for (var i = 0; i < folderIds.length; i++) {
        var fid = folderIds[i];
        if (seenFolders[fid]) continue;
        seenFolders[fid] = true;
        var files = await listFolder(fid, cfg.apiKey);
        files.forEach(function (f) {
          if (f.mimeType === "application/vnd.google-apps.folder") {
            if (cfg.includeSubfolders) next.push(f.id);
          } else if (/^image\//.test(f.mimeType)) {
            var meta = f.imageMediaMetadata || {};
            var w = meta.width, h = meta.height;
            // Drive reports EXIF rotation separately; swap if sideways.
            if (meta.rotation === 1 || meta.rotation === 3) { var t = w; w = h; h = t; }
            items.push({
              kind: "photo",
              id: f.id,
              name: f.name,
              createdTime: f.createdTime,
              width: w,
              height: h,
              src: thumbUrl(f.id, width),
              fallbackSrc: "https://lh3.googleusercontent.com/d/" + f.id + "=w" + width
            });
          } else if (videosEnabled && /^video\//.test(f.mimeType)) {
            var vm = f.videoMediaMetadata || {};
            items.push({
              kind: "video",
              id: f.id,
              name: f.name,
              createdTime: f.createdTime,
              width: vm.width,
              height: vm.height,
              durationMs: Number(vm.durationMillis) || 0,
              src: DRIVE + "/" + f.id + "?alt=media&key=" + encodeURIComponent(cfg.apiKey),
              poster: thumbUrl(f.id, width)
            });
          }
        });
      }
      folderIds = next;
      depth++;
    }
    items.sort(function (a, b) { return (a.createdTime || "").localeCompare(b.createdTime || ""); });
    return items;
  }

  // ---- Sheets -------------------------------------------------

  function truthy(v) {
    if (v === true) return true;
    var s = String(v || "").trim().toLowerCase();
    return s === "true" || s === "yes" || s === "y" || s === "x" || s === "1" || s === "ok" || s === "approved";
  }

  function pickColumn(headers, patterns) {
    for (var p = 0; p < patterns.length; p++) {
      for (var i = 0; i < headers.length; i++) {
        if (patterns[p].test(headers[i])) return i;
      }
    }
    return -1;
  }

  // Returns story objects: { id, name, text, timestamp }
  async function fetchStories(cfg) {
    var range = encodeURIComponent(cfg.sheetName || "Form Responses 1");
    var url = SHEETS + encodeURIComponent(cfg.sheetId) + "/values/" + range +
      "?key=" + encodeURIComponent(cfg.apiKey) + "&majorDimension=ROWS";
    var data;
    try {
      data = await getJson(url);
    } catch (e) {
      // Wrong tab name? Fall back to the first sheet.
      if (e.status === 400 && cfg.sheetName) {
        data = await getJson(SHEETS + encodeURIComponent(cfg.sheetId) + "/values/A:Z?key=" + encodeURIComponent(cfg.apiKey));
      } else {
        throw e;
      }
    }
    var rows = data.values || [];
    if (rows.length < 2) return [];

    var headers = rows[0].map(function (h) { return String(h || "").trim(); });
    var lower = headers.map(function (h) { return h.toLowerCase(); });
    var tsCol = pickColumn(lower, [/timestamp/]);
    var nameCol = pickColumn(lower, [/^name$/, /your name/, /name/, /who/, /from/]);
    var approveCol = cfg.useApprovalColumn === false ? -1 : pickColumn(lower, [/approve/, /^show/, /^ok/]);
    var storyCol = pickColumn(lower, [/story|memory|memories|message|share|words|remember|note/]);

    if (storyCol < 0) {
      // Pick the column with the longest text on average (excluding the ones we know).
      var best = -1, bestLen = -1;
      for (var c = 0; c < headers.length; c++) {
        if (c === tsCol || c === nameCol || c === approveCol) continue;
        var total = 0;
        for (var r = 1; r < rows.length; r++) total += String(rows[r][c] || "").length;
        if (total > bestLen) { bestLen = total; best = c; }
      }
      storyCol = best;
    }
    if (storyCol < 0) return [];

    var stories = [];
    for (var i = 1; i < rows.length; i++) {
      var row = rows[i];
      var text = String(row[storyCol] || "").trim();
      if (!text) continue;
      if (approveCol >= 0 && !truthy(row[approveCol])) continue;
      if (cfg.maxChars && text.length > cfg.maxChars) {
        text = text.slice(0, cfg.maxChars).replace(/\s+\S*$/, "") + "…";
      }
      stories.push({
        id: "row-" + (i + 1) + "-" + hash(String(row[tsCol] || "") + text),
        name: nameCol >= 0 ? String(row[nameCol] || "").trim() : "",
        text: text,
        timestamp: tsCol >= 0 ? String(row[tsCol] || "") : ""
      });
    }
    return stories;
  }

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  window.MemorialGoogle = { listMedia: listMedia, fetchStories: fetchStories };
})();
