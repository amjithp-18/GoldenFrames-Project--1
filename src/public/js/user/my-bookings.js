/**
 * GoldenFrames — My Bookings Client Script
 * my-bookings.js
 *
 * Handles:
 * - Live tab switching & URL synchronization
 * - Debounced search input
 * - Dropdown filter & sorting triggers
 * - Copying booking reference codes
 * - Booking cancellation modal, seat release, and wallet refund workflow
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const searchInput = document.getElementById('mbSearchInput');
  const searchClearBtn = document.getElementById('mbSearchClear');
  const sortFilter = document.getElementById('mbSortFilter');
  const cancelModalEl = document.getElementById('cancellationModal');
  const cancelForm = document.getElementById('cancellationForm');
  const btnConfirmCancel = document.getElementById('btnConfirmCancel');

  let cancelModal = null;
  if (cancelModalEl && window.bootstrap && window.bootstrap.Modal) {
    cancelModal = new bootstrap.Modal(cancelModalEl);
  }

  // ─── 1. COPY BOOKING REFERENCE ───
  document.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('.btn-copy-ref');
    if (!copyBtn) return;

    const ref = copyBtn.dataset.ref;
    if (!ref) return;

    try {
      await navigator.clipboard.writeText(ref);
      const originalHtml = copyBtn.innerHTML;
      copyBtn.innerHTML = '<i class="bi bi-check2 text-success"></i>';
      setTimeout(() => {
        copyBtn.innerHTML = originalHtml;
      }, 2000);
    } catch (err) {
      console.error('Failed to copy reference:', err);
    }
  });

  // ─── 2. SEARCH & FILTERS AUTO-SUBMIT ───
  let searchTimeout = null;

  function updateQueryAndNavigate(paramUpdates = {}) {
    const currentUrl = new URL(window.location.href);

    // Apply updates
    Object.entries(paramUpdates).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        currentUrl.searchParams.set(key, val);
      } else {
        currentUrl.searchParams.delete(key);
      }
    });

    // Reset to page 1 on filter/search/tab changes unless page was explicitly set
    if (!('page' in paramUpdates)) {
      currentUrl.searchParams.delete('page');
    }

    window.location.href = currentUrl.toString();
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      if (searchClearBtn) {
        searchClearBtn.classList.toggle('d-none', !searchInput.value.trim());
      }
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        updateQueryAndNavigate({ search: searchInput.value.trim() });
      }, 500);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(searchTimeout);
        updateQueryAndNavigate({ search: searchInput.value.trim() });
      }
    });
  }

  if (searchClearBtn && searchInput) {
    searchClearBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchClearBtn.classList.add('d-none');
      updateQueryAndNavigate({ search: '' });
    });
  }

  if (sortFilter) {
    sortFilter.addEventListener('change', () => {
      updateQueryAndNavigate({ sort: sortFilter.value });
    });
  }

  // ─── 3. BOOKING CANCELLATION WORKFLOW ───
  let activeCancelBookingId = null;

  document.addEventListener('click', (e) => {
    const cancelBtn = e.target.closest('.btn-cancel-booking');
    if (!cancelBtn) return;

    activeCancelBookingId = cancelBtn.dataset.bookingId;
    const ref = cancelBtn.dataset.ref || '';
    const totalAmount = parseFloat(cancelBtn.dataset.amount || 0);
    const convenienceFee = parseFloat(cancelBtn.dataset.convenience || 0);
    const refundAmount = Math.max(0, totalAmount - convenienceFee);

    // Populate modal fields
    const modalRef = document.getElementById('cancelModalRef');
    const modalTotal = document.getElementById('cancelModalTotal');
    const modalFee = document.getElementById('cancelModalFee');
    const modalRefund = document.getElementById('cancelModalRefund');
    const modalError = document.getElementById('cancelModalError');

    if (modalRef) modalRef.textContent = ref;
    if (modalTotal) modalTotal.textContent = `₹${totalAmount.toFixed(2)}`;
    if (modalFee) modalFee.textContent = `₹${convenienceFee.toFixed(2)}`;
    if (modalRefund) modalRefund.textContent = `₹${refundAmount.toFixed(2)}`;
    if (modalError) modalError.classList.add('d-none');

    if (cancelModal) {
      cancelModal.show();
    }
  });

  if (btnConfirmCancel) {
    btnConfirmCancel.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!activeCancelBookingId) return;

      const reasonSelect = document.getElementById('cancelReasonSelect');
      const otherReasonInput = document.getElementById('cancelOtherReasonInput');
      const modalError = document.getElementById('cancelModalError');

      let reason = reasonSelect ? reasonSelect.value : '';
      if (reason === 'Other' && otherReasonInput && otherReasonInput.value.trim()) {
        reason = otherReasonInput.value.trim();
      }

      btnConfirmCancel.disabled = true;
      btnConfirmCancel.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
        <span>Processing Refund...</span>
      `;

      try {
        const response = await fetch(`/api/my-bookings/${activeCancelBookingId}/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ reason }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to cancel booking');
        }

        if (cancelModal) {
          cancelModal.hide();
        }

        // Show global toast or alert
        showToast(
          data.message || 'Booking cancelled successfully. Refund credited to your wallet.',
          'success'
        );

        // Reload page after brief delay to refresh state and wallet balance
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } catch (err) {
        if (modalError) {
          modalError.textContent = err.message || 'Could not cancel booking.';
          modalError.classList.remove('d-none');
        } else {
          showToast(err.message || 'Cancellation failed', 'error');
        }
      } finally {
        btnConfirmCancel.disabled = false;
        btnConfirmCancel.innerHTML = `
          <i class="bi bi-check-circle-fill me-1"></i> Confirm Cancellation
        `;
      }
    });
  }

  // ─── 4. TOAST HELPER ───
  function showToast(message, type = 'success') {
    const toastEl = document.getElementById('mbToast');
    const toastMsg = document.getElementById('mbToastMsg');
    if (!toastEl || !toastMsg || !window.bootstrap) {
      const existing = document.getElementById('gfInlineMbToast');
      if (existing) existing.remove();
      const el = document.createElement('div');
      el.id = 'gfInlineMbToast';
      el.setAttribute('role', 'alert');
      el.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:1060;background:#131926;color:#f8fafc;border:1px solid rgba(245,200,76,0.45);border-radius:12px;padding:12px 18px;box-shadow:0 12px 32px rgba(0,0,0,0.5);font-size:0.9rem;';
      el.textContent = message;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 4000);
      return;
    }

    const icon =
      type === 'error'
        ? '<i class="bi bi-x-circle-fill me-2 text-danger"></i>'
        : '<i class="bi bi-check-circle-fill me-2 text-success"></i>';

    toastMsg.innerHTML = icon + message;
    const bsToast = bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 4000 });
    bsToast.show();
  }
});

