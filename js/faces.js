/* ------------------------------------------------------------
   Face detection (MediaPipe BlazeFace, runs in the browser)
   Loaded as a module. Exposes window.MemorialFaces:
     ready   -> Promise that resolves true when the detector works
     detect(img) -> Promise<{ x, y, w, h, cx, cy, count } | null>
                   all values normalized 0..1 relative to the image
   If anything fails to load, the slideshow simply runs without it.
   ------------------------------------------------------------ */
const api = { ready: null, state: "loading", detect: async () => null };
window.MemorialFaces = api;

api.ready = (async () => {
  try {
    const base = new URL("../vendor/mediapipe/", import.meta.url).href;
    const { FaceDetector, FilesetResolver } = await import(base + "vision_bundle.mjs");
    const fileset = await FilesetResolver.forVisionTasks(base);
    const detector = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: base + "blaze_face_short_range.tflite" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.5
    });

    api.detect = async (img) => {
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (!w || !h) return null;
      let result;
      try {
        result = detector.detect(img);
      } catch (e) {
        return null; // e.g. tainted cross-origin image
      }
      const faces = (result && result.detections || [])
        .map(d => d.boundingBox)
        .filter(Boolean);
      if (!faces.length) return null;
      // Union of all faces, normalized.
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      faces.forEach(b => {
        x0 = Math.min(x0, b.originX / w);
        y0 = Math.min(y0, b.originY / h);
        x1 = Math.max(x1, (b.originX + b.width) / w);
        y1 = Math.max(y1, (b.originY + b.height) / h);
      });
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, count: faces.length };
    };
    api.state = "ready";
    return true;
  } catch (e) {
    api.state = "failed: " + (e && e.message ? e.message : e);
    console.warn("Face detection unavailable:", e && e.message ? e.message : e);
    return false;
  }
})();
