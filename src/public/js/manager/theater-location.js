
//  * GoldenFrames - Theater Location Geocoding Interaction Controller



(function () {
  'use strict';

  function initTheaterLocation(formOrContainer, initialData) {
    const container = typeof formOrContainer === 'string'
      ? document.querySelector(formOrContainer)
      : formOrContainer;

    if (!container) return null;

    // Element references within the container
    const searchInput = container.querySelector('.theater-loc-search-input');
    const searchSpinner = container.querySelector('.theater-loc-spinner');
    const clearBtn = container.querySelector('.theater-loc-clear-btn');
    const dropdown = container.querySelector('.theater-loc-dropdown');
    const selectedCard = container.querySelector('.theater-selected-loc-card');
    const selectedTitle = container.querySelector('.theater-selected-title');
    const selectedSubtitle = container.querySelector('.theater-selected-subtitle');
    const selectedCoords = container.querySelector('.theater-selected-coords');
    const changeBtn = container.querySelector('.theater-loc-change-btn');
    const errorLocation = container.querySelector('#error-location');

    // Auto-filled form inputs
    const stateInput = container.querySelector('[name="state"]');
    const cityInput = container.querySelector('[name="city"]');
    const districtInput = container.querySelector('[name="district"]');
    const pincodeInput = container.querySelector('[name="pincode"]');
    const latInput = container.querySelector('[name="latitude"]');
    const lngInput = container.querySelector('[name="longitude"]');

    let debounceTimer = null;
    let abortController = null;
    let activeItemIndex = -1;
    let currentResults = [];
    let selectedLocation = null;

    // Pre-populate if initialData exists (e.g. on Edit Theater)
    if (initialData && (initialData.latitude || initialData.lat) && (initialData.longitude || initialData.lng)) {
      selectedLocation = {
        city: initialData.city || '',
        district: initialData.district || '',
        state: initialData.state || '',
        country: initialData.country || 'India',
        pincode: initialData.pincode || '',
        latitude: Number(initialData.latitude || initialData.lat),
        longitude: Number(initialData.longitude || initialData.lng),
        formattedAddress: initialData.formattedAddress || `${initialData.city || ''}, ${initialData.state || ''}`
      };
      applyLocationToUI(selectedLocation, false);
    }

    // Bind Search Input Events
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const query = (searchInput.value || '').trim();

        if (clearBtn) {
          clearBtn.classList.toggle('d-none', query.length === 0);
        }

        if (!query) {
          hideDropdown();
          return;
        }

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          performSearch(query);
        }, 320);
      });

      searchInput.addEventListener('focus', () => {
        const query = (searchInput.value || '').trim();
        if (query && currentResults.length > 0) {
          renderDropdown(currentResults);
        }
      });

      searchInput.addEventListener('keydown', handleKeyNavigation);
    }

    // Clear Button
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (searchInput) {
          searchInput.value = '';
          clearBtn.classList.add('d-none');
          hideDropdown();
          searchInput.focus();
        }
      });
    }

    // Change Selected Location Button
    if (changeBtn) {
      changeBtn.addEventListener('click', () => {
        if (selectedCard) selectedCard.classList.add('d-none');
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        if (clearBtn) clearBtn.classList.add('d-none');
      });
    }

    // Click outside closes dropdown
    document.addEventListener('click', (e) => {
      if (!container.contains(e.target)) {
        hideDropdown();
      }
    });

    /**
     * Perform API search with AbortController
     */
    async function performSearch(query) {
      if (abortController) {
        abortController.abort();
      }
      abortController = new AbortController();

      showSpinner();
      hideLocationError();
      activeItemIndex = -1;

      try {
        const response = await fetch(`/api/location/search?q=${encodeURIComponent(query)}`, {
          signal: abortController.signal,
          headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
          throw new Error(`Location search returned ${response.status}`);
        }

        const data = await response.json();
        hideSpinner();

        // Support data.cities normalized array
        const cities = (data && data.success && Array.isArray(data.cities))
          ? data.cities
          : (data && Array.isArray(data.results) ? data.results : []);

        currentResults = cities;
        renderDropdown(cities, query);

      } catch (err) {
        if (err.name === 'AbortError') return; // Ignore aborted requests
        hideSpinner();
        console.error('[TheaterLocation] Search error:', err);
        renderError('Unable to search locations. Please check connection and try again.');
      }
    }

    /**
     * Render suggestions dropdown
     */
    function renderDropdown(items, query) {
      if (!dropdown) return;

      if (!items || items.length === 0) {
        dropdown.innerHTML = `
          <div class="theater-loc-empty">
            <i class="fa-solid fa-location-dot text-muted"></i>
            <span>No locations found matching "<strong>${escapeHtml(query || '')}</strong>"</span>
          </div>
        `;
        dropdown.classList.remove('d-none');
        return;
      }

      dropdown.innerHTML = items.slice(0, 8).map((item, idx) => {
        const cityName = item.city || item.name || '';
        const stateName = item.state || '';
        const districtName = item.district || '';
        const countryName = item.country || 'India';
        const pincode = item.pincode ? ` • ${item.pincode}` : '';
        const lat = item.latitude || item.lat;
        const lng = item.longitude || item.lng;

        const mainTitle = item.name ? item.name : cityName;
        const subMeta = [districtName, stateName, countryName].filter(Boolean).join(', ') + pincode;

        return `
          <div class="theater-loc-item" data-index="${idx}" role="option" tabindex="0">
            <div class="theater-loc-info">
              <span class="theater-loc-title">
                <i class="fa-solid fa-location-dot"></i>
                <strong>${escapeHtml(mainTitle)}</strong>
                ${stateName && mainTitle !== stateName ? `<span class="text-muted fw-normal">, ${escapeHtml(stateName)}</span>` : ''}
              </span>
              <span class="theater-loc-subtitle">
                ${escapeHtml(subMeta)}
              </span>
            </div>
            <span class="theater-loc-badge">
              <i class="fa-solid fa-crosshairs me-1"></i> ${lat && lng ? `${Number(lat).toFixed(2)}, ${Number(lng).toFixed(2)}` : 'Select'}
            </span>
          </div>
        `;
      }).join('');

      dropdown.classList.remove('d-none');

      // Click handlers on items
      dropdown.querySelectorAll('.theater-loc-item').forEach(el => {
        el.addEventListener('click', () => {
          const idx = parseInt(el.getAttribute('data-index'), 10);
          if (items[idx]) {
            selectLocation(items[idx]);
          }
        });

        el.addEventListener('mouseenter', () => {
          dropdown.querySelectorAll('.theater-loc-item').forEach(i => i.classList.remove('active'));
          el.classList.add('active');
        });
      });
    }

    /**
     * Keyboard navigation in dropdown
     */
    function handleKeyNavigation(e) {
      if (!dropdown || dropdown.classList.contains('d-none')) return;

      const items = dropdown.querySelectorAll('.theater-loc-item');
      if (items.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeItemIndex = (activeItemIndex + 1) % items.length;
        updateActiveDropdownItem(items);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeItemIndex = (activeItemIndex - 1 + items.length) % items.length;
        updateActiveDropdownItem(items);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeItemIndex >= 0 && activeItemIndex < items.length) {
          items[activeItemIndex].click();
        } else if (items.length > 0) {
          items[0].click();
        }
      } else if (e.key === 'Escape') {
        hideDropdown();
      }
    }

    function updateActiveDropdownItem(items) {
      items.forEach((item, idx) => {
        if (idx === activeItemIndex) {
          item.classList.add('active');
          item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
          item.classList.remove('active');
        }
      });
    }

    /**
     * Select location item and populate form fields
     */
    function selectLocation(loc) {
      selectedLocation = {
        city: loc.city || loc.name || '',
        district: loc.district || '',
        state: loc.state || '',
        country: loc.country || 'India',
        pincode: loc.pincode || '',
        latitude: Number(loc.latitude || loc.lat),
        longitude: Number(loc.longitude || loc.lng),
        formattedAddress: loc.formattedAddress || `${loc.name || loc.city}, ${loc.state}`
      };

      applyLocationToUI(selectedLocation, true);
      hideDropdown();
      hideLocationError();
    }

    /**
     * Apply selected location to form inputs & UI card
     */
    function applyLocationToUI(loc, userSelected = true) {
      if (stateInput) {
        stateInput.value = loc.state || '';
        stateInput.classList.remove('is-invalid');
        const errState = container.querySelector('#error-state');
        if (errState) {
          errState.innerText = '';
          errState.style.display = 'none';
        }
      }

      if (cityInput) {
        cityInput.value = loc.city || loc.name || '';
        cityInput.classList.remove('is-invalid');
        const errCity = container.querySelector('#error-city');
        if (errCity) {
          errCity.innerText = '';
          errCity.style.display = 'none';
        }
      }

      if (districtInput) {
        districtInput.value = loc.district || '';
      }

      if (pincodeInput && loc.pincode) {
        pincodeInput.value = loc.pincode;
        pincodeInput.classList.remove('is-invalid');
        const errPincode = container.querySelector('#error-pincode');
        if (errPincode) {
          errPincode.innerText = '';
          errPincode.style.display = 'none';
        }
      }

      if (latInput) latInput.value = loc.latitude !== null ? loc.latitude : '';
      if (lngInput) lngInput.value = loc.longitude !== null ? loc.longitude : '';

      // Update Selected Location Display Card
      if (selectedCard) {
        if (selectedTitle) {
          selectedTitle.innerText = `${loc.city || loc.name || 'Location'}, ${loc.state || 'India'}`;
        }
        if (selectedSubtitle) {
          const subParts = [loc.district ? `${loc.district} District` : '', loc.country || 'India'];
          if (loc.pincode) subParts.push(`Pincode: ${loc.pincode}`);
          selectedSubtitle.innerText = subParts.filter(Boolean).join(' • ');
        }
        if (selectedCoords) {
          selectedCoords.innerText = `Latitude: ${loc.latitude?.toFixed(6) || 'N/A'} | Longitude: ${loc.longitude?.toFixed(6) || 'N/A'}`;
        }
        selectedCard.classList.remove('d-none');
      }

      if (searchInput && userSelected) {
        searchInput.value = '';
        if (clearBtn) clearBtn.classList.add('d-none');
      }
    }

    function renderError(msg) {
      if (!dropdown) return;
      dropdown.innerHTML = `
        <div class="theater-loc-empty text-danger">
          <i class="fa-solid fa-triangle-exclamation"></i>
          <span>${escapeHtml(msg)}</span>
        </div>
      `;
      dropdown.classList.remove('d-none');
    }

    function showSpinner() {
      if (searchSpinner) searchSpinner.classList.remove('d-none');
    }

    function hideSpinner() {
      if (searchSpinner) searchSpinner.classList.add('d-none');
    }

    function hideDropdown() {
      if (dropdown) {
        dropdown.classList.add('d-none');
        dropdown.innerHTML = '';
      }
      activeItemIndex = -1;
    }

    function showLocationError(msg) {
      if (errorLocation) {
        errorLocation.innerText = msg;
        errorLocation.style.display = 'block';
      }
      if (searchInput) searchInput.classList.add('is-invalid');
    }

    function hideLocationError() {
      if (errorLocation) {
        errorLocation.innerText = '';
        errorLocation.style.display = 'none';
      }
      if (searchInput) searchInput.classList.remove('is-invalid');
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

    return {
      getSelectedLocation: () => selectedLocation,
      validate: () => {
        const hasLat = latInput && latInput.value && !isNaN(parseFloat(latInput.value));
        const hasLng = lngInput && lngInput.value && !isNaN(parseFloat(lngInput.value));
        if (!selectedLocation && (!hasLat || !hasLng)) {
          showLocationError('Please search and select a valid theater location from the suggestions.');
          return false;
        }
        hideLocationError();
        return true;
      },
      reset: () => {
        selectedLocation = null;
        if (selectedCard) selectedCard.classList.add('d-none');
        if (searchInput) searchInput.value = '';
        if (stateInput) stateInput.value = '';
        if (cityInput) cityInput.value = '';
        if (districtInput) districtInput.value = '';
        if (pincodeInput) pincodeInput.value = '';
        if (latInput) latInput.value = '';
        if (lngInput) lngInput.value = '';
        hideDropdown();
        hideLocationError();
      }
    };
  }

  // Expose globally
  window.GoldenFramesTheaterLocation = {
    init: initTheaterLocation
  };
})();
