/**
 * GoldenFrames — User Seat Selection Client Logic
 * Handles interactive seat selection, real-time pricing calculation,
 * zoom controls, atomic seat holds, hold countdown timer, and booking creation.
 */

document.addEventListener('DOMContentLoaded', () => {
  const appContainer = document.getElementById('seatSelectionApp');
  if (!appContainer) return;

  const showId = appContainer.dataset.showId;
  const movieTitle = appContainer.dataset.movieTitle || 'Movie';
  const theaterName = appContainer.dataset.theaterName || 'Theater';
  const screenName = appContainer.dataset.screenName || 'Screen';
  const showDate = appContainer.dataset.showDate || '';
  const showTime = appContainer.dataset.showTime || '';
  const fallbackTicketPrice = parseFloat(appContainer.dataset.ticketPrice) || 150;

  // State
  const selectedSeats = new Map(); // seatId => { seatId, seatNumber, rowLabel, category, categoryName, price }
  let currentZoom = 1.0;
  let activeHoldToken = null;
  let holdTimerInterval = null;

  // DOM Elements
  const gridViewport = document.getElementById('gridViewport');
  const gridMatrix = document.getElementById('gridMatrix');
  const btnZoomIn = document.getElementById('btnZoomIn');
  const btnZoomOut = document.getElementById('btnZoomOut');
  const btnZoomReset = document.getElementById('btnZoomReset');
  const zoomLevelText = document.getElementById('zoomLevelText');

  const selectedCountBadge = document.getElementById('selectedCountBadge');
  const selectedSeatsList = document.getElementById('selectedSeatsList');
  const noSeatsHint = document.getElementById('noSeatsHint');
  const btnClearAll = document.getElementById('btnClearAll');
  const summaryBasePrice = document.getElementById('summaryBasePrice');
  const summaryTotalAmount = document.getElementById('summaryTotalAmount');
  const btnProceedBooking = document.getElementById('btnProceedBooking');

  // Modal Elements
  const modalEl = document.getElementById('bookingIntegrationModal');
  const bookingModal = modalEl ? new bootstrap.Modal(modalEl) : null;
  const modalConfirmedSeats = document.getElementById('modalConfirmedSeats');
  const modalConfirmedCount = document.getElementById('modalConfirmedCount');
  const modalConfirmedTotal = document.getElementById('modalConfirmedTotal');
  const modalHoldTimer = document.getElementById('modalHoldTimer');
  const modalHoldNotice = document.getElementById('modalHoldNotice');
  const modalProceedBtn = document.getElementById('modalProceedBtn');
  const modalModifyBtn = document.getElementById('modalModifyBtn');
  const seatLimitModalEl = document.getElementById('seatLimitModal');
  const seatLimitModal = seatLimitModalEl ? new bootstrap.Modal(seatLimitModalEl) : null;
  const seatLimitModalTitleText = document.getElementById('seatLimitModalTitleText');
  const seatLimitModalMessage = document.getElementById('seatLimitModalMessage');

  function showSeatAlert(message, title = 'Notice') {
    if (seatLimitModalTitleText) seatLimitModalTitleText.textContent = title;
    if (seatLimitModalMessage) seatLimitModalMessage.textContent = message;
    if (seatLimitModal) seatLimitModal.show();
  }

  // ─── Attach Seat Click Listeners ───
  function attachSeatListeners() {
    const seatButtons = gridMatrix.querySelectorAll('.ss-seat[data-type="seat"]');

    seatButtons.forEach((btn) => {
      // Remove any prior listeners before adding
      btn.onclick = (e) => {
        e.preventDefault();
        toggleSeat(btn);
      };

      btn.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleSeat(btn);
        }
      };
    });
  }

  attachSeatListeners();

  function toggleSeat(btn) {
    const seatId = btn.dataset.seatId;
    if (!seatId) return;

    if (selectedSeats.has(seatId)) {
      // Deselect
      selectedSeats.delete(seatId);
      btn.classList.remove('ss-selected');
      btn.setAttribute('aria-selected', 'false');
    } else {
      // Limit to 10 seats
      if (selectedSeats.size >= 10) {
        showSeatAlert('You can select a maximum of 10 seats per booking.', 'Seat Selection Limit');
        return;
      }

      // Select
      const seatNumber = btn.dataset.seatNumber || '';
      const rowLabel = btn.dataset.rowLabel || '';
      const category = btn.dataset.category || 'standard';
      const categoryName = btn.dataset.categoryName || 'Standard';
      const price = parseFloat(btn.dataset.price) || fallbackTicketPrice;

      selectedSeats.set(seatId, {
        seatId,
        seatNumber,
        rowLabel,
        category,
        categoryName,
        price,
        displayLabel: `${rowLabel}${seatNumber}`,
      });

      btn.classList.add('ss-selected');
      btn.setAttribute('aria-selected', 'true');
    }

    updateSummaryUI();
  }

  function updateSummaryUI() {
    const count = selectedSeats.size;

    // Update count badge
    if (selectedCountBadge) {
      selectedCountBadge.textContent = `${count} ${count === 1 ? 'Seat' : 'Seats'}`;
    }

    // Toggle Clear All button
    if (btnClearAll) {
      if (count > 0) {
        btnClearAll.classList.remove('d-none');
      } else {
        btnClearAll.classList.add('d-none');
      }
    }

    // Toggle Proceed button
    if (btnProceedBooking) {
      btnProceedBooking.disabled = count === 0;
    }

    // Render Pill Cloud
    if (selectedSeatsList) {
      selectedSeatsList.innerHTML = '';

      if (count === 0) {
        if (noSeatsHint) {
          selectedSeatsList.appendChild(noSeatsHint);
          noSeatsHint.style.display = 'block';
        }
      } else {
        // Sort seats by row and number
        const sortedSeats = Array.from(selectedSeats.values()).sort((a, b) => {
          if (a.rowLabel !== b.rowLabel) return a.rowLabel.localeCompare(b.rowLabel);
          return (parseInt(a.seatNumber, 10) || 0) - (parseInt(b.seatNumber, 10) || 0);
        });

        sortedSeats.forEach((seat) => {
          const pill = document.createElement('span');
          pill.className = 'ss-seat-pill';
          pill.title = `${seat.categoryName} - ₹${seat.price}`;
          pill.innerHTML = `
            <span>${escapeHtml(seat.displayLabel || seat.seatId)}</span>
            <button type="button" class="ss-seat-pill-remove" aria-label="Remove seat ${escapeHtml(seat.displayLabel || seat.seatId)}">
              &times;
            </button>
          `;

          // Remove button handler
          const removeBtn = pill.querySelector('.ss-seat-pill-remove');
          removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const btnEl = gridMatrix.querySelector(`.ss-seat[data-seat-id="${seat.seatId}"]`);
            if (btnEl) {
              toggleSeat(btnEl);
            } else {
              selectedSeats.delete(seat.seatId);
              updateSummaryUI();
            }
          });

          selectedSeatsList.appendChild(pill);
        });
      }
    }

    // Calculate Provisional Subtotal
    let subtotal = 0;
    selectedSeats.forEach((seat) => {
      subtotal += seat.price;
    });

    if (summaryBasePrice) summaryBasePrice.textContent = `₹${subtotal}`;
    if (summaryTotalAmount) summaryTotalAmount.textContent = `₹${subtotal}`;
  }

  // ─── Clear All Selection ───
  if (btnClearAll) {
    btnClearAll.addEventListener('click', () => {
      clearAllSelections();
    });
  }

  function clearAllSelections() {
    selectedSeats.clear();
    gridMatrix.querySelectorAll('.ss-seat.ss-selected').forEach((btn) => {
      btn.classList.remove('ss-selected');
      btn.setAttribute('aria-selected', 'false');
    });
    updateSummaryUI();
  }

  // ─── Fetch and refresh live seat availability from server ───
  async function refreshSeatAvailability() {
    try {
      const response = await fetch(`/api/shows/${showId}/seats`);
      const data = await response.json();

      if (!response.ok || !data.success || !data.layout) return;

      const layout = data.layout;

      // Update seat elements in gridMatrix
      (layout.rows || []).forEach((row) => {
        (row.seats || []).forEach((seat) => {
          if (!seat.seatId) return;

          const existingEl = gridMatrix.querySelector(`[data-seat-id="${seat.seatId}"]`);
          if (!existingEl) return;

          // If seat became booked
          if (seat.status === 'booked') {
            if (selectedSeats.has(seat.seatId)) {
              selectedSeats.delete(seat.seatId);
            }
            existingEl.className = 'ss-seat ss-seat-booked';
            existingEl.removeAttribute('onclick');
            existingEl.setAttribute('data-type', 'booked');
            existingEl.setAttribute('disabled', 'true');
          } else if (seat.status === 'held' && !seat.isHeldByCurrentUser) {
            if (selectedSeats.has(seat.seatId)) {
              selectedSeats.delete(seat.seatId);
            }
            existingEl.className = 'ss-seat ss-seat-held';
            existingEl.removeAttribute('onclick');
            existingEl.setAttribute('data-type', 'held');
            existingEl.setAttribute('disabled', 'true');
          } else if (seat.type === 'seat') {
            // Available
            if (existingEl.tagName.toLowerCase() === 'button') {
              existingEl.className = `ss-seat ${selectedSeats.has(seat.seatId) ? 'ss-selected' : ''}`;
              existingEl.removeAttribute('disabled');
              existingEl.setAttribute('data-type', 'seat');
            }
          }
        });
      });

      attachSeatListeners();
      updateSummaryUI();
    } catch (err) {
      console.warn('Could not refresh seat availability:', err.message);
    }
  }

  // ─── Hold Countdown Timer ───
  function startHoldCountdown(expiresAtDate) {
    if (holdTimerInterval) clearInterval(holdTimerInterval);

    function tick() {
      const remainingMs = new Date(expiresAtDate).getTime() - Date.now();

      if (remainingMs <= 0) {
        clearInterval(holdTimerInterval);
        if (modalHoldTimer) modalHoldTimer.textContent = 'Expired';
        if (modalHoldNotice) {
          modalHoldNotice.className = 'alert alert-danger py-2 px-3 small mb-0';
          modalHoldNotice.innerHTML = '<i class="bi bi-exclamation-circle me-1"></i> Your seat reservation has expired. Please select seats again.';
        }
        if (modalProceedBtn) modalProceedBtn.disabled = true;
        refreshSeatAvailability();
        return;
      }

      const totalSecs = Math.floor(remainingMs / 1000);
      const mins = Math.floor(totalSecs / 60);
      const secs = totalSecs % 60;
      if (modalHoldTimer) {
        modalHoldTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
      }
    }

    tick();
    holdTimerInterval = setInterval(tick, 1000);
  }

  // ─── Continue to Booking / Hold Action ───
  if (btnProceedBooking) {
    btnProceedBooking.addEventListener('click', async () => {
      if (selectedSeats.size === 0) {
        showSeatAlert('Please select at least one seat to proceed.', 'No Seats Selected');
        return;
      }

      const seatIds = Array.from(selectedSeats.keys());
      btnProceedBooking.disabled = true;
      btnProceedBooking.innerHTML = `
        <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
        <span>Holding Seats...</span>
      `;

      try {
        const response = await fetch(`/api/shows/${showId}/hold-seats`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ seatIds }),
        });

        const data = await response.json();

        // Check authentication requirement
        if (response.status === 401 || data.redirectUrl) {
          window.location.href = data.redirectUrl || `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
          return;
        }

        if (!response.ok || !data.success) {
          // If 409 conflict, one or more seats were claimed concurrently
          await refreshSeatAvailability();
          throw new Error(data.message || 'One or more selected seats are no longer available.');
        }

        // Store active hold token and start countdown
        activeHoldToken = data.holdToken;
        startHoldCountdown(data.holdExpiresAt);

        // Open Booking Integration Modal
        if (bookingModal) {
          const seatLabels = data.seats.map((s) => `${s.rowLabel}${s.seatNumber}`).join(', ');
          if (modalConfirmedSeats) modalConfirmedSeats.textContent = seatLabels;
          if (modalConfirmedCount) modalConfirmedCount.textContent = `${data.seatCount} Seat${data.seatCount === 1 ? '' : 's'}`;
          if (modalConfirmedTotal) modalConfirmedTotal.textContent = `₹${data.subtotal}`;

          if (modalHoldNotice) {
            modalHoldNotice.className = 'alert alert-success py-2 px-3 small mb-0';
            modalHoldNotice.innerHTML = `
              <i class="bi bi-shield-check me-1"></i>
              <strong>Hold Active:</strong> Seats locked for 10 minutes. Click below to initialize booking.
            `;
          }

          if (modalProceedBtn) {
            modalProceedBtn.disabled = false;
            modalProceedBtn.innerHTML = `
              <span>Initialize Booking</span>
              <i class="bi bi-arrow-right ms-1"></i>
            `;
          }

          bookingModal.show();
        }
      } catch (err) {
        console.error('Seat hold error:', err);
        showSeatAlert(err.message || 'Unable to hold seats. Please check the updated seat map.', 'Seat Hold Failed');
      } finally {
        btnProceedBooking.disabled = false;
        btnProceedBooking.innerHTML = `
          <span>Continue to Booking</span>
          <i class="bi bi-arrow-right"></i>
        `;
      }
    });
  }

  // ─── Modal Proceed to Booking Action ───
  if (modalProceedBtn) {
    modalProceedBtn.addEventListener('click', async () => {
      if (!activeHoldToken) {
        showSeatAlert('No active seat reservation found. Please select your seats again.', 'Reservation Expired');
        return;
      }

      modalProceedBtn.disabled = true;
      modalProceedBtn.innerHTML = `
        <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
        <span>Creating Booking...</span>
      `;

      try {
        const response = await fetch('/api/bookings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            showId: showId,
            holdToken: activeHoldToken,
            paymentMethod: 'wallet',
          }),
        });

        const data = await response.json();

        if (response.status === 401 || data.redirectUrl) {
          window.location.href = data.redirectUrl || '/login';
          return;
        }

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to initialize booking.');
        }

        // Redirect directly to the customer checkout page
        window.location.href = `/checkout/${data.booking._id}`;
        return;
      } catch (err) {
        console.error('Booking creation error:', err);
        showSeatAlert(err.message || 'Failed to initialize booking.', 'Booking Error');
        modalProceedBtn.disabled = false;
        modalProceedBtn.innerHTML = `
          <span>Retry Booking</span>
          <i class="bi bi-arrow-right ms-1"></i>
        `;
      }
    });
  }

  // ─── Zoom Controls ───
  if (btnZoomIn) {
    btnZoomIn.addEventListener('click', () => {
      if (currentZoom < 1.6) {
        currentZoom = Math.min(currentZoom + 0.15, 1.6);
        applyZoom();
      }
    });
  }

  if (btnZoomOut) {
    btnZoomOut.addEventListener('click', () => {
      if (currentZoom > 0.6) {
        currentZoom = Math.max(currentZoom - 0.15, 0.6);
        applyZoom();
      }
    });
  }

  if (btnZoomReset) {
    btnZoomReset.addEventListener('click', () => {
      currentZoom = 1.0;
      applyZoom();
      if (gridViewport) {
        gridViewport.scrollTo({
          left: (gridMatrix.scrollWidth - gridViewport.clientWidth) / 2,
          behavior: 'smooth',
        });
      }
    });
  }

  function applyZoom() {
    if (gridMatrix) {
      gridMatrix.style.transform = `scale(${currentZoom})`;
    }
    if (zoomLevelText) {
      zoomLevelText.textContent = `${Math.round(currentZoom * 100)}%`;
    }
  }

  // ─── Helper: HTML Escape ───
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Auto center viewport horizontally on initial load
  if (gridViewport && gridMatrix) {
    setTimeout(() => {
      gridViewport.scrollLeft = (gridMatrix.scrollWidth - gridViewport.clientWidth) / 2;
    }, 100);
  }
});
