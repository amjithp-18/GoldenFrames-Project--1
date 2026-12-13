/**
 * home.js – GoldenFrames Home Page
 * Handles: navbar scroll effect, horizontal scroll buttons, hamburger menu
 */
(function () {
    'use strict';

    /* ── Navbar scroll shadow ── */
    const navbar = document.getElementById('gf-navbar');
    const onScroll = () => {
        navbar.classList.toggle('scrolled', window.scrollY > 60);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    /* ── Horizontal scroll – Now Showing (Movies Container) ── */
    const moviesContainer = document.getElementById('moviesContainer');
    document.getElementById('movies-scroll-prev')?.addEventListener('click', () => {
        moviesContainer?.scrollBy({ left: -320, behavior: 'smooth' });
    });
    document.getElementById('movies-scroll-next')?.addEventListener('click', () => {
        moviesContainer?.scrollBy({ left: 320, behavior: 'smooth' });
    });

    /* ── Horizontal scroll – Exclusive Offers Container ── */
    const offersContainer = document.getElementById('offersContainer');
    document.getElementById('offers-scroll-prev')?.addEventListener('click', () => {
        const scrollAmount = offersContainer?.clientWidth || 400;
        offersContainer?.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
    });
    document.getElementById('offers-scroll-next')?.addEventListener('click', () => {
        const scrollAmount = offersContainer?.clientWidth || 400;
        offersContainer?.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    });

    /* ── Hamburger toggle ── */
    const hamburger = document.getElementById('gf-hamburger');
    const navLinks  = document.getElementById('gf-nav-links');
    hamburger?.addEventListener('click', () => {
        const open = hamburger.getAttribute('aria-expanded') === 'true';
        hamburger.setAttribute('aria-expanded', String(!open));
        navLinks.classList.toggle('mobile-open', !open);
    });

    /* ── Active nav link on scroll ── */
    const sections = document.querySelectorAll('section[id]');
    const navItems = document.querySelectorAll('.gf-nav-link[href^="#"]');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                navItems.forEach(a => {
                    a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id);
                });
            }
        });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(s => observer.observe(s));

    /* ── Filter search ── */
    document.getElementById('filter-search-btn')?.addEventListener('click', () => {
        const movie  = document.getElementById('filter-movie')?.value.trim();
        const date   = document.getElementById('filter-date')?.value;
        const time   = document.getElementById('filter-time')?.value;
        const genre  = document.getElementById('filter-genre')?.value;
        // Real implementation: build query params and navigate
        console.log('Search:', { movie, date, time, genre });
    });

    /* ── Fade-in on scroll (Intersection Observer) ── */
    const fadeEls = document.querySelectorAll(
        '.gf-movie-card, .gf-showing-card, .gf-feature-item, .gf-location-card, .gf-coming-card'
    );
    const fadeObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.transform = entry.target.style.transform?.replace('translateY(20px)', '') || '';
                fadeObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12 });

    fadeEls.forEach(el => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
        el.style.transform = 'translateY(20px)';
        fadeObserver.observe(el);
    });

    /* ── Utility: Escape HTML ── */
    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /* ─────────────────────────────────────────────────────────────
       FEATURED MOVIES CAROUSEL
       Rotates eligible movies from MongoDB every ~6 seconds,
       supports Prev/Next controls, indicators, keyboard navigation,
       accessible ARIA live regions, pause on hover/focus, and
       freshness polling.
    ───────────────────────────────────────────────────────────── */
    function initFeaturedCarousel() {
        const heroEl = document.getElementById('hero');
        if (!heroEl) return;

        // Core DOM references
        const bg1 = document.getElementById('hero-bg-1');
        const bg2 = document.getElementById('hero-bg-2');
        const contentInner = document.getElementById('hero-content-inner');
        const titleEl = document.getElementById('hero-movie-title');
        const ratingValEl = document.getElementById('hero-rating-val');
        const genreEl = document.getElementById('hero-movie-genre');
        const runtimeEl = document.getElementById('hero-movie-runtime');
        const runtimeDot = document.querySelector('.gf-hero-runtime-dot');
        const descEl = document.getElementById('hero-movie-desc');
        const bookBtn = document.getElementById('hero-book-btn');
        const trailerBtn = document.getElementById('hero-trailer-btn');
        const badgeText = document.getElementById('hero-badge-text');

        // Poster card references
        const cardEl = document.getElementById('hero-movie-card');
        const cardImg = document.getElementById('hero-card-img');
        const cardTitle = document.getElementById('hero-card-title');
        const cardRating = document.getElementById('hero-card-rating');
        const cardGenre = document.getElementById('hero-card-genre');

        // Nav & Indicator references
        const navControls = document.getElementById('hero-nav-controls');
        const prevBtn = document.getElementById('hero-prev-btn');
        const nextBtn = document.getElementById('hero-next-btn');
        const indicatorsCon = document.getElementById('hero-indicators');
        const emptyState = document.getElementById('hero-empty-state');
        const liveRegion = document.getElementById('hero-sr-announcer');

        // Trailer Modal
        const trailerModalEl = document.getElementById('trailerModal');
        const trailerIframe = document.getElementById('trailerModalIframe');
        const trailerTitle = document.getElementById('trailerModalTitle');
        let bsTrailerModal = null;
        if (trailerModalEl && window.bootstrap && window.bootstrap.Modal) {
            bsTrailerModal = new bootstrap.Modal(trailerModalEl);
            trailerModalEl.addEventListener('hidden.bs.modal', () => {
                if (trailerIframe) trailerIframe.src = '';
            });
        }

        // Local fallback image to prevent broken-image icons
        const FALLBACK_POSTER = '/images/hero-banner.png';

        // Carousel State
        let movies = [];
        let currentIndex = 0;
        let rotateTimer = null;
        let isPaused = false;
        let activeBgLayer = 1; // alternating between layer 1 and layer 2
        const ROTATE_INTERVAL = 6000; // 6 seconds

        // Respect reduced motion preference
        const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        function formatRuntime(mins) {
            if (!mins || mins <= 0) return '';
            const h = Math.floor(mins / 60);
            const m = mins % 60;
            return h > 0 ? `${h}h ${m > 0 ? m + 'm' : ''}` : `${m}m`;
        }

        function extractYouTubeId(url) {
            if (!url) return null;
            const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
            const match = url.match(regExp);
            return (match && match[2].length === 11) ? match[2] : null;
        }

        // Render dot indicators
        function renderIndicators() {
            if (!indicatorsCon) return;
            indicatorsCon.innerHTML = '';
            if (movies.length <= 1) {
                indicatorsCon.style.display = 'none';
                return;
            }
            indicatorsCon.style.display = 'flex';

            movies.forEach((m, idx) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = `gf-hero-dot ${idx === currentIndex ? 'active' : ''}`;
                dot.setAttribute('role', 'tab');
                dot.setAttribute('aria-selected', idx === currentIndex ? 'true' : 'false');
                dot.setAttribute('aria-label', `Slide ${idx + 1}: ${m.title}`);
                dot.addEventListener('click', () => {
                    goToSlide(idx);
                });
                indicatorsCon.appendChild(dot);
            });
        }

        function updateIndicators() {
            if (!indicatorsCon) return;
            const dots = indicatorsCon.querySelectorAll('.gf-hero-dot');
            dots.forEach((dot, idx) => {
                const isActive = idx === currentIndex;
                dot.classList.toggle('active', isActive);
                dot.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
        }

        // Display movie at currentIndex
        function displayMovie(index, isInitial = false) {
            if (!movies || movies.length === 0) {
                showEmptyState();
                return;
            }

            hideEmptyState();

            const movie = movies[index];
            if (!movie) return;

            // Announce to screen reader
            if (liveRegion) {
                liveRegion.textContent = `Slide ${index + 1} of ${movies.length}: ${movie.title}`;
            }

            // Crossfade backdrop images
            const backdropUrl = movie.backdrop || movie.poster || FALLBACK_POSTER;
            const nextBg = activeBgLayer === 1 ? bg2 : bg1;
            const currentBg = activeBgLayer === 1 ? bg1 : bg2;

            if (nextBg) {
                const img = new Image();
                img.onload = () => {
                    nextBg.style.backgroundImage = `url('${backdropUrl}')`;
                    nextBg.classList.add('active');
                    if (!prefersReducedMotion) nextBg.classList.add('zoom');
                    if (currentBg) currentBg.classList.remove('active', 'zoom');
                    activeBgLayer = activeBgLayer === 1 ? 2 : 1;
                };
                img.onerror = () => {
                    nextBg.style.backgroundImage = `url('${FALLBACK_POSTER}')`;
                    nextBg.classList.add('active');
                    if (currentBg) currentBg.classList.remove('active', 'zoom');
                    activeBgLayer = activeBgLayer === 1 ? 2 : 1;
                };
                img.src = backdropUrl;
            }

            // Smooth transition animation
            if (!isInitial && contentInner && !prefersReducedMotion) {
                contentInner.classList.add('switching');
                if (cardImg) cardImg.classList.add('fade-out');
            }

            setTimeout(() => {
                // Update badge based on schema properties
                if (badgeText) {
                    if (movie.isFeatured) {
                        badgeText.textContent = 'Featured Film';
                    } else if (movie.isTrending) {
                        badgeText.textContent = 'Trending Now';
                    } else {
                        badgeText.textContent = 'Featured Film';
                    }
                }

                // Update Title
                if (titleEl) {
                    titleEl.innerHTML = `<span class="gf-hero-title-main">${escapeHtml(movie.title)}</span>`;
                }

                // Rating
                const rating = movie.rating ? Number(movie.rating).toFixed(1) : 'NR';
                if (ratingValEl) ratingValEl.textContent = rating;

                // Genre
                const genreText = Array.isArray(movie.genres) && movie.genres.length > 0
                    ? movie.genres.slice(0, 3).join(', ')
                    : 'Cinema Experience';
                if (genreEl) genreEl.textContent = genreText;

                // Runtime
                const runtimeText = formatRuntime(movie.runtime);
                if (runtimeEl && runtimeDot) {
                    if (runtimeText) {
                        runtimeEl.textContent = runtimeText;
                        runtimeEl.classList.remove('d-none');
                        runtimeDot.classList.remove('d-none');
                    } else {
                        runtimeEl.classList.add('d-none');
                        runtimeDot.classList.add('d-none');
                    }
                }

                // Description
                if (descEl) {
                    descEl.textContent = movie.overview || 'Redefine your movie nights with 4K Dolby Atmos, velvet recliner seating, and the gold standard of cinematic luxury at GoldenFrames.';
                }

                // Synchronize Book Tickets CTA to active movie
                if (bookBtn) {
                    bookBtn.href = `/movies/${encodeURIComponent(movie._id)}`;
                    bookBtn.setAttribute('aria-label', `Book tickets for ${movie.title}`);
                }

                // Synchronize Watch Trailer CTA
                if (trailerBtn) {
                    const ytId = extractYouTubeId(movie.trailerUrl);
                    if (ytId && bsTrailerModal) {
                        trailerBtn.removeAttribute('target');
                        trailerBtn.href = '#';
                        trailerBtn.onclick = (e) => {
                            e.preventDefault();
                            if (trailerTitle) trailerTitle.textContent = `${movie.title} – Official Trailer`;
                            if (trailerIframe) trailerIframe.src = `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`;
                            bsTrailerModal.show();
                        };
                    } else if (movie.trailerUrl) {
                        trailerBtn.onclick = null;
                        trailerBtn.href = movie.trailerUrl;
                        trailerBtn.target = '_blank';
                        trailerBtn.rel = 'noopener noreferrer';
                    } else {
                        // Deterministic fallback to search trailer
                        trailerBtn.onclick = null;
                        trailerBtn.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(movie.title + ' official trailer')}`;
                        trailerBtn.target = '_blank';
                        trailerBtn.rel = 'noopener noreferrer';
                    }
                }

                // Poster Card synchronized details
                const posterUrl = movie.poster || FALLBACK_POSTER;
                if (cardImg) {
                    cardImg.onerror = function () {
                        this.onerror = null;
                        this.src = FALLBACK_POSTER;
                    };
                    cardImg.src = posterUrl;
                    cardImg.alt = `${movie.title} poster`;
                }
                if (cardTitle) cardTitle.textContent = movie.title;
                if (cardRating) cardRating.textContent = rating;
                if (cardGenre) {
                    cardGenre.textContent = Array.isArray(movie.genres) && movie.genres.length > 0
                        ? movie.genres[0]
                        : 'Cinema';
                }

                // Card click redirects to movie booking flow
                if (cardEl) {
                    cardEl.onclick = () => {
                        window.location.href = `/movies/${encodeURIComponent(movie._id)}`;
                    };
                    cardEl.onkeydown = (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            window.location.href = `/movies/${encodeURIComponent(movie._id)}`;
                        }
                    };
                }

                // Complete transition
                if (contentInner) contentInner.classList.remove('switching');
                if (cardImg) cardImg.classList.remove('fade-out');

                updateIndicators();
            }, isInitial ? 0 : 250);
        }

        function showEmptyState() {
            if (emptyState) emptyState.classList.remove('d-none');
            const heroContent = document.getElementById('hero-content');
            if (heroContent) heroContent.style.display = 'none';
            if (cardEl) cardEl.style.display = 'none';
            if (navControls) navControls.style.display = 'none';
            if (indicatorsCon) indicatorsCon.style.display = 'none';
            stopAutoRotation();
        }

        function hideEmptyState() {
            if (emptyState) emptyState.classList.add('d-none');
            const heroContent = document.getElementById('hero-content');
            if (heroContent) heroContent.style.display = '';
            if (cardEl) cardEl.style.display = '';
            if (navControls) navControls.style.display = movies.length > 1 ? 'flex' : 'none';
            if (indicatorsCon) indicatorsCon.style.display = movies.length > 1 ? 'flex' : 'none';
        }

        function goToSlide(newIndex) {
            if (movies.length === 0) return;
            currentIndex = (newIndex + movies.length) % movies.length;
            displayMovie(currentIndex);
            restartAutoRotation();
        }

        function nextSlide() {
            goToSlide(currentIndex + 1);
        }

        function prevSlide() {
            goToSlide(currentIndex - 1);
        }

        function startAutoRotation() {
            stopAutoRotation();
            if (prefersReducedMotion || movies.length <= 1) return;
            rotateTimer = setInterval(() => {
                if (!isPaused) {
                    nextSlide();
                }
            }, ROTATE_INTERVAL);
        }

        function stopAutoRotation() {
            if (rotateTimer) {
                clearInterval(rotateTimer);
                rotateTimer = null;
            }
        }

        function restartAutoRotation() {
            stopAutoRotation();
            startAutoRotation();
        }

        // Navigation button listeners
        if (prevBtn) {
            prevBtn.addEventListener('click', (e) => {
                e.preventDefault();
                prevSlide();
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', (e) => {
                e.preventDefault();
                nextSlide();
            });
        }

        // Interaction Pausing: mouse hover, keyboard focus, and touch
        heroEl.addEventListener('mouseenter', () => { isPaused = true; });
        heroEl.addEventListener('mouseleave', () => { isPaused = false; });
        heroEl.addEventListener('focusin', () => { isPaused = true; });
        heroEl.addEventListener('focusout', () => { isPaused = false; });
        heroEl.addEventListener('touchstart', () => { isPaused = true; }, { passive: true });
        heroEl.addEventListener('touchend', () => { isPaused = false; }, { passive: true });

        // Keyboard navigation (ArrowLeft & ArrowRight)
        heroEl.addEventListener('keydown', (e) => {
            if (movies.length <= 1) return;
            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                prevSlide();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                nextSlide();
            }
        });

        // Freshness & Backend synchronization
        async function fetchFeaturedMovies() {
            try {
                const res = await fetch('/api/movies/featured', { cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP error ${res.status}`);
                const data = await res.json();
                if (!data.success || !Array.isArray(data.movies)) {
                    throw new Error('Invalid response format');
                }

                handleUpdatedMovies(data.movies);
            } catch (err) {
                console.error('Failed to fetch featured movies:', err);
                if (movies.length === 0) {
                    showEmptyState();
                }
            }
        }

        function handleUpdatedMovies(newMovies) {
            if (!newMovies || newMovies.length === 0) {
                movies = [];
                showEmptyState();
                return;
            }

            const currentMovieId = movies[currentIndex]?._id;
            movies = newMovies;

            // Update nav controls visibility
            if (navControls) navControls.style.display = movies.length > 1 ? 'flex' : 'none';

            // Check if current movie is still valid in the refreshed list
            let newIndex = 0;
            if (currentMovieId) {
                const foundIndex = movies.findIndex(m => m._id === currentMovieId);
                if (foundIndex !== -1) {
                    newIndex = foundIndex;
                }
            }

            const isFirstLoad = !rotateTimer && currentIndex === 0;
            currentIndex = newIndex;
            renderIndicators();
            displayMovie(currentIndex, isFirstLoad);
            startAutoRotation();
        }

        // Hydrate immediately from server-rendered FIFO hero movies if available
        if (Array.isArray(window.__INITIAL_HERO_MOVIES__) && window.__INITIAL_HERO_MOVIES__.length > 0) {
            handleUpdatedMovies(window.__INITIAL_HERO_MOVIES__);
        } else {
            fetchFeaturedMovies();
        }

        // Freshness polling every 60 seconds
        setInterval(fetchFeaturedMovies, 60000);

        // Refresh when tab becomes active again
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                fetchFeaturedMovies();
            }
        });
    }

    // Initialize carousel on home page
    initFeaturedCarousel();

})();
