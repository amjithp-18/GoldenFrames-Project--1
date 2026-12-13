/* ============================================================
   GoldenFrames — Explore Movies Live Search & Filter Client
   ============================================================ */
'use strict';

(function () {
    // ---- DOM Elements ----
    const searchInput    = document.getElementById('moviesSearchInput');
    const searchClearBtn = document.getElementById('moviesSearchClear');
    const genreSelect    = document.getElementById('filterGenre');
    const langSelect     = document.getElementById('filterLang');
    const statusSelect   = document.getElementById('filterStatus');
    const ratingSelect   = document.getElementById('filterRating');
    const sortSelect     = document.getElementById('filterSort');
    const clearBtn       = document.getElementById('clearFiltersBtn');
    const gridContainer  = document.getElementById('moviesGrid');
    const countEl        = document.getElementById('moviesCount');
    const paginationWrap = document.getElementById('paginationWrap');
    const emptyState     = document.getElementById('moviesEmptyState');

    if (!gridContainer) return; // not on the movies page

    // ---- State ----
    let debounceTimer   = null;
    let abortController = null;
    const DEBOUNCE_MS   = 280;

    // Read initial state from URL or dataset
    function getStateFromUrl() {
        const params = new URLSearchParams(window.location.search);
        return {
            q:         params.get('q') || '',
            genre:     params.get('genre') || '',
            lang:      params.get('lang') || '',
            status:    params.get('status') || '',
            minRating: params.get('minRating') || '',
            sort:      params.get('sort') || 'newest',
            page:      parseInt(params.get('page'), 10) || 1,
        };
    }

    function setSelectInsensitive(select, val) {
        if (!select) return;
        if (!val) {
            select.value = '';
            return;
        }
        const lower = val.trim().toLowerCase();
        for (let i = 0; i < select.options.length; i++) {
            if (select.options[i].value.trim().toLowerCase() === lower) {
                select.selectedIndex = i;
                return;
            }
        }
        // If option value wasn't in list, add it dynamically so it stays selected
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        opt.selected = true;
        select.appendChild(opt);
    }

    // Sync input controls with state
    function syncControls(state) {
        if (searchInput) {
            searchInput.value = state.q;
            toggleClearBtn(Boolean(state.q));
        }
        if (genreSelect)  setSelectInsensitive(genreSelect, state.genre);
        if (langSelect)   setSelectInsensitive(langSelect, state.lang);
        if (statusSelect) statusSelect.value = state.status;
        if (ratingSelect) ratingSelect.value = state.minRating;
        if (sortSelect)   sortSelect.value   = state.sort || 'newest';
    }

    function toggleClearBtn(show) {
        if (searchClearBtn) {
            searchClearBtn.classList.toggle('visible', show);
        }
    }

    // Format runtime minutes into "Xh Ym"
    function formatRuntime(mins) {
        if (!mins || mins <= 0) return '';
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return h > 0 ? `${h}h ${m > 0 ? m + 'm' : ''}` : `${m}m`;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Render loading skeletons
    function renderSkeletons() {
        let html = '';
        for (let i = 0; i < 8; i++) {
            html += '<div class="gf-movie-skeleton"></div>';
        }
        gridContainer.innerHTML = html;
        if (emptyState) emptyState.style.display = 'none';
    }

    // Determine release status tag
    function getStatusBadge(releaseDate) {
        if (!releaseDate) {
            return '<span class="gf-movie-card-status gf-status-now-showing">Now Showing</span>';
        }
        const rel = new Date(releaseDate);
        const now = new Date();
        if (rel > now) {
            return '<span class="gf-movie-card-status gf-status-coming-soon">Coming Soon</span>';
        }
        return '<span class="gf-movie-card-status gf-status-now-showing">Now Showing</span>';
    }

    // Render single movie card
    function renderMovieCard(movie) {
        const poster = movie.poster || '/images/hero-banner.png';
        const rating = movie.rating && movie.rating > 0 ? Number(movie.rating).toFixed(1) : null;
        const genres = Array.isArray(movie.genres) && movie.genres.length > 0
            ? movie.genres.join(' • ')
            : 'Cinema';
        const runtime = formatRuntime(movie.runtime);
        const language = movie.language ? movie.language : '';

        let metaParts = [];
        if (language) metaParts.push(escapeHtml(language));
        if (runtime) metaParts.push(escapeHtml(runtime));
        if (movie.releaseDate) {
            const yr = new Date(movie.releaseDate).getFullYear();
            if (!isNaN(yr)) metaParts.push(String(yr));
        }
        const metaText = metaParts.join(' &bull; ') || 'GoldenFrames Exclusive';

        const ratingBadge = rating
            ? `<div class="gf-movie-card-rating" title="Rating: ${rating}/10"><i class="bi bi-star-fill"></i><span>${rating}</span></div>`
            : '';

        const statusBadge = getStatusBadge(movie.releaseDate);

        return `
            <article class="gf-movie-card" data-id="${escapeHtml(movie._id)}" role="listitem">
                <div class="gf-movie-card-poster-wrap">
                    <img src="${escapeHtml(poster)}"
                         alt="${escapeHtml(movie.title)} poster"
                         class="gf-movie-card-poster"
                         loading="lazy"
                         onerror="this.onerror=null; this.src='/images/hero-banner.png';">
                    <div class="gf-movie-card-overlay"></div>
                    ${ratingBadge}
                    ${statusBadge}
                </div>
                <div class="gf-movie-card-body">
                    <div>
                        <h3 class="gf-movie-card-title" title="${escapeHtml(movie.title)}">
                            ${escapeHtml(movie.title)}
                        </h3>
                        <div class="gf-movie-card-genres" title="${escapeHtml(genres)}">
                            ${escapeHtml(genres)}
                        </div>
                        <div class="gf-movie-card-meta">
                            ${metaText}
                        </div>
                    </div>
                    <a href="/movies/${encodeURIComponent(movie._id)}"
                       class="gf-movie-card-btn"
                       title="Book tickets for ${escapeHtml(movie.title)}">
                        <i class="bi bi-ticket-perforated-fill"></i>
                        <span>Book Tickets</span>
                    </a>
                </div>
            </article>
        `;
    }

    // Render pagination controls
    function renderPagination(page, totalPages, total) {
        if (!paginationWrap) return;

        if (totalPages <= 1) {
            paginationWrap.innerHTML = '';
            return;
        }

        let html = '';

        // Previous button
        const prevDisabled = page <= 1 ? 'disabled' : '';
        html += `<button type="button" class="gf-page-btn ${prevDisabled}" data-page="${page - 1}" aria-label="Previous page"><i class="bi bi-chevron-left"></i></button>`;

        // Page buttons (window around active page)
        const maxButtons = 5;
        let startPage = Math.max(1, page - 2);
        let endPage = Math.min(totalPages, startPage + maxButtons - 1);
        if (endPage - startPage < maxButtons - 1) {
            startPage = Math.max(1, endPage - maxButtons + 1);
        }

        if (startPage > 1) {
            html += `<button type="button" class="gf-page-btn" data-page="1">1</button>`;
            if (startPage > 2) {
                html += `<span class="gf-pagination-info">&hellip;</span>`;
            }
        }

        for (let p = startPage; p <= endPage; p++) {
            const activeClass = p === page ? 'active' : '';
            html += `<button type="button" class="gf-page-btn ${activeClass}" data-page="${p}">${p}</button>`;
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                html += `<span class="gf-pagination-info">&hellip;</span>`;
            }
            html += `<button type="button" class="gf-page-btn" data-page="${totalPages}">${totalPages}</button>`;
        }

        // Next button
        const nextDisabled = page >= totalPages ? 'disabled' : '';
        html += `<button type="button" class="gf-page-btn ${nextDisabled}" data-page="${page + 1}" aria-label="Next page"><i class="bi bi-chevron-right"></i></button>`;

        html += `<span class="gf-pagination-info ms-2">Page ${page} of ${totalPages}</span>`;

        paginationWrap.innerHTML = html;

        // Attach click handlers to pagination buttons
        paginationWrap.querySelectorAll('.gf-page-btn:not(.disabled):not(.active)').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetPage = parseInt(btn.dataset.page, 10);
                if (targetPage && targetPage !== page) {
                    fetchMovies(targetPage);
                }
            });
        });
    }

    // Fetch movies from backend API
    async function fetchMovies(targetPage = 1) {
        if (abortController) {
            abortController.abort();
        }
        abortController = new AbortController();

        const q         = searchInput ? searchInput.value.trim() : '';
        const genre     = genreSelect ? genreSelect.value : '';
        const lang      = langSelect ? langSelect.value : '';
        const status    = statusSelect ? statusSelect.value : '';
        const minRating = ratingSelect ? ratingSelect.value : '';
        const sort      = sortSelect ? sortSelect.value : 'newest';
        const page      = targetPage || 1;

        // Build query string
        const params = new URLSearchParams();
        if (q)         params.set('q', q);
        if (genre)     params.set('genre', genre);
        if (lang)      params.set('lang', lang);
        if (status)    params.set('status', status);
        if (minRating) params.set('minRating', minRating);
        if (sort && sort !== 'newest') params.set('sort', sort);
        if (page > 1)  params.set('page', String(page));

        // Update URL state (pushState)
        const newUrl = '/movies' + (params.toString() ? '?' + params.toString() : '');
        window.history.pushState({ path: newUrl }, '', newUrl);

        renderSkeletons();

        try {
            params.set('limit', '12');
            const res = await fetch(`/api/search/movies?${params.toString()}`, {
                signal: abortController.signal,
                headers: { 'Accept': 'application/json' },
            });

            if (!res.ok) throw new Error('Network error: ' + res.status);
            const data = await res.json();

            if (!data.success) throw new Error(data.message || 'Search failed');

            // Update matching count
            if (countEl) countEl.textContent = data.total || 0;

            if (!data.movies || data.movies.length === 0) {
                gridContainer.innerHTML = '';
                if (emptyState) emptyState.style.display = 'block';
                if (paginationWrap) paginationWrap.innerHTML = '';
                return;
            }

            if (emptyState) emptyState.style.display = 'none';
            gridContainer.innerHTML = data.movies.map(renderMovieCard).join('');
            renderPagination(data.page, data.totalPages, data.total);

            // Scroll to grid top smoothly if pagination was clicked
            if (targetPage > 1) {
                gridContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }

        } catch (err) {
            if (err.name === 'AbortError') return; // ignored cancelled request
            console.error('Movies fetch error:', err);
            gridContainer.innerHTML = `
                <div class="gf-movies-empty">
                    <div class="gf-movies-empty-icon"><i class="bi bi-exclamation-triangle"></i></div>
                    <h3 class="gf-movies-empty-title">Unable to Load Movies</h3>
                    <p class="gf-movies-empty-text">Something went wrong while fetching movies. Please try again.</p>
                    <button type="button" class="gf-movies-empty-btn" id="retryFetchBtn">
                        <i class="bi bi-arrow-clockwise"></i> Try Again
                    </button>
                </div>
            `;
            document.getElementById('retryFetchBtn')?.addEventListener('click', () => fetchMovies(targetPage));
        }
    }

    // ---- Event Listeners ----

    // Live search input with debounce
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            const val = searchInput.value;
            toggleClearBtn(Boolean(val));
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                fetchMovies(1);
            }, DEBOUNCE_MS);
        });

        // Search on Enter key
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(debounceTimer);
                fetchMovies(1);
            }
        });
    }

    // Clear search button
    if (searchClearBtn) {
        searchClearBtn.addEventListener('click', () => {
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            toggleClearBtn(false);
            fetchMovies(1);
        });
    }

    // Filter selects change
    [genreSelect, langSelect, statusSelect, ratingSelect, sortSelect].forEach(select => {
        if (select) {
            select.addEventListener('change', () => fetchMovies(1));
        }
    });

    // Clear all filters button
    function resetAllFilters() {
        if (searchInput)  searchInput.value = '';
        if (genreSelect)  genreSelect.value = '';
        if (langSelect)   langSelect.value = '';
        if (statusSelect) statusSelect.value = '';
        if (ratingSelect) ratingSelect.value = '';
        if (sortSelect)   sortSelect.value = 'newest';
        toggleClearBtn(false);
        fetchMovies(1);
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', resetAllFilters);
    }

    // Empty state reset button
    document.getElementById('emptyResetBtn')?.addEventListener('click', resetAllFilters);

    // Browser back/forward navigation support
    window.addEventListener('popstate', () => {
        const state = getStateFromUrl();
        syncControls(state);
        fetchMovies(state.page);
    });

    // Check clear button initial visibility
    if (searchInput && searchInput.value) {
        toggleClearBtn(true);
    }

    // Connect any existing pagination buttons that were server-rendered
    if (paginationWrap) {
        paginationWrap.querySelectorAll('.gf-page-btn:not(.disabled):not(.active)').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = parseInt(btn.dataset.page, 10);
                if (p) fetchMovies(p);
            });
        });
    }

})();
