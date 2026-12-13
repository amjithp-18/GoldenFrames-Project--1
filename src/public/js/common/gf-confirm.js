(function () {
  "use strict";

  function ensureConfirmModal() {
    const existing = document.getElementById("gfGlobalConfirmModal");
    if (existing) return existing;

    const wrapper = document.createElement("div");
    wrapper.innerHTML = `
      <div class="modal fade" id="gfGlobalConfirmModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered modal-sm">
          <div class="modal-content border-0 shadow-lg" style="border-radius: 16px; overflow: hidden;">
            <div class="modal-header border-0 py-3 px-4" style="background: #10141f; color: #ffffff;">
              <h5 class="modal-title fw-bold mb-0 d-flex align-items-center gap-2" style="font-size: 1rem; color: #ffffff;">
                <i id="gfConfirmIcon" class="fa-solid fa-circle-exclamation text-warning"></i>
                <span id="gfConfirmTitle" style="color: #ffffff;">Confirm Action</span>
              </h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body px-4 py-3" style="background: #ffffff; color: #1b1e27;">
              <p id="gfConfirmMessage" class="mb-0" style="font-size: 0.92rem; line-height: 1.5; color: #1b1e27;"></p>
            </div>
            <div class="modal-footer border-0 px-4 py-2 d-flex justify-content-end gap-2" style="background: #f8f9fa; color: #1b1e27;">
              <button type="button" class="btn btn-sm btn-outline-secondary px-3" style="color: #374151; border-color: #cbd5e1; background: #ffffff;" data-bs-dismiss="modal" id="gfConfirmCancelBtn">Cancel</button>
              <button type="button" class="btn btn-sm btn-danger px-3 fw-semibold" id="gfConfirmOkBtn">Confirm</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
    return document.getElementById("gfGlobalConfirmModal");
  }

  window.gfConfirm = function ({
    title = "Confirm Action",
    message = "Are you sure you want to proceed?",
    confirmText = "Confirm",
    confirmClass = "btn-danger",
    iconClass = "fa-solid fa-circle-exclamation text-warning",
  } = {}) {
    return new Promise((resolve) => {
      const modalEl = ensureConfirmModal();
      const titleEl = document.getElementById("gfConfirmTitle");
      const msgEl = document.getElementById("gfConfirmMessage");
      const okBtn = document.getElementById("gfConfirmOkBtn");
      const iconEl = document.getElementById("gfConfirmIcon");

      if (titleEl) titleEl.textContent = title;
      if (msgEl) msgEl.textContent = message;
      if (iconEl) iconEl.className = iconClass;
      if (okBtn) {
        okBtn.textContent = confirmText;
        okBtn.className = `btn btn-sm ${confirmClass} px-3 fw-semibold`;
      }

      if (!window.bootstrap || !window.bootstrap.Modal) {
        resolve(false);
        return;
      }

      let resolved = false;
      const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);

      const onConfirm = () => {
        if (resolved) return;
        resolved = true;
        cleanup();
        modal.hide();
        resolve(true);
      };

      const onHidden = () => {
        if (resolved) return;
        resolved = true;
        cleanup();
        resolve(false);
      };

      function cleanup() {
        okBtn.removeEventListener("click", onConfirm);
        modalEl.removeEventListener("hidden.bs.modal", onHidden);
      }

      okBtn.addEventListener("click", onConfirm);
      modalEl.addEventListener("hidden.bs.modal", onHidden);
      modal.show();
    });
  };
})();
