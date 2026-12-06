/* ------------------------------------------------------------
   Demo data — used when demo: true or no Drive folder is set.
   Generates soft gradient "photos" so the layout can be checked
   without any Google setup.
   ------------------------------------------------------------ */
(function () {
  "use strict";

  var palettes = [
    ["#5b3a29", "#d9b48a"], ["#2f3a4a", "#9fb3c8"], ["#3b4a3a", "#b7c9a8"],
    ["#4a2f3a", "#c89fb3"], ["#4a4030", "#e0cfa0"], ["#243640", "#7fa6b5"],
    ["#50301f", "#e8a877"], ["#36303f", "#b8a9d1"], ["#3a3a2a", "#cfd0a0"]
  ];
  var sizes = [[1600, 1067], [1067, 1600], [1600, 1200], [1200, 1600], [1600, 900], [1400, 1400]];

  function svgPhoto(i) {
    var p = palettes[i % palettes.length];
    var s = sizes[i % sizes.length];
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + s[0] + '" height="' + s[1] + '" viewBox="0 0 ' + s[0] + ' ' + s[1] + '">' +
      '<defs><radialGradient id="g" cx="' + (30 + (i * 17) % 40) + '%" cy="' + (30 + (i * 23) % 40) + '%" r="80%">' +
      '<stop offset="0" stop-color="' + p[1] + '"/><stop offset="1" stop-color="' + p[0] + '"/></radialGradient></defs>' +
      '<rect width="100%" height="100%" fill="url(#g)"/>' +
      '<circle cx="' + (s[0] * 0.7) + '" cy="' + (s[1] * 0.3) + '" r="' + (Math.min(s[0], s[1]) * 0.18) + '" fill="rgba(255,255,255,0.12)"/>' +
      '<text x="50%" y="52%" text-anchor="middle" font-family="Georgia, serif" font-size="' + (Math.min(s[0], s[1]) * 0.07) + '" fill="rgba(255,255,255,0.55)">Sample photo ' + (i + 1) + '</text>' +
      '</svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function photos(n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var s = sizes[i % sizes.length];
      out.push({
        id: "demo-" + i,
        name: "Sample photo " + (i + 1),
        createdTime: new Date(Date.now() - (n - i) * 60000).toISOString(),
        width: s[0],
        height: s[1],
        src: svgPhoto(i),
        fallbackSrc: svgPhoto(i)
      });
    }
    return out;
  }

  var stories = [
    { id: "demo-s1", name: "Maya", text: "Gene was the first person to show up and the last to leave, every single time. He'd stay to wash dishes and then somehow convince you to go get pancakes at 1am." },
    { id: "demo-s2", name: "The Thursday crew", text: "Nobody ever won an argument with Gene about music. Nobody ever really wanted to." },
    { id: "demo-s3", name: "Dad", text: "When you were seven you decided we should build a boat. We built a boat. It did not float. You laughed harder than I have ever seen anyone laugh, and we built another one.\n\nThat one floated." },
    { id: "demo-s4", name: "", text: "Thank you for always saving me a seat." }
  ];

  window.MemorialDemo = { photos: photos, stories: stories };
})();
