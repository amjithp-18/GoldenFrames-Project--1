/**
 * GoldenFrames Admin — Movie Management JS
 * Handles: fetch, render, search, filter, sort, pagination, delete, toasts, popup menu
 */

(function () {
  'use strict';

  /* ─────────────────────────────────────────────────────────────
     STATE
  ───────────────────────────────────────────────────────────── */
  const state = {
    allMovies:   [],       // raw data from API
    filtered:    [],       // after search + filter
    currentPage: 1,
    pageSize:    10,
    searchQuery: '',
    activeFilter: 'all',   // 'all' | 'active' | 'removed'
    sortBy:      'newest', // 'newest' | 'oldest' | 'title' | 'rating'
    loading:     true,

    // popup
    openPopupTrigger: null,
    activeMovieId:    null,
    activeMovieTitle: null,
  };

  /* ─────────────────────────────────────────────────────────────
     DOM REFS
  ───────────────────────────────────────────────────────────── */
  const $body          = document.getElementById('moviesBody');
  const $searchInput   = document.getElementById('searchInput');
  const $sortSelect    = document.getElementById('sortSelect');
  const $tableFooter   = document.getElementById('tableFooter');
  const $paginationInfo= document.getElementById('paginationInfo');
  const $paginationCon = document.getElementById('paginationContainer');
  const $popup         = document.getElementById('movieActionPopup');
  const $popupViewBtn  = document.getElementById('popupViewBtn');
  const $popupEditBtn  = document.getElementById('popupEditBtn');
  const $popupDeleteBtn= document.getElementById('popupDeleteBtn');
  const $popupRestoreBtn = document.getElementById('popupRestoreBtn');
  const $popupPermDeleteBtn = document.getElementById('popupPermDeleteBtn');

  const $deleteModal   = document.getElementById('deleteModal');
  const $deleteMovieName = document.getElementById('deleteMovieName');
  const $confirmDeleteBtn= document.getElementById('confirmDeleteBtn');
  const $deleteBtnText = document.getElementById('deleteBtnText');
  const $deleteBtnSpinner = document.getElementById('deleteBtnSpinner');

  const $permDeleteModal = document.getElementById('permanentDeleteModal');
  const $permDeleteMovieName = document.getElementById('permDeleteMovieName');
  const $permDeleteErrorBox = document.getElementById('permDeleteErrorBox');
  const $confirmPermDeleteBtn = document.getElementById('confirmPermDeleteBtn');
  const $permDeleteBtnText = document.getElementById('permDeleteBtnText');
  const $permDeleteBtnSpinner = document.getElementById('permDeleteBtnSpinner');

  const $detailsModal = document.getElementById('movieDetailsModal');
  const $toastContainer = document.getElementById('toastContainer');

  let bsDeleteModal = null;
  if ($deleteModal) {
    bsDeleteModal = new bootstrap.Modal($deleteModal, { keyboard: true });
  }
  let bsPermDeleteModal = null;
  if ($permDeleteModal) {
    bsPermDeleteModal = new bootstrap.Modal($permDeleteModal, { keyboard: true });
  }
  let bsDetailsModal = null;
  if ($detailsModal) {
    bsDetailsModal = new bootstrap.Modal($detailsModal, { keyboard: true });
  }

  /* ─────────────────────────────────────────────────────────────
     FETCH MOVIES
  ───────────────────────────────────────────────────────────── */
  async function fetchMovies() {
    try {
      const res  = await fetch('/api/admin/movies');
      if (!res.ok) throw new Error('Network response was not ok');
      const data = await res.json();

      if (!data.success) throw new Error(data.message || 'Failed to load movies');

      state.allMovies = data.movies || [];
      updateStats(state.allMovies);
      applyFiltersAndRender();
    } catch (err) {
      console.error('fetchMovies error:', err);
      renderError(err.message || 'Failed to load movies. Please try again.');
    } finally {
      state.loading = false;
    }
  }

  /* ─────────────────────────────────────────────────────────────
     STATS
  ───────────────────────────────────────────────────────────── */
  function updateStats(movies) {
    const total   = movies.length;
    const active  = movies.filter(m => m.isActive).length;
    const removed = total - active;

    // Latest added by createdAt or _id order
    const latest = movies.length > 0
      ? [...movies].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0]
      : null;

    animateCounter(document.getElementById('statTotal'),   0, total,   600);
    animateCounter(document.getElementById('statActive'),  0, active,  600);
    animateCounter(document.getElementById('statRemoved'), 0, removed, 600);

    const $latest = document.getElementById('statLatest');
    if ($latest) {
      $latest.textContent = latest ? truncate(latest.title, 22) : '—';
    }
  }

  function animateCounter($el, from, to, duration) {
    if (!$el) return;
    const startTime = performance.now();
    function tick(now) {
      const elapsed  = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease     = 1 - Math.pow(1 - progress, 3);
      $el.textContent = Math.round(from + (to - from) * ease).toLocaleString();
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ─────────────────────────────────────────────────────────────
     FILTER + SORT + PAGINATE
  ───────────────────────────────────────────────────────────── */
  function applyFiltersAndRender() {
    let movies = [...state.allMovies];

    // 1. Status filter
    if (state.activeFilter === 'active') {
      movies = movies.filter(m => m.isActive);
    } else if (state.activeFilter === 'removed') {
      movies = movies.filter(m => !m.isActive);
    }

    // 2. Search filter
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase();
      movies = movies.filter(m =>
        (m.title || '').toLowerCase().includes(q)
      );
    }

    // 3. Sort
    switch (state.sortBy) {
      case 'oldest':
        movies.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
        break;
      case 'title':
        movies.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        break;
      case 'rating':
        movies.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        break;
      default: // newest
        movies.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    state.filtered    = movies;
    state.currentPage = 1;
    renderTable();
    renderPagination();
  }

  /* ─────────────────────────────────────────────────────────────
     RENDER TABLE
  ───────────────────────────────────────────────────────────── */
  function renderTable() {
    if (!$body) return;

    const { filtered, currentPage, pageSize } = state;
    const start  = (currentPage - 1) * pageSize;
    const end    = start + pageSize;
    const page   = filtered.slice(start, end);

    if (filtered.length === 0) {
      $body.innerHTML = buildEmptyState();
      if ($tableFooter) $tableFooter.style.display = 'none';
      return;
    }

    $body.innerHTML = page.map((movie, i) => buildRow(movie, start + i + 1)).join('');

    if ($tableFooter) $tableFooter.style.display = 'flex';

    // Attach action button listeners
    $body.querySelectorAll('.action-btn[data-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPopup(btn, btn.dataset.id, btn.dataset.title);
      });
    });
  }

  function buildRow(movie, index) {
    const isActive   = movie.isActive !== false;
    const year       = movie.releaseDate ? new Date(movie.releaseDate).getFullYear() : '—';
    const hasRating  = movie.rating !== null && movie.rating !== undefined && Number(movie.rating) > 0;
    const ratingHTML = hasRating
      ? `<span class="rating-badge"><i class="fa-solid fa-star" style="font-size:0.65rem;"></i> ${Number(movie.rating).toFixed(1)}</span>`
      : `<span style="color:var(--gf-muted); font-size:0.78rem; font-weight:500;">Not Rated</span>`;
    const posterHTML = movie.poster
      ? `<img src="${escHtml(movie.poster)}" alt="${escHtml(movie.title)} poster" class="movie-poster-thumb" loading="lazy" onerror="this.parentNode.innerHTML='<div class=movie-poster-placeholder><i class=fa-solid fa-image></i></div>'">`
      : `<div class="movie-poster-placeholder"><i class="fa-solid fa-image"></i></div>`;

    const genres = Array.isArray(movie.genres) ? movie.genres : [];
    const genreHTML = genres.slice(0, 2).map(g =>
      `<span class="genre-pill">${escHtml(g)}</span>`
    ).join('') + (genres.length > 2 ? `<span class="genre-pill">+${genres.length - 2}</span>` : '');

    const statusHTML = isActive
      ? `<span class="status-badge active"><span class="status-dot"></span>Active</span>`
      : `<span class="status-badge removed"><span class="status-dot"></span>Removed</span>`;

    return `
      <tr data-id="${escHtml(movie._id)}" data-active="${isActive}">
        <td style="color:var(--gf-muted); font-weight:600; font-size:0.78rem;">${index}</td>
        <td>
          <div class="d-flex align-items-center gap-2">
            ${posterHTML}
            <div class="movie-title-text">
              ${escHtml(movie.title)}
              <small>${escHtml(movie.overview ? movie.overview.substring(0, 60) + (movie.overview.length > 60 ? '…' : '') : '')}</small>
            </div>
          </div>
        </td>
        <td>
          ${ratingHTML}
        </td>
        <td>${genreHTML || '<span style="color:var(--gf-muted)">—</span>'}</td>
        <td style="color:var(--gf-muted);">${year}</td>
        <td>${statusHTML}</td>
        <td style="text-align:right;">
          <button
            class="action-btn"
            data-id="${escHtml(movie._id)}"
            data-title="${escHtml(movie.title)}"
            data-active="${isActive}"
            title="Actions"
            aria-label="Actions for ${escHtml(movie.title)}"
          >
            <i class="fa-solid fa-ellipsis-vertical"></i>
          </button>
        </td>
      </tr>`;
  }

  function buildEmptyState() {
    const isSearch = state.searchQuery.trim().length > 0;
    return `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <div class="empty-state-icon">
              <i class="fa-solid fa-film-slash"></i>
            </div>
            <h6>${isSearch ? 'No results found' : 'No movies found'}</h6>
            <p>${isSearch
              ? `No movies match "<strong>${escHtml(state.searchQuery)}</strong>". Try a different search.`
              : 'No movies have been added yet. Click <strong>Add Movie</strong> to get started.'
            }</p>
          </div>
        </td>
      </tr>`;
  }

  function renderError(message) {
    if (!$body) return;
    $body.innerHTML = `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <div class="empty-state-icon" style="background:var(--gf-red-bg); color:var(--gf-red);">
              <i class="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h6>Failed to load movies</h6>
            <p>${escHtml(message)}</p>
            <button onclick="location.reload()"
              style="margin-top:0.75rem; background:var(--gf-navy); color:#fff; border:none; border-radius:8px; padding:0.45rem 1rem; font-size:0.82rem; font-weight:600; cursor:pointer;">
              Retry
            </button>
          </div>
        </td>
      </tr>`;
    if ($tableFooter) $tableFooter.style.display = 'none';
  }

  /* ─────────────────────────────────────────────────────────────
     PAGINATION
  ───────────────────────────────────────────────────────────── */
  function renderPagination() {
    const { filtered, currentPage, pageSize } = state;
    const total      = filtered.length;
    const totalPages = Math.ceil(total / pageSize);
    const start      = Math.min((currentPage - 1) * pageSize + 1, total);
    const end        = Math.min(currentPage * pageSize, total);

    if ($paginationInfo) {
      $paginationInfo.innerHTML = total > 0
        ? `Showing <strong>${start}–${end}</strong> of <strong>${total}</strong> movie${total !== 1 ? 's' : ''}`
        : 'No movies to display';
    }

    if (!$paginationCon) return;
    if (totalPages <= 1) { $paginationCon.innerHTML = ''; return; }

    let html = '';

    // Prev
    html += currentPage === 1
      ? `<span class="page-btn disabled" aria-disabled="true"><i class="fa-solid fa-chevron-left" style="font-size:0.65rem;"></i></span>`
      : `<button class="page-btn" data-page="${currentPage - 1}" aria-label="Previous page"><i class="fa-solid fa-chevron-left" style="font-size:0.65rem;"></i></button>`;

    // Page numbers with ellipsis
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
        pages.push(i);
      }
    }

    let prev = null;
    pages.forEach(p => {
      if (prev !== null && p - prev > 1) {
        html += `<span class="page-ellipsis">…</span>`;
      }
      html += `<button class="page-btn${p === currentPage ? ' active' : ''}"
        data-page="${p}" aria-label="Page ${p}" ${p === currentPage ? 'aria-current="page"' : ''}>${p}</button>`;
      prev = p;
    });

    // Next
    html += currentPage === totalPages
      ? `<span class="page-btn disabled" aria-disabled="true"><i class="fa-solid fa-chevron-right" style="font-size:0.65rem;"></i></span>`
      : `<button class="page-btn" data-page="${currentPage + 1}" aria-label="Next page"><i class="fa-solid fa-chevron-right" style="font-size:0.65rem;"></i></button>`;

    $paginationCon.innerHTML = html;
    $paginationCon.querySelectorAll('button.page-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currentPage = parseInt(btn.dataset.page, 10);
        renderTable();
        renderPagination();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  /* ─────────────────────────────────────────────────────────────
     3-DOT ACTION POPUP
  ───────────────────────────────────────────────────────────── */
  function openPopup(triggerBtn, movieId, movieTitle) {
    // Toggle off if same button
    if (state.openPopupTrigger === triggerBtn && $popup.classList.contains('show')) {
      closePopup();
      return;
    }

    closePopup();

    state.openPopupTrigger = triggerBtn;
    state.activeMovieId    = movieId;
    state.activeMovieTitle = movieTitle;

    const movie = state.allMovies.find(m => m._id === movieId);
    const isActive = movie ? movie.isActive !== false : true;
    const isManual = movie ? movie.source === 'manual' : false;

    // Configure menu items based on source and status
    if ($popupEditBtn)       $popupEditBtn.style.display       = isManual ? 'flex' : 'none';
    if ($popupDeleteBtn)     $popupDeleteBtn.style.display     = isActive ? 'flex' : 'none';
    if ($popupRestoreBtn)    $popupRestoreBtn.style.display    = !isActive ? 'flex' : 'none';
    if ($popupPermDeleteBtn) $popupPermDeleteBtn.style.display = !isActive ? 'flex' : 'none';

    // Mark button active
    triggerBtn.classList.add('active');

    // Position popup
    const rect = triggerBtn.getBoundingClientRect();
    const popupW = 215;
    const popupH = !isActive ? (isManual ? 240 : 195) : (isManual ? 195 : 145);
    let top  = rect.bottom + 4;
    let left = rect.right - popupW;

    if (top + popupH > window.innerHeight) top = Math.max(8, rect.top - popupH - 4);
    if (left < 8) left = 8;

    $popup.style.top  = top  + 'px';
    $popup.style.left = left + 'px';
    $popup.classList.add('show');
  }

  function closePopup() {
    $popup.classList.remove('show');
    if (state.openPopupTrigger) {
      state.openPopupTrigger.classList.remove('active');
      state.openPopupTrigger = null;
    }
  }

  // Close on outside click / scroll
  document.addEventListener('click', (e) => {
    if (!$popup.contains(e.target) && !(state.openPopupTrigger && state.openPopupTrigger.contains(e.target))) {
      closePopup();
    }
  });
  window.addEventListener('scroll', closePopup, { passive: true });
  window.addEventListener('resize', closePopup, { passive: true });

  // Popup: View Details
  if ($popupViewBtn) {
    $popupViewBtn.addEventListener('click', () => {
      const id = state.activeMovieId;
      closePopup();
      if (id) openDetailsModal(id);
    });
  }

  // Popup: Edit Movie (Manual only)
  if ($popupEditBtn) {
    $popupEditBtn.addEventListener('click', () => {
      const id = state.activeMovieId;
      closePopup();
      if (id) window.location.href = `/admin/movies/${id}/edit`;
    });
  }

  // Popup: Remove from Catalog (Soft Delete)
  if ($popupDeleteBtn) {
    $popupDeleteBtn.addEventListener('click', () => {
      const title = state.activeMovieTitle || 'this movie';
      closePopup();
      openDeleteModal(state.activeMovieId, title);
    });
  }

  // Popup: Restore Movie
  if ($popupRestoreBtn) {
    $popupRestoreBtn.addEventListener('click', () => {
      const id = state.activeMovieId;
      const title = state.activeMovieTitle || 'this movie';
      closePopup();
      if (id) handleRestoreMovie(id, title);
    });
  }

  // Popup: Delete Permanently
  if ($popupPermDeleteBtn) {
    $popupPermDeleteBtn.addEventListener('click', () => {
      const title = state.activeMovieTitle || 'this movie';
      closePopup();
      openPermDeleteModal(state.activeMovieId, title);
    });
  }

  /* ─────────────────────────────────────────────────────────────
     VIEW DETAILS MODAL
  ───────────────────────────────────────────────────────────── */
  function openDetailsModal(movieId) {
    const movie = state.allMovies.find(m => m._id === movieId);
    if (!movie || !bsDetailsModal) return;

    document.getElementById('detailsMovieTitle').textContent = movie.title || 'Movie Details';
    const posterImg = document.getElementById('detailsPosterImg');
    posterImg.src = movie.poster || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="%2310141f"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%238b8f9a" font-size="14">No Poster</text></svg>';

    const badgesWrap = document.getElementById('detailsBadgesWrap');
    const sourceBadge = movie.source === 'manual'
      ? '<span class="badge bg-warning text-dark">Manual Entry</span>'
      : '<span class="badge bg-primary">TMDB Import</span>';
    const statusBadge = movie.isActive !== false
      ? '<span class="badge bg-success">Active</span>'
      : '<span class="badge bg-danger">Removed</span>';
    badgesWrap.innerHTML = `${sourceBadge} ${statusBadge}`;

    document.getElementById('detailsOverviewText').textContent = movie.overview || 'No overview available.';
    document.getElementById('detailsReleaseDate').textContent = movie.releaseDate
      ? new Date(movie.releaseDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      : '—';
    document.getElementById('detailsRuntime').textContent = movie.runtime ? `${movie.runtime} min` : '—';
    document.getElementById('detailsLanguage').textContent = movie.language || '—';
    document.getElementById('detailsRating').textContent = movie.rating > 0 ? `${Number(movie.rating).toFixed(1)} / 10` : 'Not Rated';
    document.getElementById('detailsCertification').textContent = movie.certification || '—';
    document.getElementById('detailsCountry').textContent = movie.country || '—';
    document.getElementById('detailsDirector').textContent = movie.director || '—';
    document.getElementById('detailsCast').textContent = Array.isArray(movie.cast) && movie.cast.length > 0 ? movie.cast.join(', ') : '—';
    document.getElementById('detailsGenres').textContent = Array.isArray(movie.genres) && movie.genres.length > 0 ? movie.genres.join(', ') : '—';

    bsDetailsModal.show();
  }

  /* ─────────────────────────────────────────────────────────────
     SOFT REMOVE FLOW
  ───────────────────────────────────────────────────────────── */
  function openDeleteModal(movieId, movieTitle) {
    if ($deleteMovieName) $deleteMovieName.textContent = `"${movieTitle}"`;
    state.activeMovieId    = movieId;
    state.activeMovieTitle = movieTitle;

    setDeleteBtnLoading(false);
    if (bsDeleteModal) bsDeleteModal.show();
  }

  function setDeleteBtnLoading(loading) {
    if ($confirmDeleteBtn) $confirmDeleteBtn.disabled = loading;
    if ($deleteBtnText)    $deleteBtnText.textContent = loading ? 'Removing…' : 'Remove Movie';
    if ($deleteBtnSpinner) $deleteBtnSpinner.style.display = loading ? 'inline-block' : 'none';
  }

  if ($confirmDeleteBtn) {
    $confirmDeleteBtn.addEventListener('click', async () => {
      const id    = state.activeMovieId;
      const title = state.activeMovieTitle;
      if (!id) return;

      setDeleteBtnLoading(true);

      try {
        const res  = await fetch(`/api/admin/movies/${id}`, { method: 'DELETE' });
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Remove failed');
        }

        // Update local state (soft delete — set isActive = false)
        const movie = state.allMovies.find(m => m._id === id);
        if (movie) movie.isActive = false;

        bsDeleteModal.hide();

        applyFiltersAndRender();
        updateStats(state.allMovies);

        showToast(`"${title}" has been removed from catalog.`, 'success');
      } catch (err) {
        console.error('Delete error:', err);
        setDeleteBtnLoading(false);
        showToast(err.message || 'Failed to remove movie. Please try again.', 'error');
      }
    });
  }

  /* ─────────────────────────────────────────────────────────────
     RESTORE FLOW
  ───────────────────────────────────────────────────────────── */
  async function handleRestoreMovie(movieId, movieTitle) {
    try {
      const res = await fetch(`/api/admin/movies/${movieId}/restore`, {
        method: 'PATCH',
        headers: { 'Accept': 'application/json' },
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Restore failed');
      }

      const movie = state.allMovies.find(m => m._id === movieId);
      if (movie) movie.isActive = true;

      applyFiltersAndRender();
      updateStats(state.allMovies);

      showToast(`"${movieTitle}" has been restored to active catalog.`, 'success');
    } catch (err) {
      console.error('Restore error:', err);
      showToast(err.message || 'Failed to restore movie.', 'error');
    }
  }

  /* ─────────────────────────────────────────────────────────────
     PERMANENT DELETE FLOW
  ───────────────────────────────────────────────────────────── */
  function openPermDeleteModal(movieId, movieTitle) {
    if ($permDeleteMovieName) $permDeleteMovieName.textContent = `"${movieTitle}"`;
    if ($permDeleteErrorBox) {
      $permDeleteErrorBox.style.display = 'none';
      $permDeleteErrorBox.textContent = '';
    }
    state.activeMovieId    = movieId;
    state.activeMovieTitle = movieTitle;

    setPermDeleteBtnLoading(false);
    if (bsPermDeleteModal) bsPermDeleteModal.show();
  }

  function setPermDeleteBtnLoading(loading) {
    if ($confirmPermDeleteBtn) $confirmPermDeleteBtn.disabled = loading;
    if ($permDeleteBtnText)    $permDeleteBtnText.textContent = loading ? 'Deleting…' : 'Delete Permanently';
    if ($permDeleteBtnSpinner) $permDeleteBtnSpinner.style.display = loading ? 'inline-block' : 'none';
  }

  if ($confirmPermDeleteBtn) {
    $confirmPermDeleteBtn.addEventListener('click', async () => {
      const id    = state.activeMovieId;
      const title = state.activeMovieTitle;
      if (!id) return;

      if ($permDeleteErrorBox) $permDeleteErrorBox.style.display = 'none';
      setPermDeleteBtnLoading(true);

      try {
        const res  = await fetch(`/api/admin/movies/${id}/permanent`, { method: 'DELETE' });
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Permanent deletion blocked.');
        }

        // Remove completely from local state
        state.allMovies = state.allMovies.filter(m => m._id !== id);

        bsPermDeleteModal.hide();

        applyFiltersAndRender();
        updateStats(state.allMovies);

        showToast(`"${title}" has been permanently deleted.`, 'success');
      } catch (err) {
        console.error('Permanent delete error:', err);
        setPermDeleteBtnLoading(false);
        if ($permDeleteErrorBox) {
          $permDeleteErrorBox.textContent = err.message;
          $permDeleteErrorBox.style.display = 'block';
        }
        showToast(err.message || 'Permanent deletion failed.', 'error');
      }
    });
  }

  // Show error toast if redirected with ?error=...
  const urlParams = new URLSearchParams(window.location.search);
  const urlError = urlParams.get('error');
  if (urlError) {
    showToast(urlError, 'error');
  }

  /* ─────────────────────────────────────────────────────────────
     SEARCH
  ───────────────────────────────────────────────────────────── */
  let searchTimer = null;
  if ($searchInput) {
    $searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.searchQuery = $searchInput.value;
        applyFiltersAndRender();
      }, 280);
    });
  }

  /* ─────────────────────────────────────────────────────────────
     FILTER TABS
  ───────────────────────────────────────────────────────────── */
  document.querySelectorAll('#filterTabs .ftab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#filterTabs .ftab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeFilter = btn.dataset.filter;
      applyFiltersAndRender();
    });
  });

  /* ─────────────────────────────────────────────────────────────
     SORT
  ───────────────────────────────────────────────────────────── */
  if ($sortSelect) {
    $sortSelect.addEventListener('change', () => {
      state.sortBy = $sortSelect.value;
      applyFiltersAndRender();
    });
  }

  /* ─────────────────────────────────────────────────────────────
     TOAST
  ───────────────────────────────────────────────────────────── */
  function showToast(message, type = 'success') {
    if (!$toastContainer) return;

    const iconMap = {
      success: 'fa-circle-check',
      error:   'fa-triangle-exclamation',
      info:    'fa-circle-info',
    };

    const toast = document.createElement('div');
    toast.className = `gf-toast ${type}`;
    toast.innerHTML = `
      <span class="toast-icon"><i class="fa-solid ${iconMap[type] || iconMap.info}"></i></span>
      <span>${escHtml(message)}</span>`;
    $toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => toast.classList.add('show'));
    });

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  /* ─────────────────────────────────────────────────────────────
     UTILITY
  ───────────────────────────────────────────────────────────── */
  function escHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function truncate(str, n) {
    if (!str) return '';
    return str.length > n ? str.substring(0, n) + '…' : str;
  }

  /* ─────────────────────────────────────────────────────────────
     INIT
  ───────────────────────────────────────────────────────────── */
  fetchMovies();

})();
