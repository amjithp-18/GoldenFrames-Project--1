/* =========================================================
   GoldenFrames — Movie Theater Discovery (Redesigned)
   =========================================================
 */

"use strict";

// ─── DOM References ───
const mainEl = document.getElementById("nt-main");
const ntSkeleton = document.getElementById("ntSkeleton");
const ntError = document.getElementById("ntError");
const ntEmpty = document.getElementById("ntEmpty");
const ntTheaterList = document.getElementById("ntTheaterList");
const sectionHeader = document.getElementById("sectionHeader");
const sectionTitleText = document.getElementById("sectionTitleText");
const resultSummary = document.getElementById("resultSummary");
const sortSelect = document.getElementById("sortSelect");
const retryBtn = document.getElementById("retryBtn");
const errorMessage = document.getElementById("errorMessage");
const emptyStateTitle = document.getElementById("emptyStateTitle");
const emptyStateMsg = document.getElementById("emptyStateMsg");
const emptyActions = document.getElementById("emptyActions");
const emptyChangeCityBtn = document.getElementById("emptyChangeCityBtn");
const ntDateSelector = document.getElementById("ntDateSelector");
const theaterSearchInput = document.getElementById("theaterSearchInput");

// General hero (no-movie mode)
const detectBtn = document.getElementById("detectLocationBtn");
const detectIcon = document.getElementById("detectIcon");
const detectText = document.getElementById("detectBtnText");
const locationStatus = document.getElementById("locationStatus");
const heroCityName = document.getElementById("heroCityName");
const heroCitySub = document.getElementById("heroCitySub");
const heroBadgeText = document.getElementById("heroBadgeText");

// ─── State ───
const urlParams = new URLSearchParams(window.location.search);
const selectedMovieId =
  mainEl?.dataset?.selectedMovieId ||
  urlParams.get("movie") ||
  urlParams.get("movieId") ||
  "";
const selectedMovieTitle = mainEl?.dataset?.selectedMovieTitle || "";
const selectedTheaterId =
  mainEl?.dataset?.selectedTheaterId ||
  window.location.pathname.match(/^\/theaters\/([^/]+)$/)?.[1] ||
  "";

let theatersData = []; // raw theater objects from API
let theaterShowsMap = {}; // theaterId -> { shows:[], loaded: bool, loading: bool }
let selectedTheaterData = null; // theater object in theater mode
let selectedTheaterShows = []; // raw shows array in theater mode
let activeCity = null;
let activeState = null;
let currentCoords = null;
let isCoordBased = false;
let selectedDate = null; // ISO date string (YYYY-MM-DD) or null for "all"
let availableDates = []; // unique sorted date strings across all theaters
let searchQuery = ""; // current theater or movie name filter

// ─── Helpers ───

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDistance(km) {
  if (km == null || isNaN(km)) return "";
  if (km < 0.1) return "< 0.1 km";
  return km.toFixed(1) + " km";
}

function setVisibility({
  skeleton,
  error,
  empty,
  list,
  header,
  dateSelector,
} = {}) {
  if (ntSkeleton) ntSkeleton.style.display = skeleton ? "flex" : "none";
  if (ntError) ntError.style.display = error ? "flex" : "none";
  if (ntEmpty) ntEmpty.style.display = empty ? "flex" : "none";
  if (ntTheaterList) ntTheaterList.style.display = list ? "flex" : "none";
  if (sectionHeader) sectionHeader.style.display = header ? "flex" : "none";
  if (ntDateSelector)
    ntDateSelector.style.display = dateSelector ? "flex" : "none";
}

function getSelectedCity() {
  if (
    window.GoldenFramesLocation &&
    typeof window.GoldenFramesLocation.getCity === "function"
  ) {
    const c = window.GoldenFramesLocation.getCity();
    if (c && c.trim()) return c.trim();
  }
  const stored =
    localStorage.getItem("userCity") || localStorage.getItem("selectedCity");
  if (stored && stored.trim()) return stored.trim();
  const navCity = document
    .getElementById("navSelectedCity")
    ?.textContent?.trim();
  if (navCity && navCity !== "Select City" && navCity.length > 0)
    return navCity;
  const mainCity = mainEl?.dataset?.initialCity?.trim();
  if (mainCity && mainCity.length > 0) return mainCity;
  return null;
}

function collectSortedShowDates(shows) {
  const dateSet = new Set();
  (shows || []).forEach((show) => {
    if (show.showDate) {
      const d = new Date(show.showDate);
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      dateSet.add(iso);
    }
  });
  return [...dateSet].sort();
}

function groupShowsByDateLabel(shows) {
  const showsByDate = {};
  (shows || []).forEach((s) => {
    const d = new Date(s.showDate);
    const dateStr = d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    if (!showsByDate[dateStr]) showsByDate[dateStr] = [];
    showsByDate[dateStr].push(s);
  });
  return showsByDate;
}

