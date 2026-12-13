/**
 * GoldenFrames - Manager Shows Management JavaScript
 */

document.addEventListener('DOMContentLoaded', () => {
  // ── Elements: Add Show Modal ──────────────────────────────────────────────
  const addShowModal = document.getElementById('addShowModal');
  const addShowForm = document.getElementById('addShowForm');
  const addTheaterSelect = document.getElementById('addTheaterSelect');
  const addScreenSelect = document.getElementById('addScreenSelect');
  const addMovieId = document.getElementById('addMovieId');
  const addStartTime = document.getElementById('addStartTime');
  const addEndTime = document.getElementById('addEndTime');
  const addShowDate = document.getElementById('addShowDate');
  const addConflictAlert = document.getElementById('addConflictAlert');
  const addConflictMessage = document.getElementById('addConflictMessage');
  const addSubmitBtn = document.getElementById('addSubmitBtn');

  // ── Elements: Edit Show Modal ─────────────────────────────────────────────
  const editShowModal = document.getElementById('editShowModal');
  const editShowForm = document.getElementById('editShowForm');
  const editShowId = document.getElementById('editShowId');
  const editTheaterSelect = document.getElementById('editTheaterSelect');
  const editScreenSelect = document.getElementById('editScreenSelect');
  const editMovieSelect = document.getElementById('editMovieSelect');
  const editStartTime = document.getElementById('editStartTime');
  const editEndTime = document.getElementById('editEndTime');
  const editShowDate = document.getElementById('editShowDate');
  const editTicketPrice = document.getElementById('editTicketPrice');
  const editStatusSelect = document.getElementById('editStatusSelect');
  const editConflictAlert = document.getElementById('editConflictAlert');
  const editConflictMessage = document.getElementById('editConflictMessage');
  const editSubmitBtn = document.getElementById('editSubmitBtn');

  // ── Elements: Filters ─────────────────────────────────────────────────────
  const filterForm = document.getElementById('showsFilterForm');
  const searchInput = document.getElementById('showsSearchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');

  // Set min date to today for date pickers
  const todayStr = new Date().toISOString().split('T')[0];
  if (addShowDate) addShowDate.min = todayStr;
  if (editShowDate) editShowDate.min = todayStr;

  // ── Helper: Fetch Screens by Theater ─────────────────────────────────────
  async function loadScreensForTheater(theaterId, targetSelect, selectedScreenId = null) {
    if (!targetSelect) return;

    if (!theaterId) {
      targetSelect.innerHTML = '<option value="" disabled selected>First select a theater</option>';
      targetSelect.disabled = true;
      return;
    }

    targetSelect.disabled = true;
    targetSelect.innerHTML = '<option value="" disabled selected>Loading screens...</option>';

    try {
      const response = await fetch(`/manager/shows/api/theaters/${encodeURIComponent(theaterId)}/screens`, {
        headers: { Accept: 'application/json' },
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (response.redirected && response.url.includes('/manager/login')) {
          window.location.href = '/manager/login';
          return;
        }
        throw new Error('Unexpected server response. Please refresh and try again.');
      }

      const data = await response.json();

      if (response.status === 401 && data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to load screens');
      }

      const screens = data.screens || [];
      if (screens.length === 0) {
        targetSelect.innerHTML = '<option value="" disabled selected>No screens configured for this theater</option>';
        targetSelect.disabled = true;
        return;
      }

      let optionsHtml = '<option value="" disabled ' + (selectedScreenId ? '' : 'selected') + '>Choose Screen</option>';
      screens.forEach((s) => {
        const isSelected = selectedScreenId && selectedScreenId.toString() === s._id.toString();
        optionsHtml += `<option value="${s._id}" ${isSelected ? 'selected' : ''}>${s.name} (${s.screenType} • ${s.totalSeats} seats)</option>`;
      });

      targetSelect.innerHTML = optionsHtml;
      targetSelect.disabled = false;
    } catch (err) {
      console.error('Error loading screens:', err);
      targetSelect.innerHTML = `<option value="" disabled selected>Error: ${err.message}</option>`;
      targetSelect.disabled = true;
    }
  }

  // ── Helper: Calculate End Time based on Movie Runtime ───────────────────
  function calculateEndTime(startTimeStr, runtimeMinutes) {
    if (!startTimeStr || !runtimeMinutes || runtimeMinutes <= 0) return null;
    const parts = startTimeStr.split(':');
    if (parts.length < 2) return null;

    let h = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;

    // Add movie runtime + 15 min intermission/cleanup buffer
    let totalMins = h * 60 + m + runtimeMinutes + 15;
    let endH = Math.floor(totalMins / 60) % 24;
    let endM = totalMins % 60;

    return `${endH.toString().padStart(2, '0')}:${endM.toString().padStart(2, '0')}`;
  }

  // ── Add Modal Event Listeners ─────────────────────────────────────────────
  if (addTheaterSelect) {
    addTheaterSelect.addEventListener('change', () => {
      loadScreensForTheater(addTheaterSelect.value, addScreenSelect);
    });
  }

  // Runtime auto-fill — triggered by custom picker event or start time change
  let _selectedAddRuntime = 0;

  document.addEventListener('moviepicker:change', (e) => {
    _selectedAddRuntime = e.detail.runtime || 0;
    if (_selectedAddRuntime && addStartTime && addStartTime.value && addEndTime && !addEndTime.value) {
      const calculated = calculateEndTime(addStartTime.value, _selectedAddRuntime);
      if (calculated) addEndTime.value = calculated;
    }
  });

  if (addStartTime && addEndTime) {
    addStartTime.addEventListener('change', () => {
      if (_selectedAddRuntime && !addEndTime.value) {
        const calculated = calculateEndTime(addStartTime.value, _selectedAddRuntime);
        if (calculated) addEndTime.value = calculated;
      }
    });
  }

  // ── Submit Add Show Form ──────────────────────────────────────────────────
  if (addShowForm) {
    addShowForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (addConflictAlert) addConflictAlert.style.display = 'none';

      const movieId = addMovieId ? addMovieId.value : '';
      const theaterId = addTheaterSelect.value;
      const screenId = addScreenSelect.value;
      const showDate = addShowDate.value;
      const startTime = addStartTime.value;
      const endTime = addEndTime.value;

      // Basic client check
      if (!movieId || !theaterId || !screenId || !showDate || !startTime || !endTime) {
        showModalError(addConflictAlert, addConflictMessage, 'Please fill in all required fields.');
        return;
      }

      if (startTime >= endTime) {
        showModalError(addConflictAlert, addConflictMessage, 'End time must be later than start time.');
        return;
      }

      setButtonLoading(addSubmitBtn, true, 'Creating Show...');

      try {
        const response = await fetch('/manager/shows', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            movieId,
            theaterId,
            screenId,
            showDate,
            startTime,
            endTime,
          }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to schedule movie show');
        }

        // Success - reload page with success param
        window.location.href = '/manager/shows?success=' + encodeURIComponent('Movie show scheduled successfully!');
      } catch (err) {
        console.error('Create show error:', err);
        showModalError(addConflictAlert, addConflictMessage, err.message || 'An unexpected error occurred');
      } finally {
        setButtonLoading(addSubmitBtn, false, '<i class="fa-solid fa-plus me-1"></i> Create Show');
      }
    });
  }

  // ── Edit Show Modal Setup ─────────────────────────────────────────────────
  const editButtons = document.querySelectorAll('.btn-edit-show');
  editButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const showId = btn.dataset.showId;
      if (!showId) return;

      if (editConflictAlert) editConflictAlert.style.display = 'none';

      try {
        const response = await fetch(`/manager/shows/api/${showId}`, {
          headers: { Accept: 'application/json' },
        });

        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to fetch show details');
        }

        const show = data.show;
        if (!show) return;

        editShowId.value = show._id;
        if (editMovieSelect) editMovieSelect.value = show.movie?._id || show.movie;
        if (editTheaterSelect) editTheaterSelect.value = show.theater?._id || show.theater;
        if (editTicketPrice) editTicketPrice.value = show.ticketPrice || 150;
        if (editStatusSelect) editStatusSelect.value = show.status || 'scheduled';

        // Format Date to YYYY-MM-DD
        if (editShowDate && show.showDate) {
          const d = new Date(show.showDate);
          const y = d.getUTCFullYear();
          const m = String(d.getUTCMonth() + 1).padStart(2, '0');
          const day = String(d.getUTCDate()).padStart(2, '0');
          editShowDate.value = `${y}-${m}-${day}`;
        }

        // Convert times to HH:mm 24h format for input[type="time"]
        if (editStartTime) editStartTime.value = convertTo24Hour(show.startTime);
        if (editEndTime) editEndTime.value = convertTo24Hour(show.endTime);

        // Load screens and select current screen
        const targetTheaterId = show.theater?._id || show.theater;
        const currentScreenId = show.screen?._id || show.screen;
        await loadScreensForTheater(targetTheaterId, editScreenSelect, currentScreenId);

        // Open modal
        const modalInstance = new bootstrap.Modal(editShowModal);
        modalInstance.show();
      } catch (err) {
        console.error('Error preparing edit show:', err);
        showPageAlert('Error loading show details: ' + err.message);
      }
    });
  });

  if (editTheaterSelect) {
    editTheaterSelect.addEventListener('change', () => {
      loadScreensForTheater(editTheaterSelect.value, editScreenSelect);
    });
  }

  // ── Submit Edit Show Form ─────────────────────────────────────────────────
  if (editShowForm) {
    editShowForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (editConflictAlert) editConflictAlert.style.display = 'none';

      const showId = editShowId.value;
      const movieId = editMovieSelect.value;
      const theaterId = editTheaterSelect.value;
      const screenId = editScreenSelect.value;
      const showDate = editShowDate.value;
      const startTime = editStartTime.value;
      const endTime = editEndTime.value;
      const ticketPrice = editTicketPrice.value;
      const status = editStatusSelect.value;

      if (!showId || !movieId || !theaterId || !screenId || !showDate || !startTime || !endTime) {
        showModalError(editConflictAlert, editConflictMessage, 'Please fill in all required fields.');
        return;
      }

      if (startTime >= endTime) {
        showModalError(editConflictAlert, editConflictMessage, 'End time must be later than start time.');
        return;
      }

      setButtonLoading(editSubmitBtn, true, 'Saving Changes...');

      try {
        const response = await fetch(`/manager/shows/${showId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            movieId,
            theaterId,
            screenId,
            showDate,
            startTime,
            endTime,
            ticketPrice,
            status,
          }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to update show schedule');
        }

        window.location.href = '/manager/shows?success=' + encodeURIComponent('Show schedule updated successfully!');
      } catch (err) {
        console.error('Update show error:', err);
        showModalError(editConflictAlert, editConflictMessage, err.message || 'An unexpected error occurred');
      } finally {
        setButtonLoading(editSubmitBtn, false, '<i class="fa-solid fa-floppy-disk me-1"></i> Save Changes');
      }
    });
  }

  // ── Cancel Show Modal & Aggregated Refund Summary ────────────────────────
  const cancelShowModalEl = document.getElementById('cancelShowModal');
  const cancelShowModal = cancelShowModalEl && window.bootstrap ? new bootstrap.Modal(cancelShowModalEl) : null;
  const cancelShowForm = document.getElementById('cancelShowForm');
  const cancelShowIdInput = document.getElementById('cancelShowId');
  const cancelShowReason = document.getElementById('cancelShowReason');
  const cancelShowError = document.getElementById('cancelShowError');
  const cancelShowErrorMsg = document.getElementById('cancelShowErrorMsg');
  const confirmCancelShowBtn = document.getElementById('confirmCancelShowBtn');

  const summaryModalEl = document.getElementById('cancellationSummaryModal');
  const summaryModal = summaryModalEl && window.bootstrap ? new bootstrap.Modal(summaryModalEl) : null;
  let reloadAfterSummaryClose = false;

  function populateRefundSummaryModal(summary = {}, meta = {}) {
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val ?? 0);
    };
    setVal('sumTotalAffected', summary.totalAffectedBookings || 0);
    setVal('sumRequestsGenerated', summary.refundRequestsGenerated || 0);
    setVal('sumPending', (summary.pending || 0) + (summary.approved || 0));
    setVal('sumProcessing', summary.processing || 0);
    setVal('sumCompleted', summary.completed || 0);
    setVal('sumFailed', (summary.failed || 0) + (summary.rejected || 0));

    const reqStatusEl = document.getElementById('sumRequestStatus');
    const rejBox = document.getElementById('sumRejectionBox');
    const rejReason = document.getElementById('sumRejectionReason');
    if (reqStatusEl) {
      const reqSt = meta.cancellationRequest?.status || (meta.showStatus === 'cancellation_pending' ? 'pending' : meta.showStatus === 'cancelled' ? 'approved' : 'pending');
      const batchSt = meta.cancellationRequest?.batchStatus;
      reqStatusEl.textContent = batchSt && batchSt !== 'none' ? `${reqSt} (${batchSt.replace('_', ' ')})` : reqSt;
    }
    if (rejBox && rejReason) {
      const rText = meta.cancellationRequest?.rejectionReason || '';
      rejBox.classList.toggle('d-none', !rText);
      rejReason.textContent = rText;
    }
  }

  if (summaryModalEl) {
    summaryModalEl.addEventListener('hidden.bs.modal', () => {
      if (reloadAfterSummaryClose) {
        reloadAfterSummaryClose = false;
        window.location.href = '/manager/shows?success=' + encodeURIComponent('Show cancellation request submitted for Admin approval.');
      }
    });
  }

  const cancelButtons = document.querySelectorAll('.btn-cancel-show');
  cancelButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const showId = btn.dataset.showId;
      if (!showId) return;

      if (cancelShowError) cancelShowError.style.display = 'none';
      if (cancelShowReason) cancelShowReason.value = '';
      if (cancelShowIdInput) cancelShowIdInput.value = showId;

      try {
        const res = await fetch(`/manager/shows/api/${encodeURIComponent(showId)}/cancellation-preview`, {
          headers: { Accept: 'application/json' },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Failed to load show details');
        }

        const show = data.show || {};
        if (show.status === 'cancelled' || show.status === 'cancellation_pending') {
          reloadAfterSummaryClose = false;
          populateRefundSummaryModal(data.refundSummary, {
            showStatus: show.status,
            cancellationRequest: show.cancellationRequest,
          });
          if (summaryModal) summaryModal.show();
          return;
        }
        if (show.status === 'completed') {
          showPageAlert('Completed shows cannot be cancelled.');
          return;
        }

        const formattedDate = show.showDate
          ? new Date(show.showDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : '';
        document.getElementById('cancelPreviewMovie').textContent = show.movie?.title || 'Movie';
        document.getElementById('cancelPreviewVenue').textContent =
          `${show.theater?.name || 'Theater'} • ${show.screen?.name || 'Screen'}`;
        document.getElementById('cancelPreviewTime').textContent =
          `${formattedDate} • ${show.startTime || ''} – ${show.endTime || ''}`;
        document.getElementById('cancelPreviewAffected').textContent = String(data.affectedBookingsCount || 0);
        document.getElementById('cancelPreviewPaid').textContent = String(data.paidBookingsCount || 0);
        document.getElementById('cancelPreviewUnpaid').textContent = String(data.unpaidBookingsCount || 0);

        if (cancelShowModal) cancelShowModal.show();
      } catch (err) {
        console.error('Cancellation preview error:', err);
        showPageAlert('Failed to load show cancellation preview: ' + err.message);
      }
    });
  });

  if (cancelShowForm) {
    cancelShowForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cancelShowError) cancelShowError.style.display = 'none';

      const showId = cancelShowIdInput?.value;
      const reason = cancelShowReason?.value.trim() || '';
      if (!reason || reason.length < 5) {
        showModalError(cancelShowError, cancelShowErrorMsg, 'Please enter a cancellation reason (at least 5 characters).');
        return;
      }

      setButtonLoading(confirmCancelShowBtn, true, 'Submitting Request...');
      try {
        const response = await fetch(`/manager/shows/${encodeURIComponent(showId)}/request-cancellation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ cancellationReason: reason }),
        });

        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to submit cancellation request');
        }

        if (cancelShowModal) cancelShowModal.hide();
        reloadAfterSummaryClose = true;
        populateRefundSummaryModal(data.summary, {
          showStatus: data.show?.status,
          cancellationRequest: data.show?.cancellationRequest,
        });
        if (summaryModal) {
          summaryModal.show();
        } else {
          window.location.href = '/manager/shows?success=' + encodeURIComponent('Show cancellation request submitted.');
        }
      } catch (err) {
        console.error('Request cancellation error:', err);
        showModalError(cancelShowError, cancelShowErrorMsg, err.message || 'Failed to submit cancellation request');
      } finally {
        setButtonLoading(confirmCancelShowBtn, false, '<i class="fa-solid fa-paper-plane me-1"></i> Submit Cancellation Request');
      }
    });
  }

  document.querySelectorAll('.btn-view-refund-summary').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const showId = btn.dataset.showId;
      if (!showId) return;
      try {
        const res = await fetch(`/manager/shows/api/${encodeURIComponent(showId)}/refund-summary`, {
          headers: { Accept: 'application/json' },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Failed to load refund summary');
        }
        reloadAfterSummaryClose = false;
        populateRefundSummaryModal(data.summary, {
          showStatus: data.showStatus,
          cancellationRequest: data.cancellationRequest,
        });
        if (summaryModal) summaryModal.show();
      } catch (err) {
        showPageAlert(err.message || 'Unable to fetch refund summary');
      }
    });
  });

  // ── Auto Filter on Select Change ─────────────────────────────────────────
  const filterSelects = document.querySelectorAll('.auto-filter');
  filterSelects.forEach((select) => {
    select.addEventListener('change', () => {
      if (filterForm) filterForm.submit();
    });
  });

  // ── Clear Search Input ────────────────────────────────────────────────────
  if (clearSearchBtn && searchInput) {
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      if (filterForm) filterForm.submit();
    });
  }

  // ── Utility Functions ─────────────────────────────────────────────────────
  function showPageAlert(message, type = 'danger') {
    const existing = document.getElementById('gfShowsAlertToast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'gfShowsAlertToast';
    el.setAttribute('role', 'alert');
    el.className = `alert alert-${type} d-flex align-items-center gap-2 shadow-lg border-0`;
    el.style.cssText = 'position:fixed;top:20px;right:20px;z-index:1060;max-width:420px;border-radius:12px;';
    el.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i><span></span>`;
    el.querySelector('span').textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4500);
  }

  function showModalError(alertBox, messageEl, message) {
    if (!alertBox || !messageEl) {
      showPageAlert(message);
      return;
    }
    messageEl.textContent = message;
    alertBox.style.display = 'flex';
  }

  function setButtonLoading(btn, isLoading, defaultHtml) {
    if (!btn) return;
    if (isLoading) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2" role="status"></span> ' + defaultHtml;
    } else {
      btn.disabled = false;
      btn.innerHTML = defaultHtml;
    }
  }

  function convertTo24Hour(timeStr) {
    if (!timeStr) return '';
    const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return timeStr;

    let h = parseInt(match[1], 10);
    const m = match[2];
    const meridiem = match[3]?.toUpperCase();

    if (meridiem === 'PM' && h < 12) h += 12;
    if (meridiem === 'AM' && h === 12) h = 0;

    return `${h.toString().padStart(2, '0')}:${m}`;
  }

  // ── Custom Movie Poster Picker ────────────────────────────────────────────
  (function initMoviePicker() {
    const trigger        = document.getElementById('moviePickerTrigger');
    const panel          = document.getElementById('moviePickerPanel');
    const searchInput    = document.getElementById('moviePickerSearch');
    const listEl         = document.getElementById('moviePickerList');
    const noResults      = document.getElementById('moviePickerNoResults');
    const placeholder    = document.getElementById('moviePickerPlaceholder');
    const selectedWrap   = document.getElementById('moviePickerSelected');
    const selectedPoster = document.getElementById('moviePickerSelectedPoster');
    const selectedTitle  = document.getElementById('moviePickerSelectedTitle');
    const selectedRuntime= document.getElementById('moviePickerSelectedRuntime');
    const hiddenInput    = document.getElementById('addMovieId');
    const caretPlaceholder = trigger?.querySelector('.movie-picker-caret-placeholder');

    if (!trigger || !panel) return;

    // Open / close toggle
    function openPicker() {
      panel.style.display = 'block';
      trigger.setAttribute('aria-expanded', 'true');
      if (searchInput) { searchInput.value = ''; filterItems(''); searchInput.focus(); }
    }

    function closePicker() {
      panel.style.display = 'none';
      trigger.setAttribute('aria-expanded', 'false');
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.style.display === 'none' ? openPicker() : closePicker();
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      const picker = document.getElementById('moviePickerAdd');
      if (picker && !picker.contains(e.target)) closePicker();
    });

    // Search filter
    function filterItems(query) {
      const q = query.trim().toLowerCase();
      let visibleCount = 0;
      const items = listEl ? listEl.querySelectorAll('.movie-picker-item') : [];
      items.forEach((item) => {
        const title = (item.dataset.title || '').toLowerCase();
        if (!q || title.includes(q)) {
          item.style.display = '';
          visibleCount++;
        } else {
          item.style.display = 'none';
        }
      });
      if (noResults) noResults.style.display = visibleCount === 0 ? 'block' : 'none';
    }

    if (searchInput) {
      searchInput.addEventListener('input', (e) => filterItems(e.target.value));
    }

    // Item selection
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const item = e.target.closest('.movie-picker-item');
        if (!item) return;

        const movieId      = item.dataset.value;
        const movieTitle   = item.dataset.title;
        const movieRuntime = parseInt(item.dataset.runtime, 10) || 0;
        const moviePoster  = item.dataset.poster;
        const runtimeLabel = item.dataset.runtimeLabel;

        // Update hidden input
        if (hiddenInput) hiddenInput.value = movieId;

        // Update trigger display
        placeholder.style.display = 'none';
        if (caretPlaceholder) caretPlaceholder.style.display = 'none';

        if (selectedPoster) {
          if (moviePoster) {
            selectedPoster.src = moviePoster;
            selectedPoster.style.display = 'block';
          } else {
            selectedPoster.style.display = 'none';
          }
        }
        if (selectedTitle)   selectedTitle.textContent   = movieTitle;
        if (selectedRuntime) selectedRuntime.textContent = runtimeLabel ? `⏱ ${runtimeLabel}` : '';
        selectedWrap.style.display = 'flex';

        // Highlight active item
        listEl.querySelectorAll('.movie-picker-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');

        closePicker();

        // Dispatch custom event so the runtime auto-fill can react
        document.dispatchEvent(new CustomEvent('moviepicker:change', {
          detail: { movieId, title: movieTitle, runtime: movieRuntime, poster: moviePoster }
        }));
      });
    }
    // Reset picker when the Add Show modal closes
    if (addShowModal) {
      addShowModal.addEventListener('hidden.bs.modal', () => {
        // Reset hidden input
        if (hiddenInput) hiddenInput.value = '';

        // Restore placeholder, hide selected state
        if (placeholder) placeholder.style.display = '';
        if (caretPlaceholder) caretPlaceholder.style.display = '';
        if (selectedWrap) selectedWrap.style.display = 'none';

        // Reset runtime tracking
        _selectedAddRuntime = 0;

        // Remove active highlight
        if (listEl) listEl.querySelectorAll('.movie-picker-item').forEach(i => i.classList.remove('active'));

        // Close panel in case it's open
        closePicker();
      });
    }
  })();
});
