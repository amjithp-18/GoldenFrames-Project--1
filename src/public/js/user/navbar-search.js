/* ============================================================
   GoldenFrames — Global Navbar Search
   Handles:
   - Debounced live suggestions via GET /api/search/suggestions?q=
   - Stale-request cancellation (AbortController)
   - Keyboard navigation (Arrow keys, Enter, Escape)
   - Click outside to dismiss
   - Suggestion click → navigate to /movies/:id
   ============================================================ */
'use strict';

(function () {
    const input      = document.getElementById('gfSearchInput');
    const dropdown   = document.getElementById('gfSearchDropdown');
    const clearBtn   = document.getElementById('gfSearchClear');
    const searchWrap = document.getElementById('gfSearchWrap');

    if (!input || !dropdown) return; // not on a page with the search widget

    // ---- State ----
    let debounceTimer   = null;
    let activeIndex     = -1;       // keyboard nav index
    let currentItems    = [];       // current rendered suggestion nodes
    let lastQuery       = '';
    let abortController = null;     // cancel stale fetch

    const DEBOUNCE_MS = 260;
    const MIN_CHARS   = 1;

    // ---- Helpers ----

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /** Wrap matching portion of text in a <mark> for highlight */
    function highlight(text, q) {
        if (!q || !text) return escapeHtml(text);
        try {
            const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const re = new RegExp(`(${escaped})`, 'gi');
            return escapeHtml(text).replace(re, '<mark>$1</mark>');
        } catch (_) {
            return escapeHtml(text);
        }
    }

    function formatYear(dateStr) {
        if (!dateStr) return '';
        const y = new Date(dateStr).getFullYear();
        return isNaN(y) ? '' : String(y);
    }

    function formatRuntime(mins) {
        if (!mins || mins <= 0) return '';
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`;
    }

    // ---- Dropdown visibility ----

    function openDropdown() {
        dropdown.classList.remove('d-none');
        input.setAttribute('aria-expanded', 'true');
    }

    function closeDropdown() {
        dropdown.classList.add('d-none');
        input.setAttribute('aria-expanded', 'false');
        activeIndex = -1;
        currentItems = [];
    }

    // ---- Render states ----

    function renderLoading() {
        openDropdown();
        dropdown.innerHTML = `
            <div class="gf-sd-state">
                <span class="gf-sd-spinner" aria-label="Loading"></span>
                <span class="gf-sd-state-text">Searching…</span>
            </div>`;
        currentItems = [];
    }

    function renderError() {
        openDropdown();
        dropdown.innerHTML = `
            <div class="gf-sd-state gf-sd-error">
                <i class="bi bi-wifi-off"></i>
                <span class="gf-sd-state-text">Unable to fetch results. Try again.</span>
            </div>`;
        currentItems = [];
    }

    function renderNoResults(q) {
        openDropdown();
        dropdown.innerHTML = `
            <div class="gf-sd-state">
                <i class="bi bi-film"></i>
                <span class="gf-sd-state-text">No movies found for "<strong>${escapeHtml(q)}</strong>"</span>
            </div>`;
        currentItems = [];
    }

    function renderSuggestions(movies, q) {
        openDropdown();

        const items = movies.map((m, i) => {
            const year     = formatYear(m.releaseDate);
            const genre    = Array.isArray(m.genres) && m.genres.length > 0 ? m.genres[0] : '';
            const runtime  = formatRuntime(m.runtime);
            const poster   = m.poster || '/images/hero-banner.png';
            const rating   = m.rating ? Number(m.rating).toFixed(1) : '';

            const meta = [year, genre, runtime].filter(Boolean).join(' · ');

            return `
                <div class="gf-sd-item" role="option" data-id="${escapeHtml(m._id)}" data-index="${i}" tabindex="-1">
                    <img class="gf-sd-poster" src="${escapeHtml(poster)}"
                         alt="${escapeHtml(m.title)}"
                         loading="lazy"
                         onerror="this.onerror=null;this.src='/images/hero-banner.png'">
                    <div class="gf-sd-info">
                        <span class="gf-sd-title">${highlight(m.title, q)}</span>
                        ${meta ? `<span class="gf-sd-meta">${escapeHtml(meta)}</span>` : ''}
                    </div>
                    ${rating ? `<span class="gf-sd-rating"><i class="bi bi-star-fill"></i>${rating}</span>` : ''}
                </div>`;
        }).join('');

        dropdown.innerHTML = items;
        currentItems = Array.from(dropdown.querySelectorAll('.gf-sd-item'));
        activeIndex = -1;

        // Bind click on each item
        currentItems.forEach(el => {
            el.addEventListener('click', () => {
                const id = el.getAttribute('data-id');
                if (id) navigateToMovie(id);
            });
        });
    }

    // ---- Navigation ----

    function navigateToMovie(id) {
        closeDropdown();
        window.location.href = `/movies/${encodeURIComponent(id)}`;
    }

    function setActive(index) {
        currentItems.forEach((el, i) => {
            el.classList.toggle('active', i === index);
        });
        if (index >= 0 && index < currentItems.length) {
            currentItems[index].scrollIntoView({ block: 'nearest' });
        }
    }

    // ---- Fetch suggestions ----

    async function fetchSuggestions(q) {
        if (abortController) {
            abortController.abort();
        }
        abortController = new AbortController();

        renderLoading();

        try {
            const url = `/api/search/suggestions?q=${encodeURIComponent(q)}&limit=8`;
            const res = await fetch(url, {
                signal:  abortController.signal,
                headers: { 'Accept': 'application/json' },
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const data = await res.json();

            if (!data.success || !data.movies || data.movies.length === 0) {
                renderNoResults(q);
            } else {
                renderSuggestions(data.movies, q);
            }
        } catch (err) {
            if (err.name === 'AbortError') return; // stale request — ignore
            console.warn('[NavSearch] fetch error:', err);
            renderError();
        }
    }

    // ---- Event: input ----

    input.addEventListener('input', () => {
        const q = input.value;
        const trimmed = q.trim();

        // Toggle clear button
        if (clearBtn) {
            clearBtn.classList.toggle('d-none', trimmed.length === 0);
        }

        if (trimmed.length < MIN_CHARS) {
            clearTimeout(debounceTimer);
            closeDropdown();
            lastQuery = '';
            return;
        }

        if (trimmed === lastQuery) return;
        lastQuery = trimmed;

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => fetchSuggestions(trimmed), DEBOUNCE_MS);
    });

    // ---- Event: keyboard navigation ----

    input.addEventListener('keydown', (e) => {
        const q = input.value.trim();

        if (e.key === 'Escape') {
            e.preventDefault();
            closeDropdown();
            input.blur();
            return;
        }

        if (e.key === 'Enter') {
            e.preventDefault();
            if (activeIndex >= 0 && activeIndex < currentItems.length) {
                const el = currentItems[activeIndex];
                const id = el.getAttribute('data-id');
                if (id) { navigateToMovie(id); return; }
            } else if (currentItems.length > 0) {
                const id = currentItems[0].getAttribute('data-id');
                if (id) { navigateToMovie(id); return; }
            }
            return;
        }

        if (dropdown.classList.contains('d-none')) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeIndex = Math.min(activeIndex + 1, currentItems.length - 1);
            setActive(activeIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeIndex = Math.max(activeIndex - 1, -1);
            setActive(activeIndex);
        }
    });

    // ---- Event: clear button ----

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            input.value = '';
            clearBtn.classList.add('d-none');
            closeDropdown();
            lastQuery = '';
            input.focus();
        });
    }

    // ---- Event: click outside & Escape ----

    document.addEventListener('click', (e) => {
        if (searchWrap && !searchWrap.contains(e.target)) {
            closeDropdown();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !dropdown.classList.contains('d-none')) {
            closeDropdown();
            input.blur();
        }
    });

    // ---- Event: focus ----
    input.addEventListener('focus', () => {
        const q = input.value.trim();
        if (q.length >= MIN_CHARS) {
            if (q !== lastQuery) {
                lastQuery = q;
                fetchSuggestions(q);
            } else if (dropdown.innerHTML.trim() !== '') {
                openDropdown();
            }
        }
    });

})();