function appendShowtimeGroups(container, shows, card, cardState) {
  const showsByDate = groupShowsByDateLabel(shows);
  const dateKeys = Object.keys(showsByDate);
  const showMultipleDates = dateKeys.length > 1;

  dateKeys.forEach((dateStr) => {
    const groupDiv = document.createElement("div");
    groupDiv.className = "nt-tc-date-group";

    if (showMultipleDates) {
      groupDiv.innerHTML = `<div class="nt-tc-date-label"><i class="bi bi-calendar3"></i> ${escapeHtml(dateStr)}</div>`;
    }

    const gridDiv = document.createElement("div");
    gridDiv.className = "nt-tc-show-grid";

    showsByDate[dateStr].forEach((show) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nt-showtime-btn";
      btn.setAttribute("data-show-id", show._id || "");
      btn.setAttribute(
        "aria-label",
        `${show.startTime} - ${show.screen?.name || "Screen"}`,
      );

      const screenLabel = show.screen
        ? `${show.screen.name || "Screen"}${show.screen.screenType ? " (" + show.screen.screenType + ")" : ""}`
        : "";

      btn.innerHTML = `
        <span class="nt-st-time">${escapeHtml(show.startTime)}</span>
        ${screenLabel ? `<span class="nt-st-screen">${escapeHtml(screenLabel)}</span>` : ""}
        ${show.ticketPrice != null ? `<span class="nt-st-price">₹${show.ticketPrice}</span>` : ""}
      `;

      btn.addEventListener("click", () => {
        card
          .querySelectorAll(".nt-showtime-btn")
          .forEach((b) => b.classList.remove("selected"));
        btn.classList.add("selected");
        cardState.selectedShowId = show._id;

        const seatBtn = card.querySelector(".nt-select-seats-btn");
        if (seatBtn) {
          seatBtn.disabled = false;
          seatBtn.setAttribute("data-show-id", show._id);
        }
      });

      gridDiv.appendChild(btn);
    });

    groupDiv.appendChild(gridDiv);
    container.appendChild(groupDiv);
  });
}

async function fetchSelectedTheaterShows() {
  setVisibility({ skeleton: true });
  if (ntTheaterList) ntTheaterList.innerHTML = "";
  if (emptyActions) emptyActions.style.display = "none";

  // Adapt controls for theater mode (search movies, sort by movie name)
  if (theaterSearchInput) {
    theaterSearchInput.placeholder = "Search movies...";
    theaterSearchInput.setAttribute("aria-label", "Search movies");
  }
  if (sortSelect) {
    const nearestOpt = sortSelect.querySelector('option[value="nearest"]');
    if (nearestOpt) nearestOpt.hidden = true;
    sortSelect.value = "name";
  }

  try {
    const response = await fetch(
      `/theaters/${encodeURIComponent(selectedTheaterId)}/shows`,
      {
        headers: { Accept: "application/json" },
      },
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Unable to fetch theater shows");
    }

    selectedTheaterData = data.theater || null;
    selectedTheaterShows = Array.isArray(data.shows) ? data.shows : [];

    // Update hero header if populated dynamically
    const heroNameEl = document.getElementById("heroTheaterName");
    if (heroNameEl && selectedTheaterData?.name) {
      heroNameEl.textContent = selectedTheaterData.name;
    }

    const sortedDates = collectSortedShowDates(selectedTheaterShows);
    if (sortedDates.length > 0) {
      buildDateSelector(sortedDates);
    } else {
      availableDates = [];
      selectedDate = null;
      if (ntDateSelector) ntDateSelector.style.display = "none";
    }

    renderSelectedTheaterShows();
  } catch (error) {
    console.error("Theater shows error:", error);

    setVisibility({ error: true });

    if (errorMessage) {
      errorMessage.textContent =
        error.message || "Something went wrong while fetching theater shows.";
    }
  }
}

