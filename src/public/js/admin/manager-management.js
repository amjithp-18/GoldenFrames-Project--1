/**
 * Manager Management Admin JavaScript
 * Handles three-dot action popup with View Details and custom GoldenFrames Confirmation Modal
 */

// ---------------------------------------------------------------------------
// Modal & Global State
// ---------------------------------------------------------------------------
let selectedManagerId = null;
let currentAction = null;
let isSubmittingAction = false;
let popupMenu = null;
let activeBtn = null;

// ---------------------------------------------------------------------------
// Action Handlers
// ---------------------------------------------------------------------------

function showManagerDetails(managerId, row) {
  const name = row
    ? row.querySelector(".manager-name-text")?.textContent?.trim()
    : managerId;
  const email = row
    ? row.querySelector(".manager-email-text")?.textContent?.trim()
    : "—";
  const phone = row ? row.cells[3]?.textContent?.trim() : "—";
  const theater = row ? row.cells[4]?.textContent?.trim() : "—";
  const regDate = row ? row.cells[5]?.textContent?.trim() : "—";
  const statusEl = row ? row.querySelector(".status-badge") : null;
  const status = statusEl ? statusEl.textContent.trim() : "—";

  const initials = name
    ? name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .substring(0, 2)
        .toUpperCase()
    : "M";

  const body = document.getElementById("managerDetailsBody");
  if (body) {
    body.innerHTML = `
      <div class="d-flex align-items-center gap-3 mb-3">
        <div style="
          width: 48px; height: 48px; border-radius: 50%;
          background-color: #e2e8f0; color: #334155;
          font-weight: 700; font-size: 1rem;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
        ">${initials}</div>
        <div>
          <div style="font-weight: 700; font-size: 0.95rem;">${name}</div>
          <div style="color: #8b8f9a; font-size: 0.8rem;">${email}</div>
        </div>
      </div>
      <table class="table table-sm" style="font-size: 0.82rem;">
        <tbody>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600; width: 40%;">Status</th>
            <td>${status}</td></tr>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">Phone</th>
            <td>${phone}</td></tr>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">Assigned Theater</th>
            <td>${theater}</td></tr>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">Registered</th>
            <td>${regDate}</td></tr>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">Manager ID</th>
            <td style="word-break: break-all; font-size: 0.76rem; color: #8b8f9a;">${managerId}</td></tr>
        </tbody>
      </table>
    `;
  }

  const modal = document.getElementById("managerDetailsModal");
  if (modal && window.bootstrap) {
    new bootstrap.Modal(modal).show();
  }
}

// ---------------------------------------------------------------------------
// GoldenFrames Custom Confirmation Modal for Managers
// ---------------------------------------------------------------------------

/**
 * Opens custom confirmation modal for blocking or unblocking manager
 * @param {string} managerId - Manager ID
 * @param {'block' | 'unblock'} actionType - Action to perform
 */
function openManagerModal(managerId, actionType) {
  if (!managerId) return;

  selectedManagerId = managerId;
  currentAction = actionType || "block";
  isSubmittingAction = false;

  const modalOverlay = document.getElementById("gfConfirmModal");
  const modalTitle = document.getElementById("gfModalTitle");
  const modalMessage = document.getElementById("gfModalMessage");
  const modalIconBadge = document.getElementById("gfModalIconBadge");
  const confirmBtn = document.getElementById("gfModalConfirmBtn");
  const cancelBtn = document.getElementById("gfModalCancelBtn");

  const row = document.querySelector(`tr[data-id="${managerId}"]`);
  const managerName = row ? row.querySelector(".manager-name-text")?.textContent?.trim() : "";
  const displayName = managerName || "this manager";

  // Dynamic texts and icons
  if (currentAction === "block") {
    if (modalTitle) modalTitle.textContent = "Block Manager";
    if (modalMessage) modalMessage.textContent = `Are you sure you want to block ${displayName}?`;
    if (modalIconBadge) modalIconBadge.innerHTML = '<i class="fa-solid fa-ban" style="color: var(--gf-red, #e0574c);"></i>';
    if (confirmBtn) confirmBtn.innerHTML = '<span class="btn-text">Block Manager</span>';
  } else {
    if (modalTitle) modalTitle.textContent = "Unblock Manager";
    if (modalMessage) modalMessage.textContent = `Are you sure you want to unblock ${displayName}?`;
    if (modalIconBadge) modalIconBadge.innerHTML = '<i class="fa-solid fa-circle-check" style="color: var(--gf-green, #2fa860);"></i>';
    if (confirmBtn) confirmBtn.innerHTML = '<span class="btn-text">Unblock Manager</span>';
  }

  if (confirmBtn) confirmBtn.disabled = false;
  if (cancelBtn) cancelBtn.disabled = false;

  if (modalOverlay) {
    modalOverlay.classList.add("active");
    modalOverlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }
}

