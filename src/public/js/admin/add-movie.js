/**
 * GoldenFrames Admin — Add Movie JavaScript
 * Integrates TMDB movie search via backend API and handles movie insertion into MongoDB.
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // ---- DOM Elements ----
  const searchForm = document.getElementById('movieSearchForm');
  const searchInput = document.getElementById('movieSearchInput');
  const searchSubmitBtn = document.getElementById('searchSubmitBtn');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  const searchHint = document.getElementById('searchHint');
  const searchStatusText = document.getElementById('searchStatusText');

  // State Containers
  const stateInitial = document.getElementById('stateInitial');
  const stateLoading = document.getElementById('stateLoading');
  const stateEmpty = document.getElementById('stateEmpty');
  const stateError = document.getElementById('stateError');
  const moviesGrid = document.getElementById('moviesGrid');
  const emptyResetBtn = document.getElementById('emptyResetBtn');
  const retrySearchBtn = document.getElementById('retrySearchBtn');
  const errorMessageText = document.getElementById('errorMessageText');
  const emptyQueryText = document.getElementById('emptyQueryText');
  const totalMoviesCount = document.getElementById('totalMoviesCount');

  // Preview Modal Elements
  const previewModalEl = document.getElementById('moviePreviewModal');
  const previewModal = new bootstrap.Modal(previewModalEl);
  const modalBackdropImg = document.getElementById('modalBackdropImg');
  const modalRatingText = document.getElementById('modalRatingText');
  const modalPosterImg = document.getElementById('modalPosterImg');
  const modalMovieTitle = document.getElementById('modalMovieTitle');
  const modalReleaseYear = document.getElementById('modalReleaseYear');
  const modalRuntime = document.getElementById('modalRuntime');
  const modalTmdbIdPill = document.getElementById('modalTmdbIdPill');
  const modalGenresWrap = document.getElementById('modalGenresWrap');
  const modalOverviewText = document.getElementById('modalOverviewText');
  const modalExactDate = document.getElementById('modalExactDate');
  const modalScoreVal = document.getElementById('modalScoreVal');
  const modalDbStatus = document.getElementById('modalDbStatus');
  const confirmAddMovieBtn = document.getElementById('confirmAddMovieBtn');
  const confirmBtnText = document.getElementById('confirmBtnText');
  const confirmBtnIcon = document.getElementById('confirmBtnIcon');
  const confirmSpinner = confirmAddMovieBtn.querySelector('.btn-spinner');

  // Toast
  const toastEl = document.getElementById('gfToast');
  const toastBootstrap = new bootstrap.Toast(toastEl, { delay: 4000 });
  const toastMessage = document.getElementById('toastMessage');
  const toastIconWrap = document.getElementById('toastIconWrap');
  const toastIcon = document.getElementById('toastIcon');

  // Quick Chips
  const quickChips = document.querySelectorAll('.quick-chip');

  // Mobile Sidebar Toggle
  const sidebarToggle = document.getElementById('sidebarToggle');
  const sidebar = document.getElementById('sidebar');
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
    });
  }

  // ---- Internal State ----
  let currentResults = [];
  let selectedMovie = null;
  let debounceTimer = null;
  let lastSearchedQuery = '';
  let isFetching = false;

  // ---- Toast Helper ----
  function showToast(message, type = 'success') {
    toastMessage.textContent = message;
    toastIconWrap.className = 'toast-icon-wrap ' + type;

    if (type === 'success') {
      toastIcon.className = 'fa-solid fa-circle-check';
    } else if (type === 'error') {
      toastIcon.className = 'fa-solid fa-triangle-exclamation';
    } else {
      toastIcon.className = 'fa-solid fa-circle-info';
    }

    toastBootstrap.show();
  }
  window.gfAddMovieToast = showToast;

  // ---- State Switching ----
  function setView(viewName) {
    stateInitial.style.display = viewName === 'initial' ? 'flex' : 'none';
    stateLoading.style.display = viewName === 'loading' ? 'grid' : 'none';
    stateEmpty.style.display = viewName === 'empty' ? 'flex' : 'none';
    stateError.style.display = viewName === 'error' ? 'flex' : 'none';
    moviesGrid.style.display = viewName === 'results' ? 'grid' : 'none';

    if (viewName === 'loading') {
      searchStatusText.style.display = 'block';
      searchStatusText.innerHTML = '<span class="spinner-border spinner-border-sm me-1 text-warning"></span> Fetching from TMDB...';
    } else if (viewName === 'results') {
      searchStatusText.style.display = 'block';
      searchStatusText.textContent = `Found ${currentResults.length} movie${currentResults.length !== 1 ? 's' : ''}`;
    } else {
      searchStatusText.style.display = 'none';
    }
  }

  // ---- Escape HTML ----
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ---- Format Release Date ----
  function formatDate(dateStr) {
    if (!dateStr) return 'Unknown';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  }

  // ---- Build Movie Card ----
  function buildMovieCard(movie) {
    const card = document.createElement('article');
    card.className = 'movie-card';
    card.setAttribute('role', 'listitem');
    card.dataset.tmdbId = movie.tmdbId;

    const posterHtml = movie.poster
      ? `<img src="${escapeHtml(movie.poster)}" alt="${escapeHtml(movie.title)} Poster" class="card-poster-img" loading="lazy">`
      : `<div class="card-poster-placeholder">
           <i class="fa-solid fa-clapperboard"></i>
           <span class="placeholder-text">No Poster</span>
         </div>`;

    const genreText = (movie.genres && movie.genres.length > 0)
      ? movie.genres.slice(0, 2).join(', ')
      : 'Cinema';

    const isAdded = !!movie.isAdded;
    const isRemoved = !!movie.isRemoved;
    let buttonHtml = '';
    if (isAdded) {
      buttonHtml = `<button type="button" class="btn-card-add is-added" disabled aria-label="Already Added">
           <i class="fa-solid fa-check"></i>
           <span>Already Added</span>
         </button>`;
    } else if (isRemoved) {
      buttonHtml = `<button type="button" class="btn-card-add is-removed" aria-label="Restore ${escapeHtml(movie.title)}" style="background: rgba(242,181,68,0.16); color: #b7791f; border-color: rgba(242,181,68,0.45);">
           <i class="fa-solid fa-rotate-left"></i>
           <span>Restore Movie</span>
         </button>`;
    } else {
      buttonHtml = `<button type="button" class="btn-card-add" aria-label="Add ${escapeHtml(movie.title)}">
           <i class="fa-solid fa-plus"></i>
           <span>Add Movie</span>
         </button>`;
    }

    card.innerHTML = `
      <div class="card-poster-wrap">
        ${posterHtml}
        <div class="card-rating-badge" title="TMDB Rating">
          <i class="fa-solid fa-star"></i>
          <span>${movie.rating > 0 ? movie.rating.toFixed(1) : 'NR'}</span>
        </div>
      </div>
      <div class="card-content">
        <h3 class="card-title" title="${escapeHtml(movie.title)}">${escapeHtml(movie.title)}</h3>
        <div class="card-meta">
          <span class="card-year"><i class="fa-regular fa-calendar-days me-1"></i>${escapeHtml(movie.year)}</span>
          <span class="card-meta-dot">&bull;</span>
          <span class="card-genre-text" title="${escapeHtml(genreText)}">${escapeHtml(genreText)}</span>
        </div>
        <div class="card-actions">
          ${buttonHtml}
        </div>
      </div>
    `;

    // Click handler to open Preview Modal
    card.addEventListener('click', (e) => {
      openPreviewModal(movie);
    });

    return card;
  }

  // ---- Render Search Results ----
  function renderMovies(movies) {
    moviesGrid.innerHTML = '';

    if (!movies || movies.length === 0) {
      emptyQueryText.textContent = `We couldn't find any movies matching "${escapeHtml(lastSearchedQuery)}". Please try a different title or keywords.`;
      setView('empty');
      return;
    }

    currentResults = movies;
    setView('results');

    movies.forEach((movie) => {
      const card = buildMovieCard(movie);
      moviesGrid.appendChild(card);
    });
  }

  // ---- Fetch Movies via Backend API ----
  async function performSearch(query) {
    const trimmed = (query || '').trim();

    if (!trimmed) {
      setView('initial');
      currentResults = [];
      lastSearchedQuery = '';
      clearSearchBtn.style.display = 'none';
      return;
    }

    clearSearchBtn.style.display = 'flex';
    lastSearchedQuery = trimmed;
    isFetching = true;
    setView('loading');

    try {
      // Backend API endpoint: GET /api/tmdb/search?query={movieName}
      const response = await fetch(`/api/tmdb/search?query=${encodeURIComponent(trimmed)}`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Server returned HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.success && Array.isArray(data.movies)) {
        renderMovies(data.movies);
      } else {
        throw new Error(data.message || 'Failed to fetch movies');
      }
    } catch (err) {
      console.error('[AddMovie] Search error:', err);
      errorMessageText.textContent = err.message || 'Failed to fetch movies. Please check your network or try again.';
      setView('error');
    } finally {
      isFetching = false;
    }
  }

  // ---- Open Preview Modal ----
  async function openPreviewModal(movie) {
    selectedMovie = movie;

    modalMovieTitle.textContent = movie.title || 'Untitled';
    modalReleaseYear.innerHTML = `<i class="fa-regular fa-calendar me-1"></i>${movie.year || 'N/A'}`;
    modalRuntime.innerHTML = `<i class="fa-regular fa-clock me-1"></i>${movie.runtime ? movie.runtime + ' min' : 'Checking...'}`;
    modalTmdbIdPill.innerHTML = `<i class="fa-solid fa-hashtag me-1"></i>TMDB: ${movie.tmdbId}`;
    modalRatingText.textContent = movie.rating > 0 ? movie.rating.toFixed(1) : 'NR';
    modalScoreVal.textContent = movie.rating > 0 ? `${movie.rating.toFixed(1)} / 10` : 'Not Rated';
    modalExactDate.textContent = formatDate(movie.releaseDate);
    modalOverviewText.textContent = movie.overview || 'No synopsis available for this film.';

    // Poster & Backdrop
    if (movie.backdrop) {
      modalBackdropImg.src = movie.backdrop;
      modalBackdropImg.style.display = 'block';
    } else if (movie.poster) {
      modalBackdropImg.src = movie.poster;
      modalBackdropImg.style.display = 'block';
    } else {
      modalBackdropImg.src = '';
      modalBackdropImg.style.display = 'none';
    }

    if (movie.poster) {
      modalPosterImg.src = movie.poster;
      modalPosterImg.style.display = 'block';
    } else {
      modalPosterImg.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300" fill="%230d1120"><rect width="100%" height="100%" fill="%2310141f"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%238b8f9a" font-size="14" font-family="sans-serif">No Poster</text></svg>';
    }

    // Genres Chips
    modalGenresWrap.innerHTML = '';
    if (movie.genres && movie.genres.length > 0) {
      movie.genres.forEach((genre) => {
        const chip = document.createElement('span');
        chip.className = 'genre-chip';
        chip.textContent = genre;
        modalGenresWrap.appendChild(chip);
      });
    } else {
      const chip = document.createElement('span');
      chip.className = 'genre-chip';
      chip.textContent = 'General';
      modalGenresWrap.appendChild(chip);
    }

    // Modal Button Status
    updateConfirmButtonState(movie.isAdded, movie.isRemoved);

    // Open Modal
    previewModal.show();

    // Fetch movie details to get exact runtime and more genres if available
    try {
      const detailsRes = await fetch(`/api/tmdb/movie/${movie.tmdbId}`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
      });
      if (detailsRes.ok) {
        const detailsData = await detailsRes.json();
        if (detailsData.success && detailsData.movie) {
          const m = detailsData.movie;
          if (m.runtime) {
            selectedMovie.runtime = m.runtime;
            modalRuntime.innerHTML = `<i class="fa-regular fa-clock me-1"></i>${m.runtime} min`;
          } else {
            modalRuntime.innerHTML = `<i class="fa-regular fa-clock me-1"></i>N/A`;
          }

          if (m.genres && m.genres.length > 0) {
            selectedMovie.genres = m.genres;
            modalGenresWrap.innerHTML = '';
            m.genres.forEach((genre) => {
              const chip = document.createElement('span');
              chip.className = 'genre-chip';
              chip.textContent = genre;
              modalGenresWrap.appendChild(chip);
            });
          }

          if (m.isAdded !== undefined) {
            selectedMovie.isAdded = m.isAdded;
            selectedMovie.isRemoved = !!m.isRemoved;
            selectedMovie.dbMovieId = m.dbMovieId || selectedMovie.dbMovieId || null;
            updateConfirmButtonState(m.isAdded, m.isRemoved);
          }
        }
      }
    } catch (e) {
      // Non-blocking detail enrichment
      modalRuntime.innerHTML = `<i class="fa-regular fa-clock me-1"></i>Cinema Feature`;
    }
  }

  function updateConfirmButtonState(isAdded, isRemoved) {
    if (isAdded) {
      confirmAddMovieBtn.disabled = true;
      confirmAddMovieBtn.className = 'btn-modal-confirm is-added';
      confirmBtnIcon.className = 'fa-solid fa-check me-1';
      confirmBtnText.textContent = 'Already Added';
      modalDbStatus.innerHTML = '<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>In GoldenFrames Catalog</span>';
    } else if (isRemoved) {
      confirmAddMovieBtn.disabled = false;
      confirmAddMovieBtn.className = 'btn-modal-confirm';
      confirmBtnIcon.className = 'fa-solid fa-rotate-left me-1';
      confirmBtnText.textContent = 'Restore Movie';
      modalDbStatus.innerHTML = '<span class="text-warning"><i class="fa-solid fa-box-archive me-1"></i>Removed from Catalog</span>';
    } else {
      confirmAddMovieBtn.disabled = false;
      confirmAddMovieBtn.className = 'btn-modal-confirm';
      confirmBtnIcon.className = 'fa-solid fa-plus me-1';
      confirmBtnText.textContent = 'Confirm Add Movie';
      modalDbStatus.innerHTML = '<span class="text-muted"><i class="fa-solid fa-circle-dot me-1"></i>Not in Catalog</span>';
    }
  }

  // ---- Add or Restore Movie Handler ----
  async function handleConfirmAdd() {
    if (!selectedMovie || selectedMovie.isAdded) return;

    // Case C: Restore existing soft-removed movie
    if (selectedMovie.isRemoved && selectedMovie.dbMovieId) {
      confirmAddMovieBtn.disabled = true;
      confirmSpinner.style.display = 'inline-block';
      confirmBtnIcon.style.display = 'none';
      confirmBtnText.textContent = 'Restoring Movie...';

      try {
        const res = await fetch(`/api/admin/movies/${selectedMovie.dbMovieId}/restore`, {
          method: 'PATCH',
          headers: { 'Accept': 'application/json' },
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Failed to restore movie');
        }

        showToast('Movie restored to active catalog', 'success');
        selectedMovie.isRemoved = false;
        selectedMovie.isAdded = true;
        updateConfirmButtonState(true, false);

        const cardEl = moviesGrid.querySelector(`.movie-card[data-tmdb-id="${selectedMovie.tmdbId}"]`);
        if (cardEl) {
          const btn = cardEl.querySelector('.btn-card-add');
          if (btn) {
            btn.className = 'btn-card-add is-added';
            btn.style.cssText = '';
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-check"></i> <span>Already Added</span>';
          }
        }

        if (totalMoviesCount) {
          const cur = parseInt(totalMoviesCount.textContent, 10) || 0;
          totalMoviesCount.textContent = cur + 1;
        }
      } catch (err) {
        console.error('[AddMovie] Restore error:', err);
        showToast(err.message || 'Failed to restore movie', 'error');
        confirmAddMovieBtn.disabled = false;
        confirmBtnText.textContent = 'Restore Movie';
      } finally {
        confirmSpinner.style.display = 'none';
        confirmBtnIcon.style.display = 'inline-block';
      }
      return;
    }

    confirmAddMovieBtn.disabled = true;
    confirmSpinner.style.display = 'inline-block';
    confirmBtnIcon.style.display = 'none';
    confirmBtnText.textContent = 'Adding Movie...';

    // Required Payload Structure:
    // { title, overview, poster, backdrop, releaseDate, tmdbId, rating }
    const payload = {
      title: selectedMovie.title,
      overview: selectedMovie.overview,
      poster: selectedMovie.poster,
      backdrop: selectedMovie.backdrop,
      releaseDate: selectedMovie.releaseDate,
      tmdbId: selectedMovie.tmdbId,
      rating: selectedMovie.rating,
      genres: selectedMovie.genres,
      runtime: selectedMovie.runtime || 0,
    };

    try {
      const response = await fetch('/admin/movies/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (response.status === 201 && data.success) {
        showToast('Movie added successfully', 'success');

        // Mark as added in local state
        selectedMovie.isAdded = true;
        updateConfirmButtonState(true);

        // Update corresponding card in grid
        const cardEl = moviesGrid.querySelector(`.movie-card[data-tmdb-id="${selectedMovie.tmdbId}"]`);
        if (cardEl) {
          const btn = cardEl.querySelector('.btn-card-add');
          if (btn) {
            btn.className = 'btn-card-add is-added';
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-check"></i> <span>Already Added</span>';
          }
        }

        // Increment total library count if visible
        if (totalMoviesCount) {
          const cur = parseInt(totalMoviesCount.textContent, 10) || 0;
          totalMoviesCount.textContent = cur + 1;
        }

        // Auto-close modal after 1.2 seconds so user sees confirmation
        setTimeout(() => {
          previewModal.hide();
        }, 1200);

      } else if (response.status === 409 || data.isDuplicate) {
        showToast(data.message || 'Movie already exists in the database', 'error');
        selectedMovie.isAdded = true;
        updateConfirmButtonState(true);

        const cardEl = moviesGrid.querySelector(`.movie-card[data-tmdb-id="${selectedMovie.tmdbId}"]`);
        if (cardEl) {
          const btn = cardEl.querySelector('.btn-card-add');
          if (btn) {
            btn.className = 'btn-card-add is-added';
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-check"></i> <span>Already Added</span>';
          }
        }
      } else {
        throw new Error(data.message || 'Failed to add movie');
      }
    } catch (err) {
      console.error('[AddMovie] Add error:', err);
      showToast(err.message || 'Failed to add movie', 'error');
      confirmAddMovieBtn.disabled = false;
      confirmBtnText.textContent = 'Confirm Add Movie';
    } finally {
      confirmSpinner.style.display = 'none';
      confirmBtnIcon.style.display = 'inline-block';
    }
  }

  // ---- Event Listeners ----

  // Input event with 400ms debounce
  searchInput.addEventListener('input', (e) => {
    const query = e.target.value;
    clearTimeout(debounceTimer);

    if (!query.trim()) {
      clearSearchBtn.style.display = 'none';
      setView('initial');
      return;
    }

    clearSearchBtn.style.display = 'flex';

    debounceTimer = setTimeout(() => {
      performSearch(query);
    }, 400);
  });

  // Form Submit
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(debounceTimer);
    performSearch(searchInput.value);
  });

  // Clear Button
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearSearchBtn.style.display = 'none';
    searchInput.focus();
    setView('initial');
  });

  // Quick Chips
  quickChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const q = chip.dataset.search || chip.textContent.trim();
      searchInput.value = q;
      performSearch(q);
    });
  });

  // Reset / Retry Buttons
  if (emptyResetBtn) {
    emptyResetBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.style.display = 'none';
      searchInput.focus();
      setView('initial');
    });
  }

  if (retrySearchBtn) {
    retrySearchBtn.addEventListener('click', () => {
      if (lastSearchedQuery) {
        performSearch(lastSearchedQuery);
      }
    });
  }

  // Modal Confirm Add Movie Button
  confirmAddMovieBtn.addEventListener('click', handleConfirmAdd);

  // Initialize view
  setView('initial');
});