function renderSelectedTheaterShows() {
  if (!ntTheaterList) return;
  ntTheaterList.innerHTML = "";

  const theaterName = selectedTheaterData?.name || "This Theater";

  if (sectionTitleText) {
    sectionTitleText.textContent = `Movies at ${theaterName}`;
  }

  // Filter shows by selectedDate
  let filteredShows = selectedTheaterShows;
  if (selectedDate) {
    filteredShows = filteredShows.filter((s) => {
      if (!s.showDate) return false;
      const d = new Date(s.showDate);
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      return iso === selectedDate;
    });
  }

  // Group shows by movie
  const movieGroups = new Map();
  filteredShows.forEach((show) => {
    if (!show.movie || !show.movie._id) return;
    const movieId = show.movie._id.toString();

    if (!movieGroups.has(movieId)) {
      movieGroups.set(movieId, {
        movie: show.movie,
        shows: [],
      });
    }
    movieGroups.get(movieId).shows.push(show);
  });

  // Convert to array and filter by search query
  let visibleGroups = [...movieGroups.values()];
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    visibleGroups = visibleGroups.filter((g) =>
      (g.movie.title || "").toLowerCase().includes(q),
    );
  }

  // Sort alphabetically by movie title
  visibleGroups.sort((a, b) =>
    (a.movie.title || "").localeCompare(b.movie.title || ""),
  );

  const totalVisibleShows = visibleGroups.reduce(
    (sum, g) => sum + g.shows.length,
    0,
  );

  if (resultSummary) {
    resultSummary.textContent = `${visibleGroups.length} movie${visibleGroups.length !== 1 ? "s" : ""} · ${totalVisibleShows} showtime${totalVisibleShows !== 1 ? "s" : ""} available`;
  }

  // Empty state handling (ensures skeleton is hidden)
  if (visibleGroups.length === 0) {
    setVisibility({
      empty: true,
      header: selectedTheaterShows.length > 0,
      dateSelector: availableDates.length > 0,
    });

    if (searchQuery) {
      if (emptyStateTitle) emptyStateTitle.textContent = "No Matching Movies";
      if (emptyStateMsg) {
        emptyStateMsg.textContent = `No movies matching "${searchQuery}" are showing at ${theaterName}.`;
      }
    } else if (selectedDate && selectedTheaterShows.length > 0) {
      if (emptyStateTitle) emptyStateTitle.textContent = "No Shows on This Date";
      if (emptyStateMsg) {
        emptyStateMsg.textContent = `No showtimes available on this date at ${theaterName}. Try selecting a different date.`;
      }
    } else {
      if (emptyStateTitle) emptyStateTitle.textContent = "No Movies Available";
      if (emptyStateMsg) {
        emptyStateMsg.textContent = `There are currently no upcoming shows scheduled at ${theaterName}.`;
      }
    }

    if (emptyChangeCityBtn) emptyChangeCityBtn.style.display = "none";
    if (emptyActions) emptyActions.style.display = "flex";
    return;
  }

  if (emptyActions) emptyActions.style.display = "none";

  // Hide skeleton & empty/error states, reveal list & header
  setVisibility({
    list: true,
    header: true,
    dateSelector: availableDates.length > 0,
  });

  visibleGroups.forEach(({ movie, shows }, idx) => {
    const card = document.createElement("article");
    card.className = "nt-theater-card";
    card.setAttribute("role", "listitem");
    card.setAttribute("aria-label", movie.title || "Movie");
    card.style.animationDelay = `${Math.min(idx * 0.05, 0.3)}s`;

    const cardState = { selectedShowId: null };

    // Left: Movie Poster & Details
    const infoSection = document.createElement("div");
    infoSection.className = "nt-tc-info";

    const genresHtml =
      Array.isArray(movie.genres) && movie.genres.length > 0
        ? `<div class="nt-tc-facilities">
            ${movie.genres
              .slice(0, 3)
              .map((g) => `<span class="nt-tc-facility">${escapeHtml(g)}</span>`)
              .join("")}
           </div>`
        : "";

    infoSection.innerHTML = `
      <div class="nt-tc-movie-wrap">
        <img
          src="${escapeHtml(movie.poster || "/images/movie-poster-1.png")}"
          alt="${escapeHtml(movie.title || "Movie")} poster"
          class="nt-tc-movie-poster"
          onerror="this.onerror=null; this.src='/images/movie-poster-1.png';"
        >
        <div class="nt-tc-movie-details">
          <div class="nt-tc-name">
            <span>${escapeHtml(movie.title || "Movie Title")}</span>
          </div>
          <div class="nt-tc-movie-meta">
            ${movie.rating ? `<span class="nt-tc-movie-rating"><i class="bi bi-star-fill"></i> ${Number(movie.rating).toFixed(1)}</span>` : ""}
            ${movie.runtime ? `<span><i class="bi bi-clock me-1"></i>${movie.runtime} min</span>` : ""}
            ${movie.language ? `<span>${escapeHtml(movie.language)}</span>` : ""}
            ${movie.certification ? `<span>${escapeHtml(movie.certification)}</span>` : ""}
          </div>
          ${genresHtml}
        </div>
      </div>
    `;

    // Middle: Available Showtimes
    const showsSection = document.createElement("div");
    showsSection.className = "nt-tc-shows";
    showsSection.innerHTML = '<div class="nt-tc-shows-label">Available Showtimes</div>';
    appendShowtimeGroups(showsSection, shows, card, cardState);

    // Right: Select Seats Action
    const actionSection = document.createElement("div");
    actionSection.className = "nt-tc-action";

    const seatBtn = document.createElement("button");
    seatBtn.type = "button";
    seatBtn.className = "nt-select-seats-btn";
    seatBtn.disabled = true;
    seatBtn.innerHTML = '<i class="bi bi-grid-3x3-gap-fill"></i> Select Seats';
    seatBtn.setAttribute("aria-label", `Select seats for ${movie.title || "movie"}`);

    seatBtn.addEventListener("click", () => {
      const showId =
        seatBtn.getAttribute("data-show-id") || cardState.selectedShowId;
      if (showId) {
        window.location.href = `/shows/${showId}/seats`;
      }
    });

    const hint = document.createElement("span");
    hint.className = "nt-tc-action-hint";
    hint.textContent = "Select a showtime first";

    actionSection.appendChild(seatBtn);
    actionSection.appendChild(hint);

    card.appendChild(infoSection);
    card.appendChild(showsSection);
    card.appendChild(actionSection);

    ntTheaterList.appendChild(card);
  });
}

function getSelectedState() {
  return localStorage.getItem("userState") || null;
}

function updateLocationLabels(city) {
  if (!city) return;
  if (heroCityName) heroCityName.textContent = city;
  if (heroCitySub) heroCitySub.textContent = city;
  if (heroBadgeText)
    heroBadgeText.textContent = selectedMovieId
      ? `Cinemas in ${city}`
      : `Theaters in ${city}`;
  if (sectionTitleText) {
    sectionTitleText.textContent = selectedMovieId
      ? `Available Theaters in ${city}`
      : `Theaters in ${city}`;
  }
}

