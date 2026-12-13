// GoldenFrames Manager Dashboard JS
document.addEventListener("DOMContentLoaded", () => {
  const fmtInr = (paise) =>
    "₹" +
    (Number(paise || 0) / 100).toLocaleString("en-IN", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });

  // Mobile sidebar toggle
  const sidebarToggle = document.getElementById("sidebarToggle");
  const sidebar = document.querySelector(".sidebar");
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener("click", () => sidebar.classList.toggle("show"));
  }

  let activeScheduleFilter = "today";
  let activeScreenId = "all";

  function renderKycBanner(kyc) {
    const card = document.getElementById("kycCard");
    if (!kyc || kyc.showBanner === false || kyc.bannerState === "none") {
      if (card) card.classList.add("d-none");
      return;
    }
    if (card) card.classList.remove("d-none");
    const iconBox = document.getElementById("kycIconBox");
    const title = document.getElementById("kycTitle");
    const desc = document.getElementById("kycDesc");
    const pill = document.getElementById("kycStatusPill");
    const btn = document.getElementById("kycActionBtn");

    if (title) title.textContent = kyc.title || "Verification Status";
    if (desc) desc.textContent = kyc.description || "";
    if (pill) pill.textContent = kyc.badgeLabel || "";
    if (btn) {
      btn.textContent = kyc.actionLabel || "View Theaters";
      btn.href = kyc.actionUrl || "/manager/theaters";
    }
    if (!card) return;

    const state = kyc.bannerState || kyc.kycStatus;
    if (state === "approved") {
      card.style.borderColor = "#86efac";
      card.style.background = "#f0fdf4";
      if (pill) { pill.style.background = "#dcfce7"; pill.style.color = "#166534"; }
      if (iconBox) { iconBox.style.background = "#dcfce7"; iconBox.style.color = "#16a34a"; }
    } else if (state === "rejected") {
      card.style.borderColor = "#fca5a5";
      card.style.background = "#fef2f2";
      if (pill) { pill.style.background = "#fee2e2"; pill.style.color = "#991b1b"; }
      if (iconBox) { iconBox.style.background = "#fee2e2"; iconBox.style.color = "#dc2626"; }
    } else if (state === "mixed") {
      card.style.borderColor = "#bfdbfe";
      card.style.background = "#eff6ff";
      if (pill) { pill.style.background = "#dbeafe"; pill.style.color = "#1e40af"; }
      if (iconBox) { iconBox.style.background = "#dbeafe"; iconBox.style.color = "#2563eb"; }
    } else if (state === "pending") {
      card.style.borderColor = "#fde68a";
      card.style.background = "#fffbeb";
      if (pill) { pill.style.background = "#fef3c7"; pill.style.color = "#92400e"; }
      if (iconBox) { iconBox.style.background = "#fef3c7"; iconBox.style.color = "#d97706"; }
    } else {
      card.style.borderColor = "#e2e8f0";
      card.style.background = "#f8fafc";
      if (pill) { pill.style.background = "#e2e8f0"; pill.style.color = "#334155"; }
      if (iconBox) { iconBox.style.background = "#e2e8f0"; iconBox.style.color = "#475569"; }
    }
  }

  function renderBestTheaters(theaters) {
    const container = document.getElementById("bestTheatersContainer");
    if (!container) return;
    if (!theaters || theaters.length === 0) {
      container.innerHTML =
        '<div class="text-muted small py-4 text-center" style="grid-column: 1 / -1;">No theaters found for your account yet.</div>';
      return;
    }

    container.innerHTML = theaters
      .map(
        (t) => `
        <div class="theater-perf-card">
          <div class="theater-perf-banner">
            ${
              t.banner
                ? `<img src="${t.banner}" alt="${t.name}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                   <div class="theater-banner-fallback" style="display:none;"><i class="fa-solid fa-film fa-2x"></i><span>GoldenFrames</span></div>`
                : `<div class="theater-banner-fallback"><i class="fa-solid fa-film fa-2x"></i><span>GoldenFrames</span></div>`
            }
            <span class="theater-rank-badge">#${t.rank}</span>
          </div>
          <div class="theater-perf-body">
            <div class="theater-perf-name">${t.name}</div>
            <div class="theater-perf-loc"><i class="fa-solid fa-location-dot me-1"></i>${t.city || ""}</div>
            <div class="theater-perf-metrics">
              <div>
                <div class="tp-metric-lbl">Revenue</div>
                <div class="tp-metric-val">${fmtInr(t.netRevenuePaise)}</div>
              </div>
              <div>
                <div class="tp-metric-lbl">Tickets Sold</div>
                <div class="tp-metric-val">${Number(t.ticketsSold || 0).toLocaleString("en-IN")}</div>
              </div>
              <div>
                <div class="tp-metric-lbl">Occupancy</div>
                <div class="tp-metric-val">${t.occupancyPct || 0}%</div>
              </div>
              <div>
                <div class="tp-metric-lbl">Completed Shows</div>
                <div class="tp-metric-val">${t.completedShows || 0}</div>
              </div>
            </div>
          </div>
        </div>
      `
      )
      .join("");
  }

  function renderSchedule(shows, screens) {
    const screenSelect = document.getElementById("scheduleScreenSelect");
    if (screenSelect && Array.isArray(screens) && screenSelect.options.length <= 1) {
      screens.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s._id;
        opt.textContent = `${s.theater ? s.theater.name + " • " : ""}${s.name}`;
        screenSelect.appendChild(opt);
      });
    }

    const tbody = document.getElementById("scheduleTableBody");
    if (!tbody) return;
    if (!shows || shows.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="text-center py-4 text-muted">No shows found for the selected filter.</td></tr>';
      return;
    }

    tbody.innerHTML = shows
      .map((sh) => {
        const pct = sh.occupancyPct || 0;
        const fillClass = pct >= 85 ? "fill-red" : pct >= 50 ? "fill-green" : "fill-dark";
        const badgeClass =
          sh.status === "housefull"
            ? "badge-housefull"
            : sh.status === "completed"
            ? "badge-upcoming"
            : "badge-active";
        const dtStr = sh.showDate
          ? new Date(sh.showDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
          : "";
        return `
          <tr>
            <td class="movie-title-cell">${sh.movieTitle}</td>
            <td class="screen-name-cell">${sh.theaterName} &bull; ${sh.screenName}</td>
            <td class="time-cell">${dtStr} &bull; ${sh.startTime || ""}</td>
            <td class="booked-cell">${sh.bookedSeats}/${sh.bookableSeats} (${sh.availableSeats} avail)</td>
            <td>
              <div class="progress-bar-container">
                <div class="progress-fill ${fillClass}" style="width: ${pct}%;"></div>
              </div>
            </td>
            <td><span class="status-badge ${badgeClass} text-capitalize">${sh.status}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  function renderOccupancy(occ) {
    const circle = document.getElementById("occSvgCircle");
    const pctEl = document.getElementById("occAvgPct");
    const peakEl = document.getElementById("occPeakTime");
    const busyEl = document.getElementById("occBusiestDay");
    const summaryEl = document.getElementById("occSeatSummary");

    if (!occ) {
      if (circle) {
        circle.style.strokeDasharray = "100, 100";
        circle.style.strokeDashoffset = "100";
        circle.style.opacity = "0";
      }
      if (pctEl) pctEl.textContent = "0%";
      if (summaryEl) summaryEl.textContent = "Occupancy data unavailable";
      return;
    }

    const rawPct = Number(occ.avgOccupancyPct);
    const pct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0;
    const displayPct = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);

    if (circle) {
      circle.style.strokeDasharray = "100, 100";
      circle.style.strokeDashoffset = String(100 - pct);
      circle.style.opacity = pct > 0 ? "1" : "0";
    }
    if (pctEl) pctEl.textContent = `${displayPct}%`;
    if (peakEl) peakEl.textContent = occ.peakShowtime || "—";
    if (busyEl) busyEl.textContent = occ.busiestDay || "—";
    if (summaryEl) {
      const totalSeats = Number(occ.totalBookableSeats || 0);
      const bookedSeats = Number(occ.occupiedSeats || 0);
      summaryEl.textContent =
        totalSeats > 0
          ? `${bookedSeats.toLocaleString("en-IN")} / ${totalSeats.toLocaleString("en-IN")} sellable seats booked`
          : "No active shows in selected period";
    }
  }

  function renderActivity(activities) {
    const list = document.getElementById("mgrActivityList");
    if (!list) return;
    if (!activities || activities.length === 0) {
      list.innerHTML = '<div class="text-muted small py-4 text-center">No recent activity for your theaters.</div>';
      return;
    }
    list.innerHTML = activities
      .map(
        (a) => `
        <div class="activity-item">
          <div class="activity-avatar">${a.initials || "GF"}</div>
          <div class="activity-details">
            <div class="activity-main-text">${a.title}</div>
            <div class="activity-subtext">${a.subtitle}</div>
            <div class="activity-time">${new Date(a.timestamp).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
          </div>
        </div>
      `
      )
      .join("");
  }

  async function loadDashboard() {
    try {
      const res = await fetch("/manager/dashboard/data", { headers: { Accept: "application/json" } });
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const c = data.cards || {};
      document.getElementById("mgrTotalTheaters").textContent = Number(c.totalTheaters || 0).toLocaleString("en-IN");
      document.getElementById("mgrTotalScreens").textContent = Number(c.totalScreens || 0).toLocaleString("en-IN");
      document.getElementById("mgrTodaysShows").textContent = Number(c.todaysShows || 0).toLocaleString("en-IN");
      document.getElementById("mgrTicketsToday").textContent = Number(c.ticketsToday || 0).toLocaleString("en-IN");

      renderKycBanner(data.kyc);
      renderBestTheaters(data.bestTheaters?.theaters || []);
      renderSchedule(data.schedule?.shows || [], data.schedule?.screens || []);
      renderOccupancy(data.occupancy);
      renderActivity(data.recentActivity || []);
    } catch (err) {
      console.error("Failed to load manager dashboard:", err);
      renderOccupancy(null);
    }
  }

  // Best Performing Theaters period filter
  const btPeriod = document.getElementById("bestTheaterPeriod");
  const btCustomWrap = document.getElementById("bestTheaterCustomWrap");
  const btnBtApply = document.getElementById("btnBtApply");

  async function refreshBestTheaters(period, startDate, endDate) {
    const params = new URLSearchParams({ period });
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    const [btRes, occRes] = await Promise.all([
      fetch("/manager/dashboard/best-performing-theaters?" + params.toString()),
      fetch("/manager/dashboard/occupancy?" + params.toString()),
    ]);
    const btData = await btRes.json();
    const occData = await occRes.json();
    if (btRes.ok && btData.success) renderBestTheaters(btData.theaters || []);
    if (occRes.ok && occData.success) renderOccupancy(occData.occupancy);
  }

  if (btPeriod) {
    btPeriod.addEventListener("change", () => {
      const val = btPeriod.value;
      if (btCustomWrap) {
        btCustomWrap.classList.toggle("d-none", val !== "custom");
        btCustomWrap.classList.toggle("d-flex", val === "custom");
      }
      if (val !== "custom") refreshBestTheaters(val);
    });
  }
  if (btnBtApply) {
    btnBtApply.addEventListener("click", () => {
      const s = document.getElementById("btStartDate").value;
      const e = document.getElementById("btEndDate").value;
      if (!s || !e || e < s) {
        const existing = document.getElementById("gfDashRangeAlert");
        if (existing) existing.remove();
        const el = document.createElement("div");
        el.id = "gfDashRangeAlert";
        el.className = "alert alert-danger d-flex align-items-center gap-2 shadow-lg border-0";
        el.setAttribute("role", "alert");
        el.style.cssText = "position:fixed;top:20px;right:20px;z-index:1060;max-width:380px;border-radius:12px;";
        el.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i><span>Please select a valid custom date range.</span>';
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 4000);
        return;
      }
      refreshBestTheaters("custom", s, e);
    });
  }

  // Live Show Schedule filters
  async function refreshSchedule() {
    const params = new URLSearchParams({
      filter: activeScheduleFilter,
      screenId: activeScreenId,
    });
    const res = await fetch("/manager/dashboard/show-schedule?" + params.toString());
    const data = await res.json();
    if (res.ok && data.success) renderSchedule(data.shows || [], null);
  }

  document.querySelectorAll(".filter-btn[data-schedule-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn[data-schedule-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeScheduleFilter = btn.dataset.scheduleFilter;
      refreshSchedule();
    });
  });

  const screenSelect = document.getElementById("scheduleScreenSelect");
  if (screenSelect) {
    screenSelect.addEventListener("change", () => {
      activeScreenId = screenSelect.value || "all";
      refreshSchedule();
    });
  }

  loadDashboard();
});
