const EXTENSION_STORAGE_KEY_TOKEN = "gr_id_token";
const EXTENSION_STORAGE_KEY_UID = "gr_uid";
const WEBSITE_URL = "https://gradescope-scraper.vercel.app";

async function init() {
  const result = await chrome.storage.local.get([
    EXTENSION_STORAGE_KEY_TOKEN,
    EXTENSION_STORAGE_KEY_UID,
  ]);

  const uid = result[EXTENSION_STORAGE_KEY_UID];
  const token = result[EXTENSION_STORAGE_KEY_TOKEN];

  if (uid && token) {
    showLoggedIn(uid);
  } else {
    showLoggedOut();
  }
}

function showLoggedIn(uid) {
  document.getElementById("logged-out").style.display = "none";
  document.getElementById("logged-in").style.display = "block";
  document.getElementById("user-email").textContent = uid;
}

function showLoggedOut() {
  document.getElementById("logged-out").style.display = "block";
  document.getElementById("logged-in").style.display = "none";
}

document.getElementById("open-website").addEventListener("click", () => {
  chrome.tabs.create({ url: WEBSITE_URL + "/auth" });
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ action: "LOGOUT" });
  showLoggedOut();
});

init();