// ─── Date Selector ───

function buildDateSelector(dates) {
  if (!ntDateSelector || !dates || dates.length === 0) {
    if (ntDateSelector) ntDateSelector.style.display = "none";
    return;
  }

  availableDates = dates;
  ntDateSelector.innerHTML = "";
  ntDateSelector.style.display = "flex";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  dates.forEach((dateStr, idx) => {
    const d = new Date(dateStr + "T00:00:00");
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);

    const diffDays = Math.round((d - todayDate) / (1000 * 60 * 60 * 24));

    let weekdayLabel;
    if (diffDays === 0) weekdayLabel = "Today";
    else if (diffDays === 1) weekdayLabel = "Tmrw";
    else weekdayLabel = d.toLocaleDateString("en-US", { weekday: "short" });

    const dayNum = d.getDate();
    const monthLabel = d.toLocaleDateString("en-US", { month: "short" });

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "nt-date-chip" + (idx === 0 ? " active" : "");
    chip.setAttribute("data-date", dateStr);
    chip.setAttribute("aria-label", `${weekdayLabel} ${dayNum} ${monthLabel}`);
    chip.innerHTML = `
            <span class="nt-date-weekday">${escapeHtml(weekdayLabel)}</span>
            <span class="nt-date-day">${dayNum}</span>
            <span class="nt-date-month">${escapeHtml(monthLabel)}</span>
        `;

    chip.addEventListener("click", () => {
      document
        .querySelectorAll(".nt-date-chip")
        .forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      selectedDate = dateStr;
      if (selectedTheaterId) {
        renderSelectedTheaterShows();
      } else {
        renderTheaterCards();
      }
    });

    ntDateSelector.appendChild(chip);
  });

  // Default to first available date
  selectedDate = dates[0];
}

// ─── Fetch Theaters by City ───

async function fetchTheatersByCity(city, state) {
  if (!city || !city.trim()) return;
  const cleanCity = city.trim();

  activeCity = cleanCity;
  activeState = state || getSelectedState();
  isCoordBased = false;
  currentCoords = null;

  updateLocationLabels(cleanCity);

  theatersData = [];
  theaterShowsMap = {};
  if (ntTheaterList) ntTheaterList.innerHTML = "";

  setVisibility({ skeleton: true });

  try {
    let url = `/theaters/nearby?city=${encodeURIComponent(cleanCity)}`;
    if (activeState) url += `&state=${encodeURIComponent(activeState)}`;
    if (selectedMovieId) url += `&movie=${encodeURIComponent(selectedMovieId)}`;

    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok)
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);

    const data = await response.json();
    if (!data.success)
      throw new Error(data.message || "Failed to fetch theaters");

    theatersData = data.theaters || [];

    if (theatersData.length === 0) {
      setVisibility({ empty: true, header: true });
      if (selectedMovieId) {
        if (emptyStateTitle)
          emptyStateTitle.textContent = "No Showtimes Available";
        if (emptyStateMsg)
          emptyStateMsg.textContent = `There are currently no scheduled shows for this movie in ${cleanCity}. Try another date or change your location.`;
      } else {
        if (emptyStateTitle) emptyStateTitle.textContent = "No Theaters Found";
        if (emptyStateMsg)
          emptyStateMsg.textContent = `No approved theaters available in ${cleanCity} yet.`;
      }
      if (resultSummary) resultSummary.textContent = "";
      if (emptyActions) emptyActions.style.display = "flex";
      return;
    }

    if (emptyActions) emptyActions.style.display = "none";

    // If movie is selected, fetch shows for all theaters in parallel
    if (selectedMovieId) {
      await fetchAllTheaterShows(theatersData);
    }

    updateResultSummary();
    renderTheaterCards();
  } catch (err) {
    console.error("[NearbyTheaters] City fetch error:", err);
    setVisibility({ error: true });
    if (errorMessage)
      errorMessage.textContent =
        err.message ||
        "Something went wrong while fetching theaters. Please try again.";
  }
}

// ─── Fetch Theaters by Coordinates ───

async function fetchNearbyTheatersByCoords(lat, lng) {
  theatersData = [];
  theaterShowsMap = {};
  if (ntTheaterList) ntTheaterList.innerHTML = "";

  setVisibility({ skeleton: true });

  try {
    let url = `/theaters/nearby?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`;
    if (selectedMovieId) url += `&movie=${encodeURIComponent(selectedMovieId)}`;

    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok)
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);

    const data = await response.json();
    if (!data.success)
      throw new Error(data.message || "Failed to fetch theaters");

    theatersData = data.theaters || [];

    if (theatersData.length === 0) {
      setVisibility({ empty: true, header: true });
      if (selectedMovieId) {
        if (emptyStateTitle)
          emptyStateTitle.textContent = "No Showtimes Available";
        if (emptyStateMsg)
          emptyStateMsg.textContent =
            "No theaters near you are currently showing this movie.";
      } else {
        if (emptyStateTitle)
          emptyStateTitle.textContent = "No Nearby Theaters Found";
        if (emptyStateMsg)
          emptyStateMsg.textContent =
            "No approved theaters found within 25 km of your location.";
      }
      if (resultSummary) resultSummary.textContent = "0 theaters found nearby";
      if (emptyActions) emptyActions.style.display = "flex";
      return;
    }

    if (emptyActions) emptyActions.style.display = "none";

    if (selectedMovieId) {
      await fetchAllTheaterShows(theatersData);
    }

    updateResultSummary();
    renderTheaterCards();
  } catch (err) {
    console.error("[NearbyTheaters] Coords fetch error:", err);
    setVisibility({ error: true });
    if (errorMessage)
      errorMessage.textContent =
        err.message || "Something went wrong. Please try again.";
  }
}