/**
 * Closes the custom confirmation modal
 */
function closeModal() {
  if (isSubmittingAction) return;

  const modalOverlay = document.getElementById("gfConfirmModal");
  if (modalOverlay) {
    modalOverlay.classList.remove("active");
    modalOverlay.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }
  selectedManagerId = null;
  currentAction = null;
}

/**
 * Handles confirmation CTA click
 * Sends PATCH to /admin/block-manager/:id or /admin/unblock-manager/:id
 */
function handleManagerConfirm() {
  if (!selectedManagerId || !currentAction || isSubmittingAction) return;

  const managerId = selectedManagerId;
  const action = currentAction;
  isSubmittingAction = true;

  const confirmBtn = document.getElementById("gfModalConfirmBtn");
  const cancelBtn = document.getElementById("gfModalCancelBtn");

  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> <span>${action === 'unblock' ? 'Unblocking...' : 'Blocking...'}</span>`;
  }
  if (cancelBtn) {
    cancelBtn.disabled = true;
  }

  const row = document.querySelector(`tr[data-id="${managerId}"]`);
  const managerName = row ? row.querySelector(".manager-name-text")?.textContent?.trim() : "";
  const personName = managerName || "Theater Manager";

  const endpoint = action === "block"
    ? `/admin/block-manager/${managerId}`
    : `/admin/unblock-manager/${managerId}`;

  fetch(endpoint, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
  })
    .then((res) => {
      if (!res.ok && res.status === 404) {
        // Fallback to POST /admin/managers/:id/toggle-block if route not found
        return fetch(`/admin/managers/${managerId}/toggle-block`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
          },
        }).then((fallbackRes) => {
          if (!fallbackRes.ok) {
            return fallbackRes.json().then(errData => Promise.reject(errData));
          }
          return fallbackRes.json();
        });
      }
      if (!res.ok) {
        return res.json().then(errData => Promise.reject(errData)).catch(err => {
          if (err && err.message) throw err;
          throw new Error(`HTTP error ${res.status}`);
        });
      }
      return res.json();
    })
    .then((data) => {
      isSubmittingAction = false;
      if (data && data.success) {
        // Close modal
        closeModal();

        // Dynamically update manager row
        const isBlocked = typeof data.isBlocked !== "undefined" ? data.isBlocked : (action === "block");
        updateManagerRowState(managerId, isBlocked);

        // Show success toast with backend-confirmed message
        const fallbackMsg = isBlocked
          ? `${personName} has been blocked successfully.`
          : `${personName} has been unblocked successfully.`;
        if (typeof window.showToast === "function") {
          window.showToast(data.message || fallbackMsg, "success");
        }
      } else {
        const fallbackError = `Failed to ${action} ${personName}. Please try again.`;
        const errorMsg = (data && data.message && data.message.startsWith("Failed"))
          ? data.message
          : fallbackError;
        if (typeof window.showToast === "function") {
          window.showToast(errorMsg, "error");
        }
        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML = `<span class="btn-text">${action === 'block' ? 'Block Manager' : 'Unblock Manager'}</span>`;
        }
        if (cancelBtn) {
          cancelBtn.disabled = false;
        }
      }
    })
    .catch((err) => {
      console.error("Manager action error:", err);
      isSubmittingAction = false;
      const errorMsg = (err && err.message && !err.message.startsWith("HTTP error"))
        ? err.message
        : `Failed to ${action} ${personName}. Please try again.`;
      if (typeof window.showToast === "function") {
        window.showToast(errorMsg, "error");
      }
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = `<span class="btn-text">${action === 'block' ? 'Block Manager' : 'Unblock Manager'}</span>`;
      }
      if (cancelBtn) {
        cancelBtn.disabled = false;
      }
    });
}

/**
 * Helper to update manager row in DOM after status change
 */
function updateManagerRowState(managerId, isBlocked) {
  const row = document.querySelector(`tr[data-id="${managerId}"]`);
  const urlParams = new URLSearchParams(window.location.search);
  const currentTab = urlParams.get("status") || "all";

  if (row) {
    const shouldRemove =
      (isBlocked && (currentTab === "active" || currentTab === "pending")) ||
      (!isBlocked && currentTab === "blocked");

    if (shouldRemove) {
      row.style.transition = "opacity 0.35s ease, transform 0.35s ease";
      row.style.opacity = "0";
      row.style.transform = "translateX(20px)";
      setTimeout(() => {
        row.remove();
        const tbody = document.querySelector("#managersTable tbody");
        if (tbody && tbody.querySelectorAll("tr").length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="8">
                <div class="empty-state">
                  <div class="empty-state-icon"><i class="fa-solid fa-user-slash"></i></div>
                  <h6>No managers found</h6>
                  <p>Try adjusting your search or filter criteria.</p>
                </div>
              </td>
            </tr>
          `;
        }
      }, 380);
    } else {
      row.setAttribute("data-blocked", isBlocked ? "true" : "false");
      const badge = row.querySelector(".status-badge");
      if (badge) {
        badge.textContent = isBlocked ? "Blocked" : "Active";
        badge.className = isBlocked ? "status-badge blocked" : "status-badge active";
      }
      const actionBtn = row.querySelector(".action-btn");
      if (actionBtn) {
        actionBtn.setAttribute("data-blocked", isBlocked ? "true" : "false");
      }
    }
  } else {
    window.location.reload();
  }
}

