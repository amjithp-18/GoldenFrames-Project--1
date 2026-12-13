/**
 * ============================================================
 * GoldenFrames - Dynamic Location Selection System
 * 
 * Features:
 * - Dynamic OpenCage Geocoding search (/api/location/search?q={query})
 * - Parses data.cities with name, state, country, lat, lng fallback
 * - GPS Reverse Geolocation detection (/api/location/reverse-geocode)
 * - Session & LocalStorage synchronization (userCity, selectedCity)
 * - Keyboard navigation (Arrow keys + Enter) & smooth dropdown animations
 * - Dark luxury theme (Dark Blue #0B1A2F, Gold #D4AF37 accents)
 * ============================================================
 */

(function () {
    'use strict';

    // Popular / Other cities backup list for grid display
    const POPULAR_CITIES = [
        "Mumbai", "Delhi-NCR", "Bengaluru", "Kochi",
        "Chennai", "Hyderabad", "Kolkata", "Ahmedabad"
    ];

    const OTHER_CITIES = [
        "Agra", "Amritsar", "Aurangabad", "Bhopal", "Bhubaneswar",
        "Calicut (Kozhikode)", "Coimbatore", "Dehradun", "Goa", "Guwahati",
        "Gwalior", "Hubli", "Indore", "Jaipur", "Jalandhar",
        "Jodhpur", "Kannur", "Kanpur", "Kota", "Lucknow", "Ludhiana",
        "Madurai", "Mangalore", "Mysore", "Nagpur", "Nashik",
        "Patna", "Raipur", "Rajkot", "Ranchi", "Surat",
        "Thiruvananthapuram", "Thrissur", "Tiruchirappalli", "Udaipur",
        "Vadodara", "Varanasi", "Vijayawada", "Visakhapatnam"
    ];

    let currentSelectedCity = null;
    let modalInstance = null;
    let debounceTimer = null;
    let activeDropdownIndex = -1;
    let currentCitiesList = [];

    // DOM Elements
    let modalEl;
    let searchInput;
    let searchSpinner;
    let clearSearchBtn;
    let dropdownList;
    let detectBtn;
    let detectText;
    let detectedBadgeContainer;
    let detectedCityName;
    let detectedMeta;
    let detectedUseBtn;
    let errorTextEl;
    let otherCitiesGrid;
    let otherCitiesContainer;
    let toggleOtherBtn;
    let toggleOtherText;
    let confirmBtn;
    let navLocationBtn;
    let navSelectedCityText;
    let noResultsEl;
    let queryEchoEl;

    /**
     * Initialize DOM elements and bind events
     */
    function init() {
        modalEl = document.getElementById('gfLocationModal');
        if (!modalEl) return;

        searchInput = document.getElementById('gfLocSearchInput');
        searchSpinner = document.getElementById('gfLocSearchSpinner');
        clearSearchBtn = document.getElementById('gfLocClearSearch');
        dropdownList = document.getElementById('gfLocDropdownList');
        detectBtn = document.getElementById('gfLocDetectBtn');
        detectText = document.getElementById('gfLocDetectText');
        detectedBadgeContainer = document.getElementById('gfDetectedBadgeContainer');
        detectedCityName = document.getElementById('gfDetectedCityName');
        detectedMeta = document.getElementById('gfDetectedMeta');
        detectedUseBtn = document.getElementById('gfDetectedUseBtn');
        errorTextEl = document.getElementById('gfLocErrorText');
        otherCitiesGrid = document.getElementById('gfOtherCitiesGrid');
        otherCitiesContainer = document.getElementById('gfOtherCitiesContainer');
        toggleOtherBtn = document.getElementById('gfToggleOtherCitiesBtn');
        toggleOtherText = document.getElementById('gfToggleCitiesText');
        confirmBtn = document.getElementById('gfLocConfirmBtn');
        navLocationBtn = document.getElementById('navLocationBtn');
        navSelectedCityText = document.getElementById('navSelectedCity');
        noResultsEl = document.getElementById('gfLocNoResults');
        queryEchoEl = document.getElementById('gfSearchQueryEcho');

        // Render other cities grid
        renderOtherCitiesGrid(OTHER_CITIES);

        // Bind event listeners
        bindEvents();

        // Check stored city on load
        checkInitialCity();
    }

    /**
     * Render other cities list in grid
     */
    function renderOtherCitiesGrid(cities) {
        if (!otherCitiesGrid) return;
        otherCitiesGrid.innerHTML = cities.map(city => `
            <button type="button" class="gf-other-city-item" data-city="${escapeHtml(city)}" aria-label="Select ${escapeHtml(city)}">
                <span>${escapeHtml(city)}</span>
                <i class="bi bi-check-circle-fill item-tick"></i>
            </button>
        `).join('');
    }

    /**
     * Bind all event listeners
     */
    function bindEvents() {
        // Search Input: Debounce 280ms
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                clearTimeout(debounceTimer);
                const query = (searchInput.value || '').trim();

                // Clear button toggle
                if (clearSearchBtn) {
                    if (query.length > 0) {
                        clearSearchBtn.classList.remove('d-none');
                    } else {
                        clearSearchBtn.classList.add('d-none');
                    }
                }

                if (!query) {
                    hideDropdown();
                    filterStaticCards('');
                    return;
                }

                debounceTimer = setTimeout(() => {
                    fetchCitySuggestions(query);
                }, 280);
            });

            // Focus opens dropdown if query present
            searchInput.addEventListener('focus', () => {
                const query = (searchInput.value || '').trim();
                if (query) {
                    fetchCitySuggestions(query);
                }
            });

            // Keyboard navigation (Arrow keys, Enter, Escape)
            searchInput.addEventListener('keydown', handleKeyNavigation);
        }

        // Clear search input
        if (clearSearchBtn) {
            clearSearchBtn.addEventListener('click', () => {
                if (searchInput) {
                    searchInput.value = '';
                    clearSearchBtn.classList.add('d-none');
                    hideDropdown();
                    filterStaticCards('');
                    searchInput.focus();
                }
            });
        }

        // Click outside search wrapper closes dropdown
        document.addEventListener('click', (e) => {
            const wrapper = document.querySelector('.gf-loc-search-wrapper');
            if (wrapper && !wrapper.contains(e.target)) {
                hideDropdown();
            }
        });

        // Detect Location Button Click (GPS)
        if (detectBtn) {
            detectBtn.addEventListener('click', handleDetectLocation);
        }

        // Detected Badge "Select This" button
        if (detectedUseBtn) {
            detectedUseBtn.addEventListener('click', () => {
                if (currentSelectedCity) {
                    saveCityAndClose(currentSelectedCity);
                }
            });
        }

        // City Card / Other City Click inside modal
        modalEl.addEventListener('click', (e) => {
            const card = e.target.closest('.gf-city-card, .gf-other-city-item');
            if (card && card.dataset.city) {
                const city = card.dataset.city;
                selectCity(city);
            }
        });

        // Double click city card for quick select & close
        modalEl.addEventListener('dblclick', (e) => {
            const card = e.target.closest('.gf-city-card, .gf-other-city-item');
            if (card && card.dataset.city) {
                const city = card.dataset.city;
                selectCity(city);
                saveCityAndClose(city);
            }
        });

        // Toggle other cities expansion
        if (toggleOtherBtn) {
            toggleOtherBtn.addEventListener('click', toggleOtherCitiesExpand);
        }

        // Confirm Location Button
        if (confirmBtn) {
            confirmBtn.addEventListener('click', () => {
                if (currentSelectedCity) {
                    saveCityAndClose(currentSelectedCity);
                }
            });
        }

        // Navbar Location Button Click
        if (navLocationBtn) {
            navLocationBtn.addEventListener('click', openModal);
        }

        // Modal hidden reset
        modalEl.addEventListener('hidden.bs.modal', () => {
            if (searchInput) {
                searchInput.value = '';
                if (clearSearchBtn) clearSearchBtn.classList.add('d-none');
            }
            hideDropdown();
            hideError();
            filterStaticCards('');
        });
    }

    /**
     * Handle keyboard navigation in search input
     */
    function handleKeyNavigation(e) {
        if (!dropdownList || dropdownList.classList.contains('d-none')) return;

        const items = dropdownList.querySelectorAll('.gf-loc-dropdown-item');
        if (items.length === 0) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeDropdownIndex = (activeDropdownIndex + 1) % items.length;
            highlightDropdownItem(items);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeDropdownIndex = (activeDropdownIndex - 1 + items.length) % items.length;
            highlightDropdownItem(items);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeDropdownIndex >= 0 && activeDropdownIndex < items.length) {
                items[activeDropdownIndex].click();
            } else if (items.length > 0) {
                items[0].click();
            }
        } else if (e.key === 'Escape') {
            hideDropdown();
        }
    }

    /**
     * Highlight active keyboard dropdown item
     */
    function highlightDropdownItem(items) {
        items.forEach((item, idx) => {
            if (idx === activeDropdownIndex) {
                item.classList.add('active');
                item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            } else {
                item.classList.remove('active');
            }
        });
    }

    /**
     * Fetch city suggestions from backend API: GET /api/location/search?q={query}
     */
    async function fetchCitySuggestions(query) {
        hideError();
        showSpinner();
        activeDropdownIndex = -1;

        try {
            const url = `/api/location/search?q=${encodeURIComponent(query)}`;
            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`Location search failed with status: ${response.status}`);
            }

            const data = await response.json();

            // Debug logging as required
            console.log("API Response:", data);

            hideSpinner();

            // Map data.cities (and safeguard against data.results)
            const cities = (data && data.success && Array.isArray(data.cities)) 
                ? data.cities 
                : (data && Array.isArray(data.results) ? data.results : []);

            currentCitiesList = cities;
            renderDropdownResults(cities, query);
            filterStaticCards(query);

        } catch (error) {
            hideSpinner();
            console.error('Location search error:', error);
            showError('Unable to fetch locations. Please try again.');
        }
    }

    /**
     * Render suggestions dropdown list
     */
    function renderDropdownResults(cities, query) {
        if (!dropdownList) return;

        if (!cities || cities.length === 0) {
            dropdownList.innerHTML = `
                <div class="gf-loc-dropdown-empty" role="option">
                    <i class="bi bi-geo-slash text-gold-subtle" style="font-size: 16px;"></i>
                    <span style="font-size: 13px; color: var(--gf-text-muted);">No matching cities found</span>
                </div>
            `;
            dropdownList.classList.remove('d-none');
            if (searchInput) searchInput.setAttribute('aria-expanded', 'true');
            return;
        }

        // Render city results with City, State, Country
        const itemsHtml = cities.slice(0, 10).map((item, index) => {
            const cityName = item.name || item.city || '';
            const stateName = item.state || '';
            const countryName = item.country || 'India';
            const locationSubtitle = [stateName, countryName].filter(Boolean).join(', ');

            return `
                <div class="gf-loc-dropdown-item" 
                     data-city="${escapeHtml(cityName)}" 
                     data-state="${escapeHtml(stateName)}"
                     data-country="${escapeHtml(countryName)}"
                     data-lat="${item.lat || ''}"
                     data-lng="${item.lng || ''}"
                     role="option" 
                     tabindex="0"
                     id="gf-loc-opt-${index}">
                    <div class="gf-loc-dropdown-info">
                        <span class="gf-loc-dropdown-city">
                            <i class="bi bi-geo-alt-fill text-gold" style="color: var(--gf-gold-bright); font-size: 13px;"></i>
                            <strong>${escapeHtml(cityName)}</strong>
                            ${stateName ? `<span class="gf-loc-inline-state">, ${escapeHtml(stateName)}</span>` : ''}
                        </span>
                        <span class="gf-loc-dropdown-meta">
                            ${escapeHtml(locationSubtitle)}
                        </span>
                    </div>
                    <span class="gf-loc-dropdown-action">Select <i class="bi bi-arrow-right-short"></i></span>
                </div>
            `;
        }).join('');

        dropdownList.innerHTML = itemsHtml;
        dropdownList.classList.remove('d-none');
        if (searchInput) searchInput.setAttribute('aria-expanded', 'true');

        // Dropdown item click handlers
        dropdownList.querySelectorAll('.gf-loc-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const city = item.dataset.city;
                const state = item.dataset.state;
                const lat = item.dataset.lat;
                const lng = item.dataset.lng;

                if (city) {
                    selectCity(city);
                    saveCityAndClose(city, { state, lat, lng });
                }
            });

            item.addEventListener('mouseenter', () => {
                dropdownList.querySelectorAll('.gf-loc-dropdown-item').forEach(el => el.classList.remove('active'));
                item.classList.add('active');
            });
        });
    }

    /**
     * Filter static cards and show/hide no results banner
     */
    function filterStaticCards(query) {
        const q = (query || '').trim().toLowerCase();
        let matches = 0;

        // Popular cities
        const popCards = modalEl.querySelectorAll('.gf-city-card');
        let popVisible = 0;
        popCards.forEach(card => {
            const name = (card.dataset.city || '').toLowerCase();
            if (!q || name.includes(q)) {
                card.style.display = 'flex';
                popVisible++;
                matches++;
            } else {
                card.style.display = 'none';
            }
        });

        const popSection = document.getElementById('gfPopularCitiesSection');
        if (popSection) {
            popSection.style.display = popVisible > 0 ? 'block' : 'none';
        }

        // Other cities
        const otherCards = modalEl.querySelectorAll('.gf-other-city-item');
        let otherVisible = 0;
        otherCards.forEach(card => {
            const name = (card.dataset.city || '').toLowerCase();
            if (!q || name.includes(q)) {
                card.style.display = 'flex';
                otherVisible++;
                matches++;
            } else {
                card.style.display = 'none';
            }
        });

        const otherSection = document.getElementById('gfOtherCitiesSection');
        if (otherSection) {
            otherSection.style.display = otherVisible > 0 ? 'block' : 'none';
        }

        // No results state
        if (noResultsEl) {
            if (q && matches === 0 && currentCitiesList.length === 0) {
                noResultsEl.classList.remove('d-none');
                if (queryEchoEl) queryEchoEl.textContent = query;
            } else {
                noResultsEl.classList.add('d-none');
            }
        }
    }

    /**
     * Handle Detect My Location (GPS)
     */
    function handleDetectLocation() {
        hideError();

        if (!navigator.geolocation) {
            showError('Geolocation is not supported by your browser.');
            return;
        }

        // Loading state
        detectBtn.classList.add('gf-loc-detecting');
        detectBtn.disabled = true;
        if (detectText) detectText.textContent = 'Detecting location...';

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;

                try {
                    const response = await fetch(`/api/location/reverse-geocode?lat=${lat}&lng=${lng}`);
                    const data = await response.json();

                    if (data && data.success && data.city) {
                        const detectedCity = data.city;
                        const detectedState = data.state || '';
                        const detectedCountry = data.country || 'India';

                        // Display green detected badge
                        showDetectedBadge(detectedCity, detectedState, detectedCountry);

                        // Select and highlight city
                        selectCity(detectedCity);
                    } else {
                        showError('Location detected, but unable to resolve city name.');
                    }
                } catch (error) {
                    console.error('Reverse geocode error:', error);
                    showError('Unable to detect location. Please search manually.');
                } finally {
                    resetDetectBtn();
                }
            },
            (err) => {
                console.warn('Geolocation error:', err);
                resetDetectBtn();
                if (err.code === err.PERMISSION_DENIED) {
                    showError('Location permission was denied. Please search your city manually.');
                } else if (err.code === err.TIMEOUT) {
                    showError('Location request timed out. Please search manually.');
                } else {
                    showError('Unable to detect location. Please search manually.');
                }
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 60000
            }
        );
    }

    function resetDetectBtn() {
        if (detectBtn) {
            detectBtn.classList.remove('gf-loc-detecting');
            detectBtn.disabled = false;
        }
        if (detectText) {
            detectText.textContent = 'Detect My Location';
        }
    }

    /**
     * Show detected location badge (green highlight)
     */
    function showDetectedBadge(city, state, country) {
        if (!detectedBadgeContainer) return;
        if (detectedCityName) detectedCityName.textContent = city;
        if (detectedMeta) {
            detectedMeta.textContent = `(${[state, country].filter(Boolean).join(', ')})`;
        }
        detectedBadgeContainer.classList.remove('d-none');
    }

    /**
     * Select City in UI
     */
    function selectCity(city) {
        currentSelectedCity = city;
        highlightCityCards(city);

        if (confirmBtn) {
            confirmBtn.disabled = false;
        }
    }

    /**
     * Highlight active city cards
     */
    function highlightCityCards(city) {
        const cLower = (city || '').toLowerCase();

        // Popular cards
        modalEl.querySelectorAll('.gf-city-card').forEach(card => {
            if ((card.dataset.city || '').toLowerCase() === cLower) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });

        // Other cities
        let foundInOther = false;
        modalEl.querySelectorAll('.gf-other-city-item').forEach(card => {
            if ((card.dataset.city || '').toLowerCase() === cLower) {
                card.classList.add('selected');
                foundInOther = true;
            } else {
                card.classList.remove('selected');
            }
        });

        if (foundInOther && otherCitiesContainer && !otherCitiesContainer.classList.contains('expanded')) {
            toggleOtherCitiesExpand();
        }
    }

    /**
     * Save city to backend session + localStorage, update navbar, close modal
     */
    async function saveCityAndClose(city, meta = {}) {
        try {
            // Save to localStorage
            localStorage.setItem('userCity', city);
            localStorage.setItem('selectedCity', city);
            if (meta.state) localStorage.setItem('userState', meta.state);
            if (meta.lat && meta.lng) {
                localStorage.setItem('userCoords', JSON.stringify({ lat: meta.lat, lng: meta.lng }));
            }

            // Update Navbar UI
            updateNavbarCity(city);

            // Call Backend API: POST /api/location/set-city
            fetch('/api/location/set-city', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    city: city,
                    state: meta.state || '',
                    lat: meta.lat || null,
                    lng: meta.lng || null
                })
            }).catch(err => console.warn('Session set-city sync failed:', err));

            // Dispatch global event for other components to react
            window.dispatchEvent(new CustomEvent('gf:cityChanged', {
                detail: { city, ...meta }
            }));

            // Close modal
            closeModal();
        } catch (e) {
            console.error('Error saving city:', e);
            closeModal();
        }
    }

    /**
     * Update Navbar City Display
     */
    function updateNavbarCity(city) {
        if (navSelectedCityText) {
            navSelectedCityText.textContent = city;
            navSelectedCityText.setAttribute('title', `Selected City: ${city}`);
        }
    }

    /**
     * Check initial city on page load
     */
    function checkInitialCity() {
        const storedCity = localStorage.getItem('userCity') || localStorage.getItem('selectedCity');
        if (storedCity) {
            currentSelectedCity = storedCity;
            updateNavbarCity(storedCity);
            highlightCityCards(storedCity);
        } else {
            // If no city in localStorage: automatically show modal
            setTimeout(() => {
                openModal();
            }, 450);
        }
    }

    /**
     * Open Modal
     */
    function openModal() {
        if (!modalEl) return;
        if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
            modalInstance = bootstrap.Modal.getOrCreateInstance(modalEl);
            modalInstance.show();
        } else {
            modalEl.classList.add('show');
            modalEl.style.display = 'block';
            document.body.classList.add('modal-open');
        }

        if (currentSelectedCity) {
            highlightCityCards(currentSelectedCity);
        }
    }

    /**
     * Close Modal
     */
    function closeModal() {
        if (modalInstance) {
            modalInstance.hide();
        } else if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
            const inst = bootstrap.Modal.getInstance(modalEl);
            if (inst) inst.hide();
        } else {
            modalEl.classList.remove('show');
            modalEl.style.display = 'none';
            document.body.classList.remove('modal-open');
        }
    }

    /**
     * Toggle other cities expansion
     */
    function toggleOtherCitiesExpand() {
        if (!otherCitiesContainer || !toggleOtherBtn) return;
        const isExpanded = otherCitiesContainer.classList.toggle('expanded');
        toggleOtherBtn.classList.toggle('active', isExpanded);

        if (toggleOtherText) {
            toggleOtherText.textContent = isExpanded ? 'View Fewer Cities' : 'View More Cities';
        }
    }

    function showSpinner() {
        if (searchSpinner) searchSpinner.classList.remove('d-none');
    }

    function hideSpinner() {
        if (searchSpinner) searchSpinner.classList.add('d-none');
    }

    function hideDropdown() {
        if (dropdownList) {
            dropdownList.classList.add('d-none');
            dropdownList.innerHTML = '';
        }
        activeDropdownIndex = -1;
        if (searchInput) searchInput.setAttribute('aria-expanded', 'false');
    }

    function showError(msg) {
        if (!errorTextEl) return;
        errorTextEl.textContent = msg;
        errorTextEl.classList.remove('d-none');
    }

    function hideError() {
        if (!errorTextEl) return;
        errorTextEl.textContent = '';
        errorTextEl.classList.add('d-none');
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Expose global helper
    window.GoldenFramesLocation = {
        openModal: openModal,
        closeModal: closeModal,
        getCity: () => currentSelectedCity || localStorage.getItem('userCity') || localStorage.getItem('selectedCity'),
        setCity: (city, meta) => {
            selectCity(city);
            saveCityAndClose(city, meta);
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