// ─── Fetch Shows for All Theaters ───

async function fetchAllTheaterShows(theaters) {
  const fetches = theaters.map((theater) => fetchTheaterShows(theater._id));
  await Promise.allSettled(fetches);

  // Collect all unique dates across all theaters' shows
  const dateSet = new Set();
  Object.values(theaterShowsMap).forEach((entry) => {
    if (entry.shows && entry.shows.length > 0) {
      entry.shows.forEach((show) => {
        if (show.showDate) {
          const d = new Date(show.showDate);
          const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
          dateSet.add(iso);
        }
      });
    }
  });

  const sortedDates = [...dateSet].sort();

  if (selectedMovieId && sortedDates.length > 0) {
    buildDateSelector(sortedDates);
  }
}

async function fetchTheaterShows(theaterId) {
  if (theaterShowsMap[theaterId]?.loaded) return;

  theaterShowsMap[theaterId] = { shows: [], loaded: false, loading: true };

  try {
    let url = `/theaters/${encodeURIComponent(theaterId)}/shows`;
    if (selectedMovieId) url += `?movie=${encodeURIComponent(selectedMovieId)}`;

    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();

    theaterShowsMap[theaterId] = {
      shows: data.success && Array.isArray(data.shows) ? data.shows : [],
      loaded: true,
      loading: false,
    };
  } catch (err) {
    console.error(
      `[NearbyTheaters] Error fetching shows for theater ${theaterId}:`,
      err,
    );
    theaterShowsMap[theaterId] = { shows: [], loaded: true, loading: false };
  }
}

// ─── Get shows for a theater filtered by selectedDate ───

function getFilteredShows(theaterId) {
  const entry = theaterShowsMap[theaterId];
  if (!entry || !entry.shows) return [];

  let shows = entry.shows;

  if (selectedDate) {
    shows = shows.filter((s) => {
      if (!s.showDate) return false;
      const d = new Date(s.showDate);
      const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      return iso === selectedDate;
    });
  }

  return shows;
}

// ─── Result Summary ───

function updateResultSummary() {
  if (!resultSummary) return;
  const count = getVisibleTheaters().length;
  const cityLabel = activeCity || "this city";

  if (selectedMovieId) {
    resultSummary.textContent = `${count} theater${count !== 1 ? "s" : ""} showing ${selectedMovieTitle ? `"${selectedMovieTitle}"` : "this movie"} in ${cityLabel}`;
  } else {
    resultSummary.textContent = `${count} approved theater${count !== 1 ? "s" : ""} found in ${cityLabel}`;
  }
}

// ─── Sorting & Filtering ───

function getVisibleTheaters() {
  let list = [...theatersData];

  // Filter by search query
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(
      (t) =>
        (t.name || "").toLowerCase().includes(q) ||
        (t.address || "").toLowerCase().includes(q),
    );
  }

  // If date-filtering AND movie selected, only show theaters with shows on that date
  if (selectedMovieId && selectedDate) {
    list = list.filter((t) => {
      const shows = getFilteredShows(t._id);
      return shows.length > 0;
    });
  }

  // Sort
  const sortVal = sortSelect ? sortSelect.value : "name";
  switch (sortVal) {
    case "nearest":
      if (list.some((t) => t.distance != null)) {
        list.sort((a, b) => (a.distance || 0) - (b.distance || 0));
      } else {
        list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      }
      break;
    case "name":
    default:
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }

  return list;
}

// ─── Render Theater Cards ───

function renderTheaterCards() {
  if (!ntTheaterList) return;
  ntTheaterList.innerHTML = "";

  const visibleTheaters = getVisibleTheaters();

  if (visibleTheaters.length === 0) {
    setVisibility({
      empty: true,
      header: true,
      dateSelector: selectedMovieId && availableDates.length > 0,
    });
    if (searchQuery) {
      if (emptyStateTitle) emptyStateTitle.textContent = "No Matching Theaters";
      if (emptyStateMsg)
        emptyStateMsg.textContent = `No theaters matching "${searchQuery}" found.`;
    } else if (selectedMovieId && selectedDate) {
      if (emptyStateTitle)
        emptyStateTitle.textContent = "No Shows on This Date";
      if (emptyStateMsg)
        emptyStateMsg.textContent = `No showtimes available on this date in ${activeCity || "this city"}. Try selecting a different date.`;
    } else if (selectedMovieId) {
      if (emptyStateTitle)
        emptyStateTitle.textContent = "No Showtimes Available";
      if (emptyStateMsg)
        emptyStateMsg.textContent = `There are currently no scheduled shows for this movie in ${activeCity || "this city"}. Try another date or change your location.`;
    } else {
      if (emptyStateTitle) emptyStateTitle.textContent = "No Theaters Found";
      if (emptyStateMsg)
        emptyStateMsg.textContent = `No approved theaters available in ${activeCity || "this city"} yet.`;
    }
    if (emptyActions) emptyActions.style.display = "flex";
    return;
  }

  if (emptyActions) emptyActions.style.display = "none";
  setVisibility({
    list: true,
    header: true,
    dateSelector: selectedMovieId && availableDates.length > 0,
  });
  updateResultSummary();

  visibleTheaters.forEach((theater, idx) => {
    const card = buildTheaterCard(theater, idx);
    ntTheaterList.appendChild(card);
  });
}