// ---------------------------------------------------------------------------
// Popup Engine
// ---------------------------------------------------------------------------

function closePopup() {
  if (popupMenu) {
    popupMenu.classList.remove("show");
  }
  if (activeBtn) {
    activeBtn.classList.remove("active");
    activeBtn = null;
  }
}

function openPopup(btn, managerId, isBlocked) {
  if (!popupMenu) {
    popupMenu = document.getElementById("managerActionMenuPopup");
    if (!popupMenu) {
      popupMenu = document.createElement("div");
      popupMenu.id = "managerActionMenuPopup";
      popupMenu.className = "user-action-popup";
      document.body.appendChild(popupMenu);
    }
  }

  if (activeBtn === btn && popupMenu.classList.contains("show")) {
    closePopup();
    return;
  }

  if (activeBtn) activeBtn.classList.remove("active");
  activeBtn = btn;
  activeBtn.classList.add("active");

  popupMenu.innerHTML = `
    <div class="action-popup-header">QUICK ACTIONS</div>

    <div class="action-menu-item" data-action="view" data-id="${managerId}">
      <div class="action-icon-wrapper">
        <i class="fa-regular fa-eye"></i>
      </div>
      <div class="action-menu-content">
        <span class="action-menu-title">View Details</span>
        <span class="action-menu-subtitle">View complete manager profile.</span>
      </div>
    </div>

    <div class="action-menu-divider"></div>

    ${
      isBlocked
        ? `
      <div class="action-menu-item" data-action="unblock" data-id="${managerId}">
        <div class="action-icon-wrapper success-icon">
          <i class="fa-solid fa-circle-check"></i>
        </div>
        <div class="action-menu-content">
          <span class="action-menu-title">Unblock Manager</span>
          <span class="action-menu-subtitle">Restore access to this account.</span>
        </div>
      </div>
    `
        : `
      <div class="action-menu-item" data-action="block" data-id="${managerId}">
        <div class="action-icon-wrapper warning-icon">
          <i class="fa-solid fa-ban"></i>
        </div>
        <div class="action-menu-content">
          <span class="action-menu-title">Block Manager</span>
          <span class="action-menu-subtitle">Restrict this manager from platform.</span>
        </div>
      </div>
    `
    }
  `;

  const rect = btn.getBoundingClientRect();
  const popupWidth = 200;

  popupMenu.style.visibility = "hidden";
  popupMenu.style.display = "block";
  const popupHeight = popupMenu.offsetHeight || 130;

  let top = rect.bottom + 6;
  let left = rect.right - popupWidth;

  if (top + popupHeight > window.innerHeight - 12) {
    top = rect.top - popupHeight - 6;
    popupMenu.style.transformOrigin = "bottom right";
  } else {
    popupMenu.style.transformOrigin = "top right";
  }

  if (left < 10) left = 10;
  if (left + popupWidth > window.innerWidth - 10)
    left = window.innerWidth - popupWidth - 10;

  popupMenu.style.top = top + "px";
  popupMenu.style.left = left + "px";
  popupMenu.style.visibility = "";
  popupMenu.style.display = "";

  requestAnimationFrame(() => popupMenu.classList.add("show"));
}

