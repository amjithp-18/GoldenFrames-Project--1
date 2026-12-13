/**
 * GoldenFrames Enterprise Admin Toast Notification System
 * Reusable lightweight toast notification utility
 */

(function () {
  function getToastContainer() {
    let container = document.getElementById("gfToastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "gfToastContainer";
      container.className = "gf-toast-container";
      container.setAttribute("aria-live", "polite");
      container.setAttribute("aria-atomic", "true");
      document.body.appendChild(container);
    }
    return container;
  }

  /**
   * Display a polished toast notification
   * @param {string} message - Toast message to display
   * @param {'success' | 'error'} type - 'success' or 'error'
   * @param {number} duration - Display time in milliseconds (default: 3500)
   */
  function showToast(message, type = "success", duration = 3500) {
    if (!message || typeof message !== "string") return;

    const trimmedMsg = message.trim();
    if (!trimmedMsg) return;

    const container = getToastContainer();

    // Prevent duplicate toast if an identical active message is currently visible
    const existingToasts = container.querySelectorAll(".gf-toast");
    for (let i = 0; i < existingToasts.length; i++) {
      const activeMsgEl = existingToasts[i].querySelector(".gf-toast-message");
      if (activeMsgEl && activeMsgEl.textContent === trimmedMsg) {
        return;
      }
    }

    // Normalize notification type
    const normalizedType = (() => {
      const t = String(type || "success").toLowerCase().trim();
      if (t === "error" || t === "danger") return "error";
      if (t === "warning" || t === "warn") return "warning";
      if (t === "info" || t === "information") return "info";
      return "success";
    })();

    const toast = document.createElement("div");
    toast.className = `gf-toast ${normalizedType}`;
    toast.setAttribute("role", "alert");

    // Icon element
    const iconWrapper = document.createElement("div");
    iconWrapper.className = "gf-toast-icon";
    const icon = document.createElement("i");
    switch (normalizedType) {
      case "error":
        icon.className = "fa-solid fa-circle-exclamation";
        break;
      case "warning":
        icon.className = "fa-solid fa-triangle-exclamation";
        break;
      case "info":
        icon.className = "fa-solid fa-circle-info";
        break;
      case "success":
      default:
        icon.className = "fa-solid fa-circle-check";
        break;
    }
    iconWrapper.appendChild(icon);

    // Text content container
    const contentWrapper = document.createElement("div");
    contentWrapper.className = "gf-toast-content";
    const msgEl = document.createElement("span");
    msgEl.className = "gf-toast-message";
    msgEl.textContent = trimmedMsg; // Secure text insertion prevents HTML / script injection
    contentWrapper.appendChild(msgEl);

    // Close button
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gf-toast-close";
    closeBtn.setAttribute("aria-label", "Close notification");
    closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';

    toast.appendChild(iconWrapper);
    toast.appendChild(contentWrapper);
    toast.appendChild(closeBtn);

    container.appendChild(toast);

    // Slide-in animation
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        toast.classList.add("show");
      });
    });

    let dismissTimer = null;

    function dismissToast() {
      if (dismissTimer) {
        clearTimeout(dismissTimer);
        dismissTimer = null;
      }
      toast.classList.remove("show");
      toast.classList.add("hiding");
      setTimeout(() => {
        if (toast.parentNode) {
          toast.remove();
        }
      }, 320);
    }

    closeBtn.addEventListener("click", dismissToast);

    if (duration > 0) {
      dismissTimer = setTimeout(dismissToast, duration);

      // Pause timer on hover, resume on mouse leave
      toast.addEventListener("mouseenter", () => {
        if (dismissTimer) {
          clearTimeout(dismissTimer);
          dismissTimer = null;
        }
      });

      toast.addEventListener("mouseleave", () => {
        if (!dismissTimer) {
          dismissTimer = setTimeout(dismissToast, 1800);
        }
      });
    }

    return toast;
  }

  // Expose globally
  window.showToast = showToast;

  // Auto-display flash message from page load if provided via session redirect
  function checkFlashToast() {
    const flashEl = document.getElementById("flashToastData");
    if (flashEl) {
      const msg = flashEl.getAttribute("data-message");
      const type = flashEl.getAttribute("data-type") || "success";
      if (msg) {
        showToast(msg, type);
      }
      flashEl.remove();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkFlashToast);
  } else {
    checkFlashToast();
  }
})();