// ─── Build Theater Card ───

function buildTheaterCard(theater, index) {
  const card = document.createElement("article");
  card.className = "nt-theater-card";
  card.setAttribute("role", "listitem");
  card.setAttribute("aria-label", theater.name);
  card.style.animationDelay = `${Math.min(index * 0.05, 0.3)}s`;

  // Selected show state for this card
  const cardState = { selectedShowId: null };

  // ── Left: Theater Info ──
  const infoSection = document.createElement("div");
  infoSection.className = "nt-tc-info";

  const distanceHtml =
    theater.distance != null
      ? `<span style="font-size:0.75rem; color:#34d399; margin-left:auto; white-space:nowrap;"><i class="bi bi-geo-alt-fill" style="font-size:11px;"></i> ${formatDistance(theater.distance)}</span>`
      : "";

  let facilitiesHtml = "";
  if (Array.isArray(theater.facilities) && theater.facilities.length > 0) {
    facilitiesHtml = `<div class="nt-tc-facilities">
            ${theater.facilities
              .slice(0, 5)
              .map(
                (f) => `<span class="nt-tc-facility">${escapeHtml(f)}</span>`,
              )
              .join("")}
        </div>`;
  }

  infoSection.innerHTML = `
        <div class="nt-tc-name">
            <i class="bi bi-building"></i>
            <span>${escapeHtml(theater.name)}</span>
            ${distanceHtml}
        </div>
        <div class="nt-tc-address">
            <i class="bi bi-pin-map-fill"></i>
            <span>${escapeHtml(theater.address || "")}${theater.city ? ", " + escapeHtml(theater.city) : ""}</span>
        </div>
        ${facilitiesHtml}
    `;

  // ── Middle: Showtimes ──
  const showsSection = document.createElement("div");
  showsSection.className = "nt-tc-shows";

  if (selectedMovieId) {
    const entry = theaterShowsMap[theater._id];
    if (!entry || entry.loading) {
      showsSection.innerHTML = `
                <div class="nt-tc-show-loading">
                    <div class="spinner-sm"></div>
                    <span>Loading showtimes...</span>
                </div>
            `;
    } else {
      const filteredShows = getFilteredShows(theater._id);
      if (filteredShows.length === 0) {
        showsSection.innerHTML = `<p class="nt-tc-no-shows">No shows available${selectedDate ? " on this date" : ""}</p>`;
      } else {
        showsSection.innerHTML =
          '<div class="nt-tc-shows-label">Showtimes</div>';
        // Group by date
        const showsByDate = {};
        filteredShows.forEach((s) => {
          const d = new Date(s.showDate);
          const dateStr = d.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
          });
          if (!showsByDate[dateStr]) showsByDate[dateStr] = [];
          showsByDate[dateStr].push(s);
        });

        const dateKeys = Object.keys(showsByDate);
        const showMultipleDates = dateKeys.length > 1;

        dateKeys.forEach((dateStr) => {
          const groupDiv = document.createElement("div");
          groupDiv.className = "nt-tc-date-group";

          if (showMultipleDates) {
            groupDiv.innerHTML = `<div class="nt-tc-date-label"><i class="bi bi-calendar3"></i> ${escapeHtml(dateStr)}</div>`;
          }

          const gridDiv = document.createElement("div");
          gridDiv.className = "nt-tc-show-grid";

          showsByDate[dateStr].forEach((show) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "nt-showtime-btn";
            btn.setAttribute("data-show-id", show._id || "");
            btn.setAttribute(
              "aria-label",
              `${show.startTime} - ${show.screen?.name || "Screen"}`,
            );

            const screenLabel = show.screen
              ? `${show.screen.name || "Screen"}${show.screen.screenType ? " (" + show.screen.screenType + ")" : ""}`
              : "";

            btn.innerHTML = `
                            <span class="nt-st-time">${escapeHtml(show.startTime)}</span>
                            ${screenLabel ? `<span class="nt-st-screen">${escapeHtml(screenLabel)}</span>` : ""}
                            ${show.ticketPrice != null ? `<span class="nt-st-price">₹${show.ticketPrice}</span>` : ""}
                        `;

            btn.addEventListener("click", () => {
              // Deselect all other pills in THIS card
              card
                .querySelectorAll(".nt-showtime-btn")
                .forEach((b) => b.classList.remove("selected"));
              btn.classList.add("selected");
              cardState.selectedShowId = show._id;

              // Enable the Select Seats button
              const seatBtn = card.querySelector(".nt-select-seats-btn");
              if (seatBtn) {
                seatBtn.disabled = false;
                seatBtn.setAttribute("data-show-id", show._id);
              }
            });

            gridDiv.appendChild(btn);
          });

          groupDiv.appendChild(gridDiv);
          showsSection.appendChild(groupDiv);
        });
      }
    }
  } else {
    // No movie selected — show a "View Shows" style
    showsSection.innerHTML = `
            <div class="nt-tc-shows-label">Available Shows</div>
            <p style="font-size:0.84rem; color:var(--nt-muted); margin:0;">Select a movie from the home page to view showtimes at this theater.</p>
        `;
  }

  // ── Right: Booking Action ──
  const actionSection = document.createElement("div");
  actionSection.className = "nt-tc-action";

  if (selectedMovieId) {
    const entry = theaterShowsMap[theater._id];
    const hasShows =
      entry && entry.shows && getFilteredShows(theater._id).length > 0;

    const seatBtn = document.createElement("button");
    seatBtn.type = "button";
    seatBtn.className = "nt-select-seats-btn";
    seatBtn.disabled = true;
    seatBtn.innerHTML = '<i class="bi bi-grid-3x3-gap-fill"></i> Select Seats';
    seatBtn.setAttribute("aria-label", "Select seats for the chosen showtime");

    seatBtn.addEventListener("click", () => {
      const showId =
        seatBtn.getAttribute("data-show-id") || cardState.selectedShowId;
      if (showId) {
        // Navigate to seat selection — use the show ID
        // Check for existing booking/seat-selection routes
        window.location.href = `/shows/${showId}/seats`;
      }
    });

    actionSection.appendChild(seatBtn);

    if (hasShows) {
      const hint = document.createElement("span");
      hint.className = "nt-tc-action-hint";
      hint.textContent = "Select a showtime first";
      actionSection.appendChild(hint);
    }
  } else {
    const viewBtn = document.createElement("a");
    viewBtn.href = `/theaters/${theater._id}`;
    viewBtn.className = "nt-select-seats-btn";
    viewBtn.style.textDecoration = "none";
    viewBtn.innerHTML = '<i class="bi bi-ticket-perforated"></i> Browse Shows';
    actionSection.appendChild(viewBtn);
  }

  // ── Assemble Card ──
  card.appendChild(infoSection);
  card.appendChild(showsSection);
  card.appendChild(actionSection);

  return card;
}