function toggleManagerActionMenu(e, btn) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  if (!btn) return;

  const managerId =
    btn.getAttribute("data-id") ||
    (btn.closest("tr") && btn.closest("tr").getAttribute("data-id")) ||
    "N/A";
  const blockedAttr =
    btn.getAttribute("data-blocked") ||
    (btn.closest("tr") && btn.closest("tr").getAttribute("data-blocked"));
  const isBlocked = blockedAttr === "true";

  openPopup(btn, managerId, isBlocked);
}

// Expose globally
window.openManagerModal = openManagerModal;
window.closeModal = closeModal;
window.handleManagerConfirm = handleManagerConfirm;
window.toggleManagerActionMenu = toggleManagerActionMenu;
window.closeManagerActionMenu = closePopup;

// ---------------------------------------------------------------------------
// Event Delegation & Init
// ---------------------------------------------------------------------------

function setupManagerManagement() {
  popupMenu = document.getElementById("managerActionMenuPopup");
  if (!popupMenu) {
    popupMenu = document.createElement("div");
    popupMenu.id = "managerActionMenuPopup";
    popupMenu.className = "user-action-popup";
    document.body.appendChild(popupMenu);
  }

  document.addEventListener("click", function (e) {
    // 1. Popup menu item click
    const menuItem = e.target.closest(".action-menu-item");
    if (menuItem) {
      const action = menuItem.getAttribute("data-action");
      const managerId = menuItem.getAttribute("data-id");
      const row = document.querySelector(`tr[data-id="${managerId}"]`);

      closePopup();

      if (action === "view") showManagerDetails(managerId, row);
      if (action === "block") openManagerModal(managerId, "block");
      if (action === "unblock") openManagerModal(managerId, "unblock");
      return;
    }

    // 2. Click outside confirmation modal content -> close modal
    const modalOverlay = document.getElementById("gfConfirmModal");
    if (modalOverlay && modalOverlay.classList.contains("active") && e.target === modalOverlay) {
      closeModal();
    }

    // 3. Click outside action popup button & menu -> close popup
    if (
      popupMenu &&
      !popupMenu.contains(e.target) &&
      !e.target.closest(".action-btn")
    ) {
      closePopup();
    }
  });

  // ESC key handler for modal & popup
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const modalOverlay = document.getElementById("gfConfirmModal");
      if (modalOverlay && modalOverlay.classList.contains("active")) {
        closeModal();
      }
      closePopup();
    }
  });

  window.addEventListener("resize", closePopup);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", setupManagerManagement);
} else {
  setupManagerManagement();
}
