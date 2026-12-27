import { logError, showMessage } from "../common/error-handler.js";
import { MESSAGE_TYPES } from "../common/constants.js";
import { formatQuota } from "../common/quota-format.js";

const userEmail = document.getElementById("user-email");
const loggedInView = document.getElementById("logged-in-view");
const loggedOutView = document.getElementById("logged-out-view");
const loginButton = document.getElementById("login-button");
const logoutButton = document.getElementById("logout-button");
const versionElement = document.getElementById("version");
const statusMessage = document.getElementById("status-message");
const quotaLoading = document.getElementById("quota-loading");
const quotaLines = document.getElementById("quota-lines");
const quotaError = document.getElementById("quota-error");
const quotaRetry = document.getElementById("quota-retry");

document.addEventListener("DOMContentLoaded", initOptions);

async function initOptions() {
  try {
    const manifest = chrome.runtime.getManifest();
    versionElement.textContent = manifest.version;

    showMessage(statusMessage, "Loading...", "info");

    const authStatus = await sendMessageToBackground(MESSAGE_TYPES.AUTH_CHECK);

    if (authStatus.success && authStatus.authenticated) {
      showLoggedInView(authStatus.email);
      statusMessage.textContent = "";
      loadQuota(); // not awaited: the rest of Settings must work while it loads or fails
    } else {
      showLoggedOutView();
      if (authStatus.error) {
        showMessage(statusMessage, authStatus.error, "info");
      } else {
        statusMessage.textContent = "";
      }
    }

    setupEventListeners();
  } catch (error) {
    logError("Error initializing options page", error);
    showLoggedOutView();
    showMessage(statusMessage, "Error initializing settings", "error");
  }
}

function setupEventListeners() {
  quotaRetry.addEventListener("click", loadQuota);

  loginButton.addEventListener("click", async () => {
    try {
      showMessage(statusMessage, "Authenticating...", "info");

      const authResponse = await sendMessageToBackground(MESSAGE_TYPES.AUTH_REQUEST);

      if (authResponse.success) {
        window.location.reload();
      } else {
        showMessage(statusMessage, authResponse.error || "Authentication failed", "error");
      }
    } catch (error) {
      logError("Login error", error);
      showMessage(statusMessage, "Authentication failed", "error");
    }
  });

  logoutButton.addEventListener("click", async () => {
    try {
      showMessage(statusMessage, "Logging out...", "info");

      const logoutResponse = await sendMessageToBackground(MESSAGE_TYPES.AUTH_LOGOUT);

      if (logoutResponse.success) {
        window.location.reload();
      } else {
        showMessage(statusMessage, logoutResponse.error || "Logout failed", "error");
      }
    } catch (error) {
      logError("Logout error", error);
      showMessage(statusMessage, "Logout failed", "error");
    }
  });
}

// Free saves left and purchased credits. Loaded on every open and not cached, because the app
// spends the same quota.
async function loadQuota() {
  showQuotaPart(quotaLoading);
  try {
    const response = await sendMessageToBackground(MESSAGE_TYPES.GET_QUOTA);
    if (!response?.success) {
      throw new Error(response?.error || "Quota request failed");
    }
    quotaLines.replaceChildren(...formatQuota(response.quota).map(quotaLine));
    showQuotaPart(quotaLines);
  } catch (error) {
    logError("Quota load error", error);
    showQuotaPart(quotaError);
  }
}

function showQuotaPart(visible) {
  for (const part of [quotaLoading, quotaLines, quotaError]) {
    part.hidden = part !== visible;
  }
}

function quotaLine({ label, value, detail }) {
  const line = document.createElement("div");
  line.append(textElement("dt", label), textElement("dd", value));
  if (detail) {
    const detailElement = textElement("dd", detail);
    detailElement.className = "quota-detail";
    line.append(detailElement);
  }
  return line;
}

function textElement(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

// UI state management
function showLoggedInView(email) {
  loggedInView.style.display = "block";
  loggedOutView.style.display = "none";
  userEmail.textContent = email || "Unknown user";
}

function showLoggedOutView() {
  loggedInView.style.display = "none";
  loggedOutView.style.display = "block";
}

// Communication with background script
function sendMessageToBackground(type, data) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, data }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}
