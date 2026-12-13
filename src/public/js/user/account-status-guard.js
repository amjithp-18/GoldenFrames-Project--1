(function () {
  "use strict";

  const POLL_INTERVAL_MS = 12000;
  const DEFAULT_BLOCKED_MSG = "Your account has been blocked by the administrator.";
  const DEFAULT_LOGIN_URL = `/login?error=${encodeURIComponent(DEFAULT_BLOCKED_MSG)}`;

  let pollTimer = null;
  let isModalVisible = false;
  let targetRedirectUrl = DEFAULT_LOGIN_URL;

  function showBlockedModal(message, redirectUrl) {
    if (isModalVisible) return;
    isModalVisible = true;

    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    targetRedirectUrl = redirectUrl || `/login?error=${encodeURIComponent(message || DEFAULT_BLOCKED_MSG)}`;

    const modal = document.getElementById("gfBlockedModal");
    const msgEl = document.getElementById("gfBlockedModalMsg");
    if (msgEl) {
      msgEl.textContent = message || DEFAULT_BLOCKED_MSG;
    }
    if (modal) {
      modal.classList.remove("d-none");
      modal.style.display = "flex";
      modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      const ackBtn = document.getElementById("gfBlockedAckBtn");
      if (ackBtn) ackBtn.focus();
    } else {
      window.location.href = targetRedirectUrl;
    }
  }

  async function checkSessionStatus() {
    if (isModalVisible) return;
    try {
      const res = await nativeFetch("/api/auth/session-status", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      const data = await res.json().catch(() => null);
      if (data && data.isBlocked === true) {
        showBlockedModal(data.message, data.redirectUrl);
      }
    } catch (_) {
      // Ignore transient network errors during background polling
    }
  }

  // Keep reference to native fetch and intercept any 403 isBlocked API response immediately
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function (...args) {
    const response = await nativeFetch(...args);
    if (response.status === 403) {
      try {
        const cloned = response.clone();
        const contentType = cloned.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const data = await cloned.json();
          if (data && data.isBlocked === true) {
            showBlockedModal(data.message, data.redirectUrl);
          }
        }
      } catch (_) {
        // Ignore parse errors
      }
    }
    return response;
  };

  document.addEventListener("DOMContentLoaded", () => {
    const modal = document.getElementById("gfBlockedModal");
    if (!modal) return;

    const ackBtn = document.getElementById("gfBlockedAckBtn");
    if (ackBtn) {
      ackBtn.addEventListener("click", () => {
        window.location.href = targetRedirectUrl;
      });
    }

    // Start lightweight polling every 12 seconds
    pollTimer = setInterval(checkSessionStatus, POLL_INTERVAL_MS);

    // Also check immediately if user returns to this tab
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        checkSessionStatus();
      }
    });
  });
})();
