// ============================================================
//  Memorial slideshow configuration
//  Edit the values below, save, and reload the page.
//  Everything here is public (it ships to the browser), so keep
//  the API key restricted to your website domain (see README).
// ============================================================
window.MEMORIAL_CONFIG = {

  // --- Who this is for -------------------------------------
  name: "Gene",                 // Short name used in headings
  heading: "Remembering Gene",  // Large title in the corner
  subtitle: "",                 // e.g. "1961 – 2026" (leave "" to hide)

  // --- Photos and videos: the shared Google Drive folder ----
  drive: {
    // The long ID from the folder URL:
    // https://drive.google.com/drive/folders/<THIS PART>
    folderId: "1mSbZ1RaIWijHThKtkGAqsXauX8mKA_m-",
    // A browser API key with the Google Drive API (and Sheets API)
    // enabled, restricted to your site's domain. See README.
    apiKey: "AIzaSyDXwEWKk-FFBBJRkug5qatcGv-0_N5Sd8s",
    // How often to look for newly added photos (seconds)
    refreshSeconds: 60,
    // Also look inside sub-folders people might create
    includeSubfolders: true,
    // Largest image size to request from Drive (pixels, longest side)
    imageWidth: 1920
  },

  // --- Uploads without a Google account ----------------------
  upload: {
    // URL of the Apps Script relay (see README, "Uploads"). When set,
    // share.html shows a plain "choose photos" button that works for
    // anyone. When "", share.html links to the Drive folder instead,
    // which needs a Google account.
    scriptUrl: "",
    // Largest single file guests can send through the relay (MB)
    maxMB: 30
  },

  // --- Stories: Google Form -> Google Sheet ------------------
  stories: {
    // Leave sheetId "" to turn stories off.
    // The long ID from the Sheet URL:
    // https://docs.google.com/spreadsheets/d/<THIS PART>/edit
    sheetId: "1YLtEJlo-2u637XR_YOhNyMQV_OQ4pnnIGPSJCrni3yY",
    // Sheet tab name holding the responses (Forms uses this by default)
    sheetName: "Form Responses 1",
    // Public link to the Google Form where people write their memory
    formUrl: "https://docs.google.com/forms/d/e/1FAIpQLSft6bGQeIxAj0bsmowWCI-9GH4cXjnVK_LgNlWEEimwc_GJVw/viewform",
    // Safety net: anything longer than this is trimmed on screen.
    // Set the same limit in the Form's response validation.
    maxChars: 500,
    // Show a story after this many photo slides...
    photosPerStory: 7,
    // ...but never repeat the same story within this many minutes, so a
    // handful of early memories don't loop all evening
    repeatMinutes: 5,
    // If your sheet has a column whose header contains "approve",
    // only rows marked yes / TRUE / x are shown. Auto-detected.
    // Set to false to ignore that column.
    useApprovalColumn: true
  },

  // --- QR code in the corner --------------------------------
  qr: {
    // Where the QR code points. Leave "" for this site's share.html,
    // which offers "Add photos" and "Share a memory" on one page.
    url: "",
    label: "Scan to add photos or share a memory",
    // Also show a second QR code straight to the story form
    showStoryQr: false,
    storyLabel: "Scan to share a memory"
  },

  // --- Videos -----------------------------------------------
  videos: {
    enabled: true,      // Play videos from the folder (otherwise they're skipped)
    maxSeconds: 90,     // Longer videos are cut off after this
    muted: true         // Play videos silently (press M during the show to turn sound on)
  },

  // --- Slideshow timing and framing --------------------------
  slideshow: {
    photoSeconds: 6,       // How long each photo stays up (groups get a little longer)
    storySeconds: 8,       // Minimum time for a story (longer ones get more)
    shuffle: true,         // Random order each pass (new photos still jump the queue)
    kenBurns: true,        // Gentle slow zoom on photos, centred on faces when found
    showNewBadge: true,    // "Just added" tag on photos that arrive during the event
    // Show several photos at once, laid out to fill the screen
    // (new arrivals still get the screen to themselves)
    groupPhotos: true,
    maxPerSlide: 4,
    // How a single photo fills the screen:
    //  "contain" always show the whole photo, with a blurred backdrop;
    //            the slow zoom is centred on faces (default)
    //  "smart"   fill the screen, centred on faces, when that keeps most of
    //            the photo; otherwise like "contain"
    //  "cover"   always fill the screen, centred on faces when found
    framing: "contain",
    // For "smart": only fill the screen if at least this share of the
    // photo stays visible (0.6 = 60%)
    coverMinKeep: 0.6
  },

  // --- Demo ------------------------------------------------
  // true shows sample photos + stories without touching Google,
  // so you can see the layout. Also forced on when folderId is "".
  demo: false
};