// ─── Geolocation (General hero mode) ───

function setBtnLoading(isLoading) {
  if (!detectBtn) return;
  if (isLoading) {
    detectBtn.disabled = true;
    detectBtn.classList.add("loading");
    if (detectIcon) detectIcon.className = "bi bi-arrow-repeat";
    if (detectText) detectText.textContent = "Detecting Location...";
    if (locationStatus) {
      locationStatus.className = "nt-location-hint";
      locationStatus.textContent = "Requesting location access...";
    }
  } else {
    detectBtn.disabled = false;
    detectBtn.classList.remove("loading");
    if (detectIcon) detectIcon.className = "bi bi-crosshair2";
    if (detectText) detectText.textContent = "Detect My Location";
  }
}

async function onLocationSuccess(position) {
  const { latitude, longitude, accuracy } = position.coords;
  setBtnLoading(false);

  if (locationStatus) {
    locationStatus.className = "nt-location-hint success";
    locationStatus.textContent = `Location detected (±${Math.round(accuracy || 0)} m). Identifying city...`;
  }

  try {
    const revRes = await fetch(
      `/api/location/reverse-geocode?lat=${latitude}&lng=${longitude}`,
      {
        headers: { Accept: "application/json" },
      },
    );
    const revData = await revRes.json();

    if (revData && revData.success && revData.city) {
      const detectedCity = revData.city;
      if (locationStatus)
        locationStatus.textContent = `Detected ${detectedCity}. Updating theater listing...`;

      if (
        window.GoldenFramesLocation &&
        typeof window.GoldenFramesLocation.setCity === "function"
      ) {
        window.GoldenFramesLocation.setCity(detectedCity, {
          state: revData.state || "",
          lat: latitude,
          lng: longitude,
        });
      } else {
        localStorage.setItem("userCity", detectedCity);
        localStorage.setItem("selectedCity", detectedCity);
        if (revData.state) localStorage.setItem("userState", revData.state);
        const navCityEl = document.getElementById("navSelectedCity");
        if (navCityEl) navCityEl.textContent = detectedCity;
        fetchTheatersByCity(detectedCity, revData.state);
      }
      return;
    }
  } catch (revErr) {
    console.warn("[NearbyTheaters] Reverse geocoding failed:", revErr);
  }

  currentCoords = { lat: latitude, lng: longitude };
  isCoordBased = true;
  if (locationStatus)
    locationStatus.textContent = "Fetching closest theaters by coordinates...";
  fetchNearbyTheatersByCoords(latitude, longitude);
}

