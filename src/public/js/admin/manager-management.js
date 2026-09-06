/**
 * Manager Management Admin JavaScript
 * Handles three-dot action popup with View Details and Block / Unblock per manager.
 * Matches exact UX & behavior of User Management.
 */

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

function toggleBlockManager(managerId, currentlyBlocked) {
  const action = currentlyBlocked ? "unblock" : "block";

  if (!confirm(`Are you sure you want to ${action} this manager?`)) return;

  fetch(`/admin/managers/${managerId}/toggle-block`, {
    method: "POST",
  })
    .then((res) => res.json())
    .then((data) => {
      if (data.success) {
        const row = document.querySelector(`tr[data-id="${managerId}"]`);

        // Determine the current active tab from the URL
        const urlParams = new URLSearchParams(window.location.search);
        const currentTab = urlParams.get("status") || "all";

        if (row) {
          const shouldRemove =
            (data.isBlocked && (currentTab === "all" || currentTab === "active" || currentTab === "pending")) ||
            (!data.isBlocked && currentTab === "blocked");

          if (shouldRemove) {
            // Smooth fade-out then remove
            row.style.transition = "opacity 0.35s ease, transform 0.35s ease";
            row.style.opacity = "0";
            row.style.transform = "translateX(20px)";
            setTimeout(() => {
              row.remove();
              // If table is empty, show empty state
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
            row.setAttribute("data-blocked", data.isBlocked);
            const badge = row.querySelector(".status-badge");
            if (badge) {
              badge.textContent = data.isBlocked ? "Blocked" : "Active";
              badge.className = data.isBlocked
                ? "status-badge blocked"
                : "status-badge active";
            }
          }
        }
      } else {
        alert(data.message);
      }
    })
    .catch((err) => {
      console.error(err);
      alert("Network error. Please try again.");
    });
}

// ---------------------------------------------------------------------------
// Popup Engine
// ---------------------------------------------------------------------------

let popupMenu = null;
let activeBtn = null;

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
    const menuItem = e.target.closest(".action-menu-item");
    if (menuItem) {
      const action = menuItem.getAttribute("data-action");
      const managerId = menuItem.getAttribute("data-id");
      const row = document.querySelector(`tr[data-id="${managerId}"]`);

      closePopup();

      if (action === "view") showManagerDetails(managerId, row);
      if (action === "block") toggleBlockManager(managerId, false);
      if (action === "unblock") toggleBlockManager(managerId, true);
      return;
    }

    if (
      popupMenu &&
      !popupMenu.contains(e.target) &&
      !e.target.closest(".action-btn")
    ) {
      closePopup();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePopup();
  });

  window.addEventListener("resize", closePopup);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", setupManagerManagement);
} else {
  setupManagerManagement();
}
