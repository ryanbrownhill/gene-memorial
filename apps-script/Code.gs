/**
 * Upload relay for the memorial site.
 *
 * Deployed as a web app that runs as the folder owner and is open to
 * "Anyone", so guests can add photos from share.html without a Google
 * account. It only ever writes into FOLDER_ID.
 *
 * share.html POSTs JSON: { name, mimeType, data (base64), uploader }
 */
var FOLDER_ID = "1mSbZ1RaIWijHThKtkGAqsXauX8mKA_m-";
var MAX_BYTES = 45 * 1024 * 1024;

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || "{}");
    if (!body.data) throw new Error("No file data");
    var bytes = Utilities.base64Decode(body.data);
    if (bytes.length > MAX_BYTES) throw new Error("File too large");
    var mime = String(body.mimeType || "application/octet-stream");
    if (!/^(image|video)\//.test(mime)) throw new Error("Only photos and videos, please");

    var name = String(body.name || "upload").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
    var blob = Utilities.newBlob(bytes, mime, name);
    var file = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
    var uploader = String(body.uploader || "").trim().slice(0, 80);
    if (uploader) file.setDescription("Added by " + uploader);

    return json({ ok: true, id: file.getId(), name: file.getName() });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return json({ ok: true, service: "memorial upload relay" });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Run this once from the editor to grant the script access to Drive. */
function authorize() {
  var folder = DriveApp.getFolderById(FOLDER_ID);
  Logger.log("OK — can write to: " + folder.getName());
}
