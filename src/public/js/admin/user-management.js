/**
 * User Management Admin JavaScript
 * Handles three-dot action popup with View Details and Block / Unblock per user.
 * Bulk selection and delete actions have been removed.
 */

// ---------------------------------------------------------------------------
// Action Handlers
// ---------------------------------------------------------------------------

function showUserDetails(userId, row) {
  const name = row
    ? row.querySelector(".user-name-text")?.textContent?.trim()
    : userId;
  const email = row
    ? row.querySelector(".user-email-text")?.textContent?.trim()
    : "—";
  const statusEl = row ? row.querySelector(".status-badge") : null;
  const status = statusEl ? statusEl.textContent.trim() : "—";
  const regDate = row ? row.cells[3]?.textContent?.trim() : "—";

  const initials = name
    ? name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .substring(0, 2)
        .toUpperCase()
    : "?";

  const body = document.getElementById("userDetailsBody");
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
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">Registered</th>
            <td>${regDate}</td></tr>
          <tr><th scope="row" style="color: #8b8f9a; font-weight: 600;">User ID</th>
            <td style="word-break: break-all; font-size: 0.76rem; color: #8b8f9a;">${userId}</td></tr>
        </tbody>
      </table>
    `;
  }

  const modal = document.getElementById("userDetailsModal");
  if (modal && window.bootstrap) {
    new bootstrap.Modal(modal).show();
  }
}

// function toggleBlockUser(userId, currentlyBlocked) {
//   const action = currentlyBlocked ? 'unblock' : 'block';
//   const label  = currentlyBlocked ? 'Unblock' : 'Block';

//   if (!confirm(`Are you sure you want to ${action} this user?`)) return;

//   fetch(`/admin/users/${userId}/toggle-block`, { method: 'POST' })
//     .then(res => res.json())
//     .then(data => {
//       if (data.success) {
//         location.reload();
//       } else {
//         alert(data.message || `Failed to ${action} user.`);
//       }
//     })
//     .catch(() => {
//       alert(`Network error. Please try again.`);
//     });
// }

function toggleBlockUser(userId, currentlyBlocked) {
  const action = currentlyBlocked ? "unblock" : "block";

  if (!confirm(`Are you sure you want to ${action} this user?`)) return;

  fetch(`/admin/users/${userId}/toggle-block`, {
    method: "POST",
  })
    .then((res) => res.json())
    .then((data) => {
      if (data.success) {
        const row = document.querySelector(`tr[data-id="${userId}"]`);

        // Determine the current active tab from the URL
        const urlParams = new URLSearchParams(window.location.search);
        const currentTab = urlParams.get("status") || "all";

        if (row) {
          // If we blocked a user and we're on 'all' or 'active' tab — remove the row
          // If we unblocked a user and we're on 'blocked' tab — remove the row
          const shouldRemove =
            (data.isBlocked && (currentTab === "all" || currentTab === "active")) ||
            (!data.isBlocked && currentTab === "blocked");

          if (shouldRemove) {
            // Smooth fade-out then remove
            row.style.transition = "opacity 0.35s ease, transform 0.35s ease";
            row.style.opacity = "0";
            row.style.transform = "translateX(20px)";
            setTimeout(() => {
              row.remove();
              // If the table body is now empty, show the empty state
              const tbody = document.querySelector("#usersTable tbody");
              if (tbody && tbody.querySelectorAll("tr").length === 0) {
                tbody.innerHTML = `
                  <tr>
                    <td colspan="6">
                      <div class="empty-state">
                        <div class="empty-state-icon"><i class="fa-solid fa-users-slash"></i></div>
                        <h6>No users found</h6>
                        <p>Try adjusting your search or filter criteria.</p>
                      </div>
                    </td>
                  </tr>
                `;
              }
            }, 380);
          } else {
            // Just update the badge in place (e.g. unblocked — stays visible in 'all' tab)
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

function openPopup(btn, userId, isBlocked) {
  if (!popupMenu) {
    popupMenu = document.getElementById("userActionMenuPopup");
    if (!popupMenu) {
      popupMenu = document.createElement("div");
      popupMenu.id = "userActionMenuPopup";
      popupMenu.className = "user-action-popup";
      document.body.appendChild(popupMenu);
    }
  }

  // Toggle off if clicking the same button
  if (activeBtn === btn && popupMenu.classList.contains("show")) {
    closePopup();
    return;
  }

  if (activeBtn) activeBtn.classList.remove("active");
  activeBtn = btn;
  activeBtn.classList.add("active");

  // Render only View Details + Block/Unblock (no Delete)
  popupMenu.innerHTML = `
    <div class="action-popup-header">QUICK ACTIONS</div>

    <div class="action-menu-item" data-action="view" data-id="${userId}">
      <div class="action-icon-wrapper">
        <i class="fa-regular fa-eye"></i>
      </div>
      <div class="action-menu-content">
        <span class="action-menu-title">View Details</span>
        <span class="action-menu-subtitle">View complete user profile.</span>
      </div>
    </div>

    <div class="action-menu-divider"></div>

    ${
      isBlocked
        ? `
      <div class="action-menu-item" data-action="unblock" data-id="${userId}">
        <div class="action-icon-wrapper success-icon">
          <i class="fa-solid fa-circle-check"></i>
        </div>
        <div class="action-menu-content">
          <span class="action-menu-title">Unblock User</span>
          <span class="action-menu-subtitle">Restore access to this account.</span>
        </div>
      </div>
    `
        : `
      <div class="action-menu-item" data-action="block" data-id="${userId}">
        <div class="action-icon-wrapper warning-icon">
          <i class="fa-solid fa-ban"></i>
        </div>
        <div class="action-menu-content">
          <span class="action-menu-title">Block User</span>
          <span class="action-menu-subtitle">Restrict this user from the platform.</span>
        </div>
      </div>
    `
    }
  `;

  // Position popup near the button within viewport bounds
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

function toggleUserActionMenu(e, btn) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  if (!btn) return;

  const userId =
    btn.getAttribute("data-id") ||
    (btn.closest("tr") && btn.closest("tr").getAttribute("data-id")) ||
    "N/A";
  const blockedAttr =
    btn.getAttribute("data-blocked") ||
    (btn.closest("tr") && btn.closest("tr").getAttribute("data-blocked"));
  const isBlocked = blockedAttr === "true";

  openPopup(btn, userId, isBlocked);
}

// Expose globally for inline onclick attributes
window.toggleUserActionMenu = toggleUserActionMenu;
window.closeUserActionMenu = closePopup;

// ---------------------------------------------------------------------------
// Event Delegation & Init
// ---------------------------------------------------------------------------

function setupUserManagement() {
  popupMenu = document.getElementById("userActionMenuPopup");
  if (!popupMenu) {
    popupMenu = document.createElement("div");
    popupMenu.id = "userActionMenuPopup";
    popupMenu.className = "user-action-popup";
    document.body.appendChild(popupMenu);
  }

  document.addEventListener("click", function (e) {
    // Popup menu item click
    const menuItem = e.target.closest(".action-menu-item");
    if (menuItem) {
      const action = menuItem.getAttribute("data-action");
      const userId = menuItem.getAttribute("data-id");
      const row = document.querySelector(`tr[data-id="${userId}"]`);
      const blocked = row ? row.getAttribute("data-blocked") === "true" : false;

      closePopup();

      if (action === "view") showUserDetails(userId, row);
      if (action === "block") toggleBlockUser(userId, false);
      if (action === "unblock") toggleBlockUser(userId, true);
      return;
    }

    // Click outside action button and popup — close popup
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
  document.addEventListener("DOMContentLoaded", setupUserManagement);
} else {
  setupUserManagement();
}
