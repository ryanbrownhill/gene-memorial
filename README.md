# Remembering Gene — memorial slideshow

A single web page you put on a projector or TV during a memorial. It:

- shows every photo and video in a shared **Google Drive folder**, and picks up
  new ones as guests add them during the event (with a small "Just added" tag),
- keeps **faces centred and in frame**: photos are scanned for faces in the
  browser, the slow zoom drifts toward them, and when a photo fills the screen
  the crop is placed around them,
- shows **up to four photos at a time**, laid out in justified rows so they
  fill the screen, with single photos shown whole,
- shows **one QR code** in the corner that opens a phone-friendly page with two
  choices: *Add photos or a video* and *Share a memory*,
- lets guests upload photos **without a Google account**, through a tiny relay
  script that runs under your account (optional, see "Uploads"),
- mixes in **written memories** that guests submit through a short Google Form
  (with a character limit), shown as full-screen quote cards.

No server, no build step, no accounts for guests to make on your site.
It is plain HTML/CSS/JS and runs for free on GitHub Pages.

Open `index.html?demo=1` to see the layout with sample photos and stories.

---

## 1. The photo folder (Google Drive)

1. In Google Drive, create a folder, e.g. **Photos of Gene**.
2. Right-click → **Share** → under *General access* choose
   **Anyone with the link**, and set the role:
   - **Editor** if you want guests with Google accounts to add photos directly,
   - **Viewer** if you only want them to be able to look and download.
3. Copy the folder link. It looks like
   `https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz`.
   The long part at the end is your **folder ID**.

> Google requires a signed-in Google account to upload *directly* into a Drive
> folder, even one shared as "anyone can edit". Viewing and downloading works
> without one. To let anyone upload from the share page, set up the relay in
> section 4.

## 2. An API key (lets the page read the folder)

The page reads the folder through Google's public API. That needs a free
API key, which you lock to your website so nobody else can use it.

1. Go to <https://console.cloud.google.com/> and create a project
   (any name, e.g. *Gene memorial*).
2. **APIs & Services → Library**: enable **Google Drive API**.
   If you want stories too, also enable **Google Sheets API**.
3. **APIs & Services → Credentials → Create credentials → API key**.
4. Click the new key to edit it:
   - *Application restrictions*: **Websites**, add
     `https://YOUR-GITHUB-USERNAME.github.io/*`
     (and `http://localhost:*/*` if you want to test on your laptop).
   - *API restrictions*: **Restrict key** → tick Google Drive API
     (and Google Sheets API).
5. Copy the key.

The key will be visible in the page source. That's expected for browser keys;
the website restriction is what protects it.

## 3. Stories (optional): Google Form → Google Sheet

1. Create a **Google Form** with two questions:
   - *Your name* — short answer (can be optional).
   - *A memory of Gene* — paragraph. Click the three dots on the question →
     **Response validation** → *Length* → *Maximum character count* → e.g. `500`.
2. Under **Settings**, leave *Require sign-in* off so anyone can write.
3. **Responses → Link to Sheets** to create the spreadsheet of answers.
4. Open that spreadsheet → **Share** → *Anyone with the link* → **Viewer**.
   Copy its ID from the URL:
   `https://docs.google.com/spreadsheets/d/THIS-LONG-PART/edit`.
5. In the Form, **Send → link icon**, tick *Shorten URL*, copy the link.

**Moderation (recommended):** add a column to the response sheet with the
header `Approved`. Then only rows where you've typed `yes` (or ticked a
checkbox) appear on screen. Have a friend keep the sheet open on their phone
during the event. If there's no such column, every response shows as it
arrives.

## 4. Uploads without a Google account (optional)

A small Google Apps Script, running as you, accepts files from the share page
and drops them into the folder. Guests just tap "Choose photos".

1. Go to <https://script.google.com/> → **New project**.
2. Replace the contents of `Code.gs` with `apps-script/Code.gs` from this repo,
   and put your folder ID in `FOLDER_ID`.
3. **Project settings** (gear) → tick *Show "appsscript.json"* → replace that
   file's contents with `apps-script/appsscript.json`.
