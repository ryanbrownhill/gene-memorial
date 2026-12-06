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

  // --- Photos: the shared Google Drive folder ---------------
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
    // Show a story after this many photos
    photosPerStory: 3,
    // If your sheet has a column whose header contains "approve",
    // only rows marked yes / TRUE / x are shown. Auto-detected.
    // Set to false to ignore that column.
    useApprovalColumn: true
  },

  // --- QR codes in the corner -------------------------------
  qr: {
    // Where the main QR code points. Leave "" to use the Drive folder.
    // You could also point it to share.html on this site, which
    // offers both "add photos" and "share a memory" buttons.
    url: "",
    label: "Scan to add your photos",
    // Show a second QR code for the story form when formUrl is set
    showStoryQr: true,
    storyLabel: "Scan to share a memory"
  },

  // --- Slideshow timing ------------------------------------
  slideshow: {
    photoSeconds: 8,       // How long each photo stays up
    storySeconds: 14,      // Minimum time for a story (longer ones get more)
    shuffle: true,         // Random order each pass (new photos still jump the queue)
    kenBurns: true,        // Gentle slow zoom on photos
    showNewBadge: true     // "Just added" tag on photos that arrive during the event
  },

  // --- Demo ------------------------------------------------
  // true shows sample photos + stories without touching Google,
  // so you can see the layout. Also forced on when folderId is "".
  demo: false
};