function onLocationError(err) {
  setBtnLoading(false);
  if (!locationStatus) return;
  locationStatus.className = "nt-location-hint error";
  let msg =
    "Location access was denied. You can select your city using the navbar above.";
  if (err) {
    switch (err.code) {
      case err.PERMISSION_DENIED:
        msg =
          "Location permission was denied. You can select your city using the navbar above.";
        break;
      case err.POSITION_UNAVAILABLE:
        msg =
          "Location information is unavailable. Please select your city in the navbar.";
        break;
      case err.TIMEOUT:
        msg =
          "Location request timed out. Please select your city in the navbar.";
        break;
    }
  }
  locationStatus.textContent = msg;
}

function detectLocation() {
  if (!navigator.geolocation) {
    if (locationStatus) {
      locationStatus.className = "nt-location-hint error";
      locationStatus.textContent =
        "Geolocation is not supported by your browser. Please select your city in the navbar.";
    }
    return;
  }
  setBtnLoading(true);
  navigator.geolocation.getCurrentPosition(onLocationSuccess, onLocationError, {
    enableHighAccuracy: true,
    timeout: 12000,
    maximumAge: 30000,
  });
}

// ─── Event Listeners ───

if (detectBtn) detectBtn.addEventListener("click", detectLocation);

if (retryBtn) {
  retryBtn.addEventListener("click", () => {
    if (selectedTheaterId) {
      fetchSelectedTheaterShows();
      return;
    }
    if (isCoordBased && currentCoords) {
      fetchNearbyTheatersByCoords(currentCoords.lat, currentCoords.lng);
    } else if (activeCity) {
      fetchTheatersByCity(activeCity, activeState);
    } else {
      const city = getSelectedCity();
      if (city) {
        fetchTheatersByCity(city, getSelectedState());
      } else if (
        window.GoldenFramesLocation &&
        typeof window.GoldenFramesLocation.openModal === "function"
      ) {
        window.GoldenFramesLocation.openModal();
      }
    }
  });
}

if (sortSelect) {
  sortSelect.addEventListener("change", () => {
    if (selectedTheaterId) {
      if (selectedTheaterShows.length > 0) renderSelectedTheaterShows();
    } else if (theatersData.length > 0) {
      renderTheaterCards();
    }
  });
}

// Theater / Movie search
if (theaterSearchInput) {
  let searchTimeout;
  theaterSearchInput.addEventListener("input", () => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      searchQuery = theaterSearchInput.value.trim();
      if (selectedTheaterId) {
        if (selectedTheaterShows.length > 0) renderSelectedTheaterShows();
      } else if (theatersData.length > 0) {
        renderTheaterCards();
      }
    }, 250);
  });
}

// Listen for city change from navbar location modal
window.addEventListener("gf:cityChanged", (e) => {
  if (selectedTheaterId) return;
  const newCity = e.detail?.city;
  const newState = e.detail?.state;
  if (newCity && newCity !== activeCity) {
    selectedDate = null;
    availableDates = [];
    if (ntDateSelector) ntDateSelector.innerHTML = "";
    fetchTheatersByCity(newCity, newState);
  }
});

// Listen for cross-tab storage changes
window.addEventListener("storage", (e) => {
  if (selectedTheaterId) return;
  if (e.key === "userCity" || e.key === "selectedCity") {
    const city = getSelectedCity();
    if (city && city !== activeCity) {
      selectedDate = null;
      availableDates = [];
      fetchTheatersByCity(city, getSelectedState());
    }
  }
});

// Empty state change city button handler
if (emptyChangeCityBtn) {
  emptyChangeCityBtn.addEventListener("click", () => {
    if (
      window.GoldenFramesLocation &&
      typeof window.GoldenFramesLocation.openModal === "function"
    ) {
      window.GoldenFramesLocation.openModal();
    } else {
      const locModalEl = document.getElementById("gfLocationModal");
      if (locModalEl && window.bootstrap && window.bootstrap.Modal) {
        bootstrap.Modal.getOrCreateInstance(locModalEl).show();
      }
    }
  });
}

// ─── Initialization ───

function initPage() {

  // Mode 1: A specific theater was selected
  if (selectedTheaterId) {
    fetchSelectedTheaterShows();
    return;
  }

  // Mode 2: Existing movie/nearby theater flow
  const initialCity = getSelectedCity();

  if (initialCity) {
    fetchTheatersByCity(initialCity, getSelectedState());
  } else {
    setVisibility({ empty: true });

    if (emptyStateTitle) {
      emptyStateTitle.textContent = 'Select Your Location';
    }

    if (emptyStateMsg) {
      emptyStateMsg.textContent =
        'Please select your city in the navbar above to browse theaters in your area.';
    }

    if (emptyActions) {
      emptyActions.style.display = 'flex';
    }
  }
}

// function initPage() {
//   const initialCity = getSelectedCity();

//   if (initialCity) {
//     fetchTheatersByCity(initialCity, getSelectedState());
//   } else {
//     setVisibility({ empty: true });
//     if (emptyStateTitle) emptyStateTitle.textContent = "Select Your Location";
//     if (emptyStateMsg)
//       emptyStateMsg.textContent =
//         "Please select your city in the navbar above to browse theaters in your area.";
//     if (emptyActions) emptyActions.style.display = "flex";
//   }
// }

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPage);
} else {
  initPage();
}