4. In the editor, pick the `authorize` function and press **Run** once.
   Approve the permission prompt (it asks for Drive access, which is what lets
   the script save into your folder).
5. **Deploy → New deployment → Web app**: *Execute as* **Me**,
   *Who has access* **Anyone**. Deploy and copy the **Web app URL**.
6. Put that URL in `config.js` under `upload.scriptUrl`.

Files up to `upload.maxMB` (default 30 MB) go through the relay; larger ones get
a message pointing to the Drive folder link. Uploads are tagged with the
guest's name (if given) in the file's description in Drive.

## 5. Fill in `config.js`

```js
name: "Gene",
heading: "Remembering Gene",
subtitle: "1961 – 2026",
drive:   { folderId: "1AbC…", apiKey: "AIza…", … },
upload:  { scriptUrl: "https://script.google.com/macros/s/…/exec" },
stories: { sheetId: "1XyZ…", formUrl: "https://forms.gle/…", maxChars: 500, … },
```

Everything else has sensible defaults and is commented in the file, including
video playback (`videos`) and how photos are framed (`slideshow.framing`).

## 6. Put it online (GitHub Pages)

1. Push this repo to GitHub. The repo must be **public** for Pages on a free
   account (Settings → General → Danger zone → Change visibility).
2. **Settings → Pages → Build and deployment**: Source *Deploy from a branch*,
   branch `main`, folder `/ (root)`. Save.
3. After a minute the site is at `https://YOUR-USERNAME.github.io/REPO-NAME/`.
   That's the address you lock the API key to in step 2.

To test locally first:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

## On the day

- Open the page in Chrome on the laptop that feeds the projector.
- Press **F** for fullscreen. (If you turn video sound on with **M**, click
  the page once first; browsers require that before playing audio.)
- Keep the laptop from sleeping.
- Tap, click or swipe to move: anywhere goes forward, the left edge or a
  swipe right goes back. Works on phones too (one photo at a time there,
  with a button to the share page instead of the QR code).
- Keys: **Space** pause · **→ / ←** next / previous · **S** jump to a story ·
  **M** mute / unmute videos · **H** hide the title and QR code ·
  **R** refresh now · **?** help.
- New photos, videos and stories are checked for every 60 seconds and jump the queue.
- A stable internet connection is required (phone hotspot works fine).
  If Google can't be reached, a red message appears at the bottom with the reason.

### What shows up

- Any image file in the folder (JPEG, PNG, HEIC, GIF, WebP…), including inside
  sub-folders. Google makes the on-screen version, so phone photos in HEIC work.
- Videos play silently by default (press **M** to turn sound on) and are cut off after
  `videos.maxSeconds` (default 90). The browser must be able to play the file:
  Chrome on a Mac plays iPhone videos; on other machines a video it can't decode
  is skipped.
- Photos or videos removed from the folder disappear from the show at the next refresh.
- Stories longer than `maxChars` are trimmed on screen with an ellipsis.

### Framing

Face detection runs in the browser (MediaPipe, bundled in `vendor/mediapipe`,
nothing is sent anywhere). With `slideshow.framing: "smart"` (default), a photo
fills the screen centred on the faces when that keeps at least 60% of the photo
visible; otherwise the whole photo is shown on a blurred backdrop, with the
slow zoom centred on the faces. No faces found → the whole photo is shown.

## Files

| File | What it is |
|------|-----------|
| `index.html` | The slideshow page |
| `share.html` | Phone page the QR code opens: upload photos, or go to the memory form |
| `config.js` | All settings |
| `js/app.js` | Slideshow logic, framing, video playback |
| `js/google.js` | Reading Drive and Sheets |
| `js/faces.js` | Face detection (loads MediaPipe from `vendor/mediapipe`) |
| `js/demo.js` | Sample data for demo mode |
| `apps-script/` | The upload relay script to paste into Google Apps Script |
| `vendor/qrcode.js` | QR code generator (MIT, Kazuhiko Arase) |
| `vendor/mediapipe/` | MediaPipe Tasks Vision runtime + BlazeFace model (Apache 2.0) |
