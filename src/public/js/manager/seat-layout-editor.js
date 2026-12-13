/**
 * GoldenFrames — Interactive Seat Layout Grid Editor
 * Robust client-side engine for variable row lengths, category painting,
 * horizontal multi-seat drag selection, aisle controls, blocked seats,
 * live statistics, undo history, draft saving, and publishing.
 */

(function () {
  "use strict";

  // State object
  const state = {
    theaterId: null,
    screenId: null,
    screen: null,
    layout: null,
    categories: [],
    selectedSeatIds: new Set(), // stores seatId or cellKey
    selectedColumnIndex: null, // index of explicitly selected column (0-indexed)
    selectedColumnIndices: new Set(), // set of column indices selected (for additive multi-select)
    undoStack: [],
    maxUndo: 20,
    zoomLevel: 1.0,
    defaultAisleWidth: 1.0,
  };

  // Horizontal row drag selection state
  const seatDragState = {
    isDown: false,
    isDragging: false,
    startRowIdx: -1,
    startColIdx: -1,
    currentColIdx: -1,
    startKey: null,
    isAdditive: false,
    initialSelection: new Set(),
    startX: 0,
    startY: 0,
  };

  let justHandledPointerGesture = false;

  // DOM Elements cache
  let dom = {};

  document.addEventListener("DOMContentLoaded", () => {
    initDomReferences();
    extractRouteParams();
    if (state.theaterId && state.screenId) {
      loadLayoutData();
    } else {
      showToast("Missing theater or screen ID in page context", "danger");
    }
  });

  function initDomReferences() {
    dom = {
      canvasWrapper: document.getElementById("canvasWrapper"),
      scrollArea: document.getElementById("seatingGridScrollArea"),
      matrixContainer: document.getElementById("gridMatrixContainer"),
      marquee: document.getElementById("selectionMarquee"),
      tooltip: document.getElementById("seatTooltip"),

      // Zoom
      zoomInBtn: document.getElementById("zoomInBtn"),
      zoomOutBtn: document.getElementById("zoomOutBtn"),
      zoomResetBtn: document.getElementById("zoomResetBtn"),
      zoomIndicator: document.getElementById("zoomIndicator"),

      // Selection actions
      selectAllBtn: document.getElementById("selectAllBtn"),
      clearSelectionBtn: document.getElementById("clearSelectionBtn"),
      selectionCountPill: document.getElementById("selectionCountPill"),

      // Properties panel
      propSelectionTitle: document.getElementById("propSelectionTitle"),
      propEmptyState: document.getElementById("propEmptyState"),
      propContent: document.getElementById("propContent"),
      propAisleCallout: document.getElementById("propAisleCallout"),
      propCategorySection: document.getElementById("propCategorySection"),
      propPriceSection: document.getElementById("propPriceSection"),
      propBlockedSection: document.getElementById("propBlockedSection"),
      categoryPainterGroup: document.getElementById("categoryPainterGroup"),
      customPriceInput: document.getElementById("customPriceInput"),
      applyPriceBtn: document.getElementById("applyPriceBtn"),
      resetPriceBtn: document.getElementById("resetPriceBtn"),
      toggleBlockBtn: document.getElementById("toggleBlockBtn"),

      // Dedicated Aisle Controls
      aisleControlsSection: document.getElementById("aisleControlsSection"),
      aisleWidthSelect: document.getElementById("aisleWidthSelect"),
      aisleWidthDisplayBadge: document.getElementById("aisleWidthDisplayBadge"),
      insertAisleBeforeBtn: document.getElementById("insertAisleBeforeBtn"),
      insertAisleAfterBtn: document.getElementById("insertAisleAfterBtn"),
      insertColumnAisleBtn: document.getElementById("insertColumnAisleBtn"),
      removeAisleBtn: document.getElementById("removeAisleBtn"),
      aisleValidationNotice: document.getElementById("aisleValidationNotice"),
      aisleValidationText: document.getElementById("aisleValidationText"),
      addVerticalAisleBtn: document.getElementById("addVerticalAisleBtn"),

      // Row & Column tools
      addRowBtn: document.getElementById("addRowBtn"),
      removeRowBtn: document.getElementById("removeRowBtn"),
      addSeatToRowBtn: document.getElementById("addSeatToRowBtn"),
      removeSeatFromRowBtn: document.getElementById("removeSeatFromRowBtn"),
      addColumnBtn: document.getElementById("addColumnBtn"),
      removeColumnBtn: document.getElementById("removeColumnBtn"),
      rowSelectTarget: document.getElementById("rowSelectTarget"),

      // Header actions
      undoBtn: document.getElementById("undoBtn"),
      saveDraftBtn: document.getElementById("saveDraftBtn"),
      previewBtn: document.getElementById("previewBtn"),
      publishBtn: document.getElementById("publishBtn"),
      statusBadgeContainer: document.getElementById("statusBadgeContainer"),

      // Live Stats
      statActiveSeats: document.getElementById("statActiveSeats"),
      statBlockedSeats: document.getElementById("statBlockedSeats"),
      statAisleSpaces: document.getElementById("statAisleSpaces"),
      statTotalSeats: document.getElementById("statTotalSeats"),
      statEstRevenue: document.getElementById("statEstRevenue"),
      categoryProgressBar: document.getElementById("categoryProgressBar"),
      categoryLegendContainer: document.getElementById(
        "categoryLegendContainer",
      ),

      // Modals
      previewModalEl: document.getElementById("previewLayoutModal"),
      publishModalEl: document.getElementById("publishConfirmModal"),
      publishConfirmBtn: document.getElementById("publishConfirmBtn"),
      publishSummaryText: document.getElementById("publishSummaryText"),
    };

    bindEventListeners();
  }

  function extractRouteParams() {
    const metaContainer = document.getElementById("seatEditorApp");
    if (metaContainer) {
      state.theaterId = metaContainer.dataset.theaterId;
      state.screenId = metaContainer.dataset.screenId;
    }
  }

  function bindEventListeners() {
    // Zoom controls
    if (dom.zoomInBtn)
      dom.zoomInBtn.addEventListener("click", () => changeZoom(0.1));
    if (dom.zoomOutBtn)
      dom.zoomOutBtn.addEventListener("click", () => changeZoom(-0.1));
    if (dom.zoomResetBtn)
      dom.zoomResetBtn.addEventListener("click", () => setZoom(1.0));

    // Selection buttons
    if (dom.selectAllBtn)
      dom.selectAllBtn.addEventListener("click", selectAllSeats);
    if (dom.clearSelectionBtn)
      dom.clearSelectionBtn.addEventListener("click", clearSelection);

    // Header actions
    if (dom.undoBtn) dom.undoBtn.addEventListener("click", handleUndo);
    if (dom.saveDraftBtn)
      dom.saveDraftBtn.addEventListener("click", () => saveDraft(false));
    if (dom.previewBtn)
      dom.previewBtn.addEventListener("click", openPreviewModal);
    if (dom.publishBtn)
      dom.publishBtn.addEventListener("click", openPublishModal);
    if (dom.publishConfirmBtn)
      dom.publishConfirmBtn.addEventListener("click", handlePublishConfirm);

    // Property panel actions
    if (dom.applyPriceBtn)
      dom.applyPriceBtn.addEventListener("click", handleApplyCustomPrice);
    if (dom.resetPriceBtn)
      dom.resetPriceBtn.addEventListener("click", handleResetCustomPrice);
    if (dom.toggleBlockBtn)
      dom.toggleBlockBtn.addEventListener("click", handleToggleBlock);

    // Dedicated Aisle controls
    if (dom.insertAisleBeforeBtn)
      dom.insertAisleBeforeBtn.addEventListener(
        "click",
        handleInsertAisleBefore,
      );
    if (dom.insertAisleAfterBtn)
      dom.insertAisleAfterBtn.addEventListener("click", handleInsertAisleAfter);
    if (dom.insertColumnAisleBtn)
      dom.insertColumnAisleBtn.addEventListener(
        "click",
        handleInsertColumnAisle,
      );
    if (dom.removeAisleBtn)
      dom.removeAisleBtn.addEventListener("click", handleRemoveAisle);
    if (dom.aisleWidthSelect)
      dom.aisleWidthSelect.addEventListener("change", handleAisleWidthChange);
    if (dom.addVerticalAisleBtn)
      dom.addVerticalAisleBtn.addEventListener(
        "click",
        handleInsertVerticalAisle,
      );

    // When the row dropdown changes, clear any stale aisle-block selection
    // so the previous aisle boundary does not override the new dropdown choice.
    if (dom.rowSelectTarget) {
      dom.rowSelectTarget.addEventListener("change", () => {
        // Only clear if the current selection is entirely horizontal aisle blocks
        let allHorizontalAisle = state.selectedSeatIds.size > 0;
        state.selectedSeatIds.forEach((k) => {
          const info = findCellByKey(k);
          if (!info || !info.isHorizontalAisle) allHorizontalAisle = false;
        });
        if (allHorizontalAisle) {
          clearSelection();
          updatePropertiesPanel();
        }
      });
    }

    // Row & Column management actions
    if (dom.addRowBtn) dom.addRowBtn.addEventListener("click", handleAddRow);
    if (dom.removeRowBtn)
      dom.removeRowBtn.addEventListener("click", handleRemoveRow);
    if (dom.addSeatToRowBtn)
      dom.addSeatToRowBtn.addEventListener("click", handleAddSeatToRow);
    if (dom.removeSeatFromRowBtn)
      dom.removeSeatFromRowBtn.addEventListener(
        "click",
        handleRemoveSeatFromRow,
      );
    if (dom.addColumnBtn)
      dom.addColumnBtn.addEventListener("click", handleAddColumn);
    if (dom.removeColumnBtn)
      dom.removeColumnBtn.addEventListener("click", handleRemoveColumn);

    // Horizontal multi-seat row drag selection (Pointer Events)
    if (dom.matrixContainer) {
      dom.matrixContainer.addEventListener(
        "pointerdown",
        handleSeatPointerDown,
      );
    }
    window.addEventListener("pointermove", handleSeatPointerMove, {
      passive: false,
    });
    window.addEventListener("pointerup", handleSeatPointerUp);
    window.addEventListener("pointercancel", handleSeatPointerUp);

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveDraft(false);
      } else if (e.key === "Escape") {
        clearSelection();
      }
    });

    // Background Marquee drag-selection on empty space
    setupMarqueeSelection();
  }

  // -------------------------------------------------------------
  // Data Loading
  // -------------------------------------------------------------
  async function loadLayoutData() {
    showLoadingSpinner(true);
    try {
      const url = `/manager/theaters/${state.theaterId}/screens/${state.screenId}/layout/data`;
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to fetch layout data");
      }

      state.screen = data.screen;
      // Prefer draft layout for editing; if no draft, use published layout
      state.layout = data.draftLayout || data.publishedLayout;
      state.categories = state.layout?.categories || [
        {
          categoryId: "standard",
          name: "Standard",
          price: 150,
          color: "#3b82f6",
        },
        {
          categoryId: "premium",
          name: "Premium",
          price: 220,
          color: "#10b981",
        },
        { categoryId: "vip", name: "VIP", price: 320, color: "#f59e0b" },
        {
          categoryId: "recliner",
          name: "Recliner",
          price: 420,
          color: "#ec4899",
        },
      ];

      // Assign stable in-memory keys for any aisle cells that do not have physical seat IDs
      ensureAisleKeys();

      updateStatusBadge(data.publishedLayout, data.draftLayout);
      renderCategoryChips();
      populateRowSelector();
      renderGrid();
      updateLiveStats();
      clearSelection();

      // Clear undo stack on initial clean load
      state.undoStack = [];
      updateUndoButtonState();
    } catch (err) {
      console.error("Error loading seat layout:", err);
      showToast(err.message || "Error loading seat layout", "danger");
    } finally {
      showLoadingSpinner(false);
    }
  }

  function ensureAisleKeys() {
    if (!state.layout) return;
    if (!Array.isArray(state.layout.rowAisles)) {
      state.layout.rowAisles = [];
    }
    state.layout.rowAisles.forEach((aisle, idx) => {
      if (!aisle.id) {
        aisle.id = `row-aisle-${aisle.afterRowIndex}-${idx}-${Date.now()}`;
      }
      if (!Array.isArray(aisle.removedCols)) {
        aisle.removedCols = [];
      }
    });
    if (Array.isArray(state.layout.rows)) {
      state.layout.rows.forEach((row, rIdx) => {
        if (Array.isArray(row.seats)) {
          row.seats.forEach((seat, cIdx) => {
            if (
              (seat.type === "aisle" || seat.type === "space") &&
              !seat._aisleKey
            ) {
              seat._aisleKey = `aisle_r${rIdx}_c${cIdx}_${Math.random().toString(36).substr(2, 6)}`;
            }
          });
        }
      });
    }
  }

  function getCellKey(seat, rIdx, cIdx) {
    if (seat.seatId) return seat.seatId;
    if (!seat._aisleKey) {
      seat._aisleKey = `aisle_r${rIdx}_c${cIdx}_${Math.random().toString(36).substr(2, 6)}`;
    }
    return seat._aisleKey;
  }

  function findCellByKey(key) {
    if (!state.layout) {
      return { row: null, seat: null, rIdx: -1, cIdx: -1 };
    }
    if (Array.isArray(state.layout.rows)) {
      for (let r = 0; r < state.layout.rows.length; r++) {
        const row = state.layout.rows[r];
        if (Array.isArray(row.seats)) {
          for (let c = 0; c < row.seats.length; c++) {
            const seat = row.seats[c];
            const cellKey = getCellKey(seat, r, c);
            if (cellKey === key || (seat.seatId && seat.seatId === key)) {
              return { row, seat, rIdx: r, cIdx: c, isHorizontalAisle: false };
            }
          }
        }
      }
    }
    if (Array.isArray(state.layout.rowAisles)) {
      for (const aisle of state.layout.rowAisles) {
        let cIdx = -1;
        let match = false;
        if (typeof key === "string") {
          const prefixWithId = `row_aisle_${aisle.id}_c`;
          const prefixWithBoundary = `row_aisle_${aisle.afterRowIndex}_c`;
          if (aisle.id && key.startsWith(prefixWithId)) {
            cIdx = parseInt(key.slice(prefixWithId.length), 10);
            match = true;
          } else if (key.startsWith(prefixWithBoundary)) {
            cIdx = parseInt(key.slice(prefixWithBoundary.length), 10);
            match = true;
          }
        }
        if (match && !isNaN(cIdx) && cIdx >= 0) {
          if (Array.isArray(aisle.removedCols) && aisle.removedCols.includes(cIdx)) {
            continue;
          }
          const block = {
            type: "aisle",
            aisleWidth: aisle.aisleWidth || 1,
            afterRowIndex: aisle.afterRowIndex,
            colIndex: cIdx,
            _aisleKey: key,
          };
          return {
            row: null,
            rowAisle: aisle,
            seat: block,
            rIdx: aisle.afterRowIndex,
            cIdx: cIdx,
            isHorizontalAisle: true,
          };
        }
      }
    }
    return { row: null, seat: null, rIdx: -1, cIdx: -1 };
  }

  function updateStatusBadge(published, draft) {
    if (!dom.statusBadgeContainer) return;
    let html = "";
    if (published) {
      html += `<span class="layout-badge badge-published"><i class="fa-solid fa-check"></i> Published v${published.version}</span>`;
      if (draft) {
        html += `<span class="layout-badge badge-draft"><i class="fa-solid fa-pen-ruler"></i> Unsaved Draft (v${draft.version})</span>`;
      }
    } else if (draft) {
      html += `<span class="layout-badge badge-draft"><i class="fa-solid fa-pen-ruler"></i> Draft Only (v${draft.version})</span>`;
    } else {
      html += `<span class="layout-badge badge-draft"><i class="fa-solid fa-clock"></i> New Layout</span>`;
    }
    dom.statusBadgeContainer.innerHTML = html;
  }

  // -------------------------------------------------------------
  // Grid Rendering
  // -------------------------------------------------------------
  function renderGrid() {
    if (
      !dom.matrixContainer ||
      !state.layout ||
      !Array.isArray(state.layout.rows)
    )
      return;

    dom.matrixContainer.innerHTML = "";

    const maxCols = state.layout.rows.reduce(
      (max, r) =>
        Array.isArray(r.seats) && r.seats.length > max ? r.seats.length : max,
      0,
    );

    // Compute track width for each column position (index 0 to maxCols - 1)
    const trackWidths = [];
    for (let c = 0; c < maxCols; c++) {
      let maxAisleWidth = 1.0;
      let hasCustomAisle = false;
      state.layout.rows.forEach((r) => {
        const s = r.seats ? r.seats[c] : null;
        if (s && (s.type === "aisle" || s.type === "space")) {
          const w = s.aisleWidth != null ? s.aisleWidth : 1.0;
          if (w > maxAisleWidth) maxAisleWidth = w;
          hasCustomAisle = true;
        }
      });
      if (hasCustomAisle && maxAisleWidth !== 1.0) {
        trackWidths.push(`calc(34px * ${maxAisleWidth})`);
      } else {
        trackWidths.push("34px");
      }
    }

    // Set shared CSS Grid template on matrix container
    const gridColsCss = `32px ${trackWidths.join(" ")} 32px`;
    dom.matrixContainer.style.setProperty("--grid-template-cols", gridColsCss);

    // 1. Column Headers Row (pinned above the seating grid, sharing identical column tracks)
    if (maxCols > 0) {
      const headerRowEl = createColumnHeaderRow(maxCols);
      dom.matrixContainer.appendChild(headerRowEl);
    }

    // 2. Seating Grid Rows
    state.layout.rows.forEach((row, rIdx) => {
      const rowEl = document.createElement("div");
      rowEl.className = "grid-row";
      rowEl.dataset.rowIndex = rIdx;

      // Left Row Label (grid-column: 1)
      const leftLabel = createRowLabelButton(row, rIdx);
      leftLabel.style.gridColumn = "1";
      rowEl.appendChild(leftLabel);

      // Seats & Aisles in row (grid-column: cIdx + 2)
      if (Array.isArray(row.seats)) {
        row.seats.forEach((seat, cIdx) => {
          const seatEl = createSeatElement(row, seat, rIdx, cIdx);
          seatEl.style.gridColumn = String(cIdx + 2);

          // If horizontal aisle(s) above rIdx were deleted at cIdx,
          // shift this seat up so the seats above and below join naturally without leaving an empty gap
          let totalShiftPx = 0;
          if (Array.isArray(state.layout.rowAisles)) {
            state.layout.rowAisles.forEach((aisle) => {
              if (
                Number(aisle.afterRowIndex) < rIdx &&
                Array.isArray(aisle.removedCols) &&
                aisle.removedCols.includes(cIdx)
              ) {
                const aisleW = Number(aisle.aisleWidth) || 1;
                // Height of aisle row (34px * aisleW) + row gap (0.55rem, i.e. 8.8px)
                totalShiftPx += (34 * aisleW) + 8.8;
              }
            });
          }

          if (totalShiftPx > 0) {
            seatEl.style.transform = `translateY(-${totalShiftPx}px)`;
          }

          rowEl.appendChild(seatEl);
        });
      }

      // Right Row Label (pinned to track maxCols + 2 for uniform right alignment)
      const rightLabel = createRowLabelButton(row, rIdx);
      rightLabel.style.gridColumn = String(maxCols + 2);
      rowEl.appendChild(rightLabel);

      dom.matrixContainer.appendChild(rowEl);

      // Insert a row-boundary horizontal aisle after this row, if one exists
      const rowAisle = state.layout.rowAisles?.find(
        (aisle) => Number(aisle.afterRowIndex) === rIdx,
      );

      if (rowAisle) {
        if (!rowAisle.id) {
          rowAisle.id = `row-aisle-${rIdx}-${Date.now()}`;
        }

        const aisleRow = document.createElement("div");
        aisleRow.className = "grid-row horizontal-aisle-row";
        aisleRow.dataset.afterRowIndex = rIdx;
        aisleRow.dataset.aisleId = rowAisle.id;
        aisleRow.style.setProperty("--aisle-width", rowAisle.aisleWidth || 1);

        // Track 1: empty spacer matching left row label width (NOT part of the aisle)
        const leftSpacer = document.createElement("div");
        leftSpacer.className = "row-label-spacer";
        leftSpacer.style.gridColumn = "1";
        leftSpacer.setAttribute("aria-hidden", "true");
        aisleRow.appendChild(leftSpacer);

        // Individual small blocks: one aligned to each seat column
        for (let c = 0; c < maxCols; c++) {
          const isRemoved =
            Array.isArray(rowAisle.removedCols) &&
            rowAisle.removedCols.includes(c);

          if (isRemoved) {
            // Render an invisible, non-interactive spacer so grid columns remain aligned
            const placeholder = document.createElement("div");
            placeholder.className = "row-label-spacer";
            placeholder.style.gridColumn = String(c + 2);
            placeholder.style.visibility = "hidden";
            placeholder.style.pointerEvents = "none";
            placeholder.setAttribute("aria-hidden", "true");
            aisleRow.appendChild(placeholder);
            continue;
          }

          const cellKey = `row_aisle_${rowAisle.id}_c${c}`;
          const aisleCell = document.createElement("div");
          aisleCell.className = "seat-cell type-aisle horizontal-aisle-cell";
          aisleCell.dataset.type = "aisle";
          aisleCell.dataset.cellKey = cellKey;
          aisleCell.dataset.rowIndex = rIdx;
          aisleCell.dataset.colIndex = c;
          aisleCell.dataset.afterRowIndex = rIdx;
          aisleCell.dataset.aisleId = rowAisle.id;
          aisleCell.style.gridColumn = String(c + 2);
          aisleCell.style.setProperty("--aisle-width", rowAisle.aisleWidth || 1);
          aisleCell.setAttribute("role", "button");
          aisleCell.setAttribute("tabindex", "0");
          aisleCell.title = `Horizontal Aisle (Col ${c + 1}, ${rowAisle.aisleWidth || 1}x Width) — Click to select, configure width or remove`;

          // If horizontal aisle(s) above rIdx were deleted at c, shift this block too
          let prevShiftPx = 0;
          if (Array.isArray(state.layout.rowAisles)) {
            state.layout.rowAisles.forEach((prevAisle) => {
              if (
                Number(prevAisle.afterRowIndex) < rIdx &&
                Array.isArray(prevAisle.removedCols) &&
                prevAisle.removedCols.includes(c)
              ) {
                const prevW = Number(prevAisle.aisleWidth) || 1;
                prevShiftPx += (34 * prevW) + 8.8;
              }
            });
          }
          if (prevShiftPx > 0) {
            aisleCell.style.transform = `translateY(-${prevShiftPx}px)`;
          }

          if (state.selectedSeatIds.has(cellKey)) {
            aisleCell.classList.add("selected");
          }

          aisleCell.addEventListener("click", (e) => {
            e.stopPropagation();
            if (justHandledPointerGesture) return;
            handleHorizontalAisleCellClick(
              rowAisle,
              rIdx,
              c,
              Boolean(e.ctrlKey || e.metaKey || e.shiftKey),
            );
          });

          aisleRow.appendChild(aisleCell);
        }

        // Track maxCols + 2: empty spacer matching right row label width (NOT part of the aisle)
        const rightSpacer = document.createElement("div");
        rightSpacer.className = "row-label-spacer";
        rightSpacer.style.gridColumn = String(maxCols + 2);
        rightSpacer.setAttribute("aria-hidden", "true");
        aisleRow.appendChild(rightSpacer);

        dom.matrixContainer.appendChild(aisleRow);
      }
    });

    populateRowSelector();
    updateSelectionVisuals();
  }

  function createColumnHeaderRow(maxCols) {
    const headerRow = document.createElement("div");
    headerRow.className = "grid-columns-header-row";

    // Left corner spacer (aligned with left row letters)
    const leftCorner = document.createElement("div");
    leftCorner.className = "column-header-corner-spacer";
    leftCorner.style.gridColumn = "1";
    leftCorner.title = "Auditorium Grid";
    headerRow.appendChild(leftCorner);

    // Determine sequential physical seat column numbers
    // Aisle columns spanning all rows do not receive physical seat numbers
    let currentPhysicalCol = 1;

    for (let c = 0; c < maxCols; c++) {
      // Check if this column is a full aisle walkway across all rows
      const isPureAisleCol =
        state.layout.rows.length > 0 &&
        state.layout.rows.every((r) => {
          const s = r.seats ? r.seats[c] : null;
          return !s || s.type === "aisle" || s.type === "space";
        });

      if (isPureAisleCol) {
        // Pure aisle column: render walkway spacer without physical seat number
        const aisleSpacer = document.createElement("div");
        aisleSpacer.className = "column-header-aisle-spacer";
        aisleSpacer.dataset.colIndex = c;
        aisleSpacer.style.gridColumn = String(c + 2);
        aisleSpacer.title = `Aisle Walkway Column ${c + 1} — Click to select aisle column`;
        aisleSpacer.innerHTML =
          '<i class="fa-solid fa-arrows-split-up-and-left"></i>';

        if (state.selectedColumnIndices && state.selectedColumnIndices.has(c)) {
          aisleSpacer.classList.add("selected");
        }

        aisleSpacer.addEventListener("click", (e) => {
          e.stopPropagation();
          handleColumnHeaderClick(c, Boolean(e.ctrlKey || e.metaKey));
        });

        headerRow.appendChild(aisleSpacer);
      } else {
        // Physical seat column: check if seats in column c have explicit seatNumber
        let colNum = null;
        for (let r = 0; r < state.layout.rows.length; r++) {
          const s = state.layout.rows[r].seats
            ? state.layout.rows[r].seats[c]
            : null;
          if (
            s &&
            (s.type === "seat" || s.type === "blocked") &&
            s.seatNumber
          ) {
            colNum = s.seatNumber;
            break;
          }
        }
        if (colNum === null) {
          colNum = currentPhysicalCol;
        }
        currentPhysicalCol++;

        const colBtn = document.createElement("button");
        colBtn.type = "button";
        colBtn.className = "column-header-btn";
        colBtn.dataset.colIndex = c;
        colBtn.dataset.colNumber = colNum;
        colBtn.style.gridColumn = String(c + 2);
        colBtn.innerText = String(colNum);
        colBtn.title = `Click to select all seats in Column ${colNum}`;

        if (state.selectedColumnIndices && state.selectedColumnIndices.has(c)) {
          colBtn.classList.add("selected");
        }

        colBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handleColumnHeaderClick(c, Boolean(e.ctrlKey || e.metaKey));
        });

        headerRow.appendChild(colBtn);
      }
    }

    // Right corner spacer (aligned with right row letters)
    const rightCorner = document.createElement("div");
    rightCorner.className = "column-header-corner-spacer";
    rightCorner.style.gridColumn = String(maxCols + 2);
    headerRow.appendChild(rightCorner);

    return headerRow;
  }

  function handleColumnHeaderClick(colIndex, isAdditive = false) {
    if (!state.layout || !Array.isArray(state.layout.rows)) return;

    if (isAdditive) {
      if (state.selectedColumnIndices.has(colIndex)) {
        // Toggle OFF this column
        state.selectedColumnIndices.delete(colIndex);
        state.layout.rows.forEach((row, rIdx) => {
          const seat = row.seats ? row.seats[colIndex] : null;
          if (seat && (seat.type === "seat" || seat.type === "blocked")) {
            const key = getCellKey(seat, rIdx, colIndex);
            state.selectedSeatIds.delete(key);
          }
        });
        state.selectedColumnIndex =
          state.selectedColumnIndices.size === 1
            ? Array.from(state.selectedColumnIndices)[0]
            : state.selectedColumnIndices.size > 1
              ? Array.from(state.selectedColumnIndices)[
                  state.selectedColumnIndices.size - 1
                ]
              : null;
      } else {
        // Toggle ON this column
        state.selectedColumnIndices.add(colIndex);
        state.selectedColumnIndex = colIndex;
        state.layout.rows.forEach((row, rIdx) => {
          const seat = row.seats ? row.seats[colIndex] : null;
          if (seat && (seat.type === "seat" || seat.type === "blocked")) {
            const key = getCellKey(seat, rIdx, colIndex);
            state.selectedSeatIds.add(key);
          }
        });
      }
    } else {
      // Single column selection
      if (
        state.selectedColumnIndex === colIndex &&
        state.selectedColumnIndices.size === 1
      ) {
        // Clicking currently selected column again deselects it
        state.selectedColumnIndex = null;
        state.selectedColumnIndices.clear();
        state.selectedSeatIds.clear();
      } else {
        state.selectedColumnIndex = colIndex;
        state.selectedColumnIndices.clear();
        state.selectedColumnIndices.add(colIndex);
        state.selectedSeatIds.clear();

        state.layout.rows.forEach((row, rIdx) => {
          const seat = row.seats ? row.seats[colIndex] : null;
          // Safely skip if row has no seat at this column, or if it is an aisle spacer

          if (
            seat &&
            ["seat", "blocked", "aisle", "space"].includes(seat.type)
          ) {
            const key = getCellKey(seat, rIdx, colIndex);
            state.selectedSeatIds.add(key);
          }
        });
      }
    }

    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function createRowLabelButton(row, rIdx) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "row-header-label";
    btn.innerText = row.rowLabel || String.fromCharCode(65 + rIdx);
    btn.title = `Click to select all seats in Row ${row.rowLabel}`;

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      selectRowSeats(rIdx);
    });

    return btn;
  }

  function createSeatElement(row, seat, rIdx, cIdx) {
    const cell = document.createElement("div");
    cell.className = "seat-cell";

    const key = getCellKey(seat, rIdx, cIdx);
    cell.dataset.seatId = seat.seatId || "";
    cell.dataset.cellKey = key;
    cell.dataset.rowIndex = rIdx;
    cell.dataset.colIndex = cIdx;

    const type = seat.type || "seat";
    cell.dataset.type = type;
    cell.classList.add(`type-${type}`);

    if (type === "aisle" || type === "space") {
      // Dedicated Aisle walkway styling with custom width
      const width = seat.aisleWidth != null ? seat.aisleWidth : 1;
      cell.style.setProperty("--aisle-width", width);
      cell.style.width = `calc(34px * ${width})`;
      cell.setAttribute("role", "button");
      cell.setAttribute("tabindex", "0");
      cell.title = `Row ${row.rowLabel} • Aisle Walkway (${width}x Width) — Click to select, configure width or remove`;
    } else if (type === "seat") {
      const cat = seat.category || "standard";
      cell.classList.add(`cat-${cat}`);

      const catObj = getCategoryObj(cat);
      if (catObj && catObj.color) {
        cell.style.backgroundColor = catObj.color;
      }
      cell.innerText = seat.seatNumber || cIdx + 1;
    } else if (type === "blocked") {
      cell.innerText = seat.seatNumber || cIdx + 1;
    }

    // Selected state
    if (state.selectedSeatIds.has(key)) {
      cell.classList.add("selected");
    }

    // Click handler (used for aisle cells or keyboard activation; ignored if handled by pointerup)
    cell.addEventListener("click", (e) => {
      e.stopPropagation();
      if (justHandledPointerGesture) {
        return;
      }
      handleCellClick(
        row,
        seat,
        rIdx,
        cIdx,
        Boolean(e.ctrlKey || e.metaKey || e.shiftKey),
      );
    });

    // Tooltip handlers
    cell.addEventListener("mouseenter", (e) => showSeatTooltip(e, row, seat));
    cell.addEventListener("mouseleave", hideSeatTooltip);

    return cell;
  }

  function getCategoryObj(catId) {
    return (
      state.categories.find((c) => c.categoryId === catId) ||
      state.categories[0]
    );
  }

  // -------------------------------------------------------------
  // Tooltip
  // -------------------------------------------------------------
  function showSeatTooltip(e, row, seat) {
    if (!dom.tooltip || seatDragState.isDown || seatDragState.isDragging)
      return;
    const type = seat.type || "seat";

    let content = "";
    if (type === "space" || type === "aisle") {
      const w = seat.aisleWidth || 1;
      content = `Row ${row.rowLabel} • <strong>Walkway / Aisle Gap</strong> (${w}x Width)<br><span class="text-warning small">Click to select, adjust width or remove</span>`;
    } else if (type === "blocked") {
      content = `Seat <strong>${seat.seatId}</strong> • <strong>BLOCKED</strong> (Not sellable)`;
    } else {
      const catObj = getCategoryObj(seat.category);
      const price =
        seat.price != null ? seat.price : catObj ? catObj.price : 150;
      content = `<strong>${seat.seatId}</strong> • ${catObj?.name || "Standard"} • ₹${price}`;
    }

    dom.tooltip.innerHTML = content;
    dom.tooltip.style.display = "block";

    const rect = e.target.getBoundingClientRect();
    dom.tooltip.style.left = `${rect.left + rect.width / 2}px`;
    dom.tooltip.style.top = `${rect.top - 6}px`;
  }

  function hideSeatTooltip() {
    if (dom.tooltip) dom.tooltip.style.display = "none";
  }

  // -------------------------------------------------------------
  // Horizontal Multi-Seat Drag Selection (Pointer Events)
  // -------------------------------------------------------------
  function handleSeatPointerDown(e) {
    // Only respond to primary button (left mouse click or touch)
    if (e.button !== 0 && e.pointerType === "mouse") return;

    const cell = e.target.closest(".seat-cell");
    if (!cell) return;

    const type = cell.dataset.type || "seat";
    // Clicking aisle spacers is reserved for aisle configuration, not seat range dragging
    if (type === "aisle" || type === "space") {
      return;
    }

    // Prevent default browser text selection and HTML native element drag
    e.preventDefault();
    hideSeatTooltip();

    const rIdx = parseInt(cell.dataset.rowIndex, 10);
    const cIdx = parseInt(cell.dataset.colIndex, 10);
    const key = cell.dataset.cellKey || cell.dataset.seatId;

    seatDragState.isDown = true;
    seatDragState.isDragging = false;
    seatDragState.startRowIdx = rIdx;
    seatDragState.startColIdx = cIdx;
    seatDragState.currentColIdx = cIdx;
    seatDragState.startKey = key;
    seatDragState.isAdditive = Boolean(e.ctrlKey || e.metaKey);
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();
    seatDragState.initialSelection = new Set(state.selectedSeatIds);
    seatDragState.startX = e.clientX;
    seatDragState.startY = e.clientY;

    if (dom.scrollArea) {
      dom.scrollArea.classList.add("is-dragging-selection");
    }
  }

  function handleSeatPointerMove(e) {
    if (!seatDragState.isDown) return;

    const dist = Math.hypot(
      e.clientX - seatDragState.startX,
      e.clientY - seatDragState.startY,
    );
    if (!seatDragState.isDragging && dist < 4) {
      return;
    }

    seatDragState.isDragging = true;
    hideSeatTooltip();

    const row = state.layout?.rows?.[seatDragState.startRowIdx];
    if (!row || !Array.isArray(row.seats)) return;

    // Locate column position locked to the starting row
    const elUnder = document.elementFromPoint(e.clientX, e.clientY);
    const cellUnder = elUnder ? elUnder.closest(".seat-cell") : null;

    if (
      cellUnder &&
      parseInt(cellUnder.dataset.rowIndex, 10) === seatDragState.startRowIdx
    ) {
      seatDragState.currentColIdx = parseInt(cellUnder.dataset.colIndex, 10);
    } else {
      // If pointer drifted slightly above/below the row, project e.clientX onto the starting row's cells
      const rowEl = dom.matrixContainer?.querySelector(
        `.grid-row[data-row-index="${seatDragState.startRowIdx}"]`,
      );
      if (rowEl) {
        const rowCells = rowEl.querySelectorAll(".seat-cell");
        if (rowCells.length > 0) {
          const firstRect = rowCells[0].getBoundingClientRect();
          const lastRect =
            rowCells[rowCells.length - 1].getBoundingClientRect();

          if (e.clientX <= firstRect.left) {
            seatDragState.currentColIdx = parseInt(
              rowCells[0].dataset.colIndex,
              10,
            );
          } else if (e.clientX >= lastRect.right) {
            seatDragState.currentColIdx = parseInt(
              rowCells[rowCells.length - 1].dataset.colIndex,
              10,
            );
          } else {
            for (let i = 0; i < rowCells.length; i++) {
              const rc = rowCells[i];
              const rect = rc.getBoundingClientRect();
              if (e.clientX >= rect.left && e.clientX <= rect.right) {
                seatDragState.currentColIdx = parseInt(rc.dataset.colIndex, 10);
                break;
              }
            }
          }
        }
      }
    }

    // Calculate horizontal boundary (supports both left-to-right and right-to-left)
    const minCol = Math.min(
      seatDragState.startColIdx,
      seatDragState.currentColIdx,
    );
    const maxCol = Math.max(
      seatDragState.startColIdx,
      seatDragState.currentColIdx,
    );

    if (seatDragState.isAdditive) {
      state.selectedSeatIds = new Set(seatDragState.initialSelection);
    } else {
      state.selectedSeatIds.clear();
    }

    // Select all physical seats within [minCol, maxCol] in the starting row
    row.seats.forEach((seat, idx) => {
      const col = seat.colIndex != null ? seat.colIndex : idx;
      if (col >= minCol && col <= maxCol) {
        if (seat.type === "seat" || seat.type === "blocked") {
          const key = getCellKey(seat, seatDragState.startRowIdx, col);
          state.selectedSeatIds.add(key);
        }
      }
    });

    updateSelectionVisuals();
  }

  function handleSeatPointerUp(e) {
    if (!seatDragState.isDown) return;

    if (dom.scrollArea) {
      dom.scrollArea.classList.remove("is-dragging-selection");
    }

    const wasDragging = seatDragState.isDragging;
    const startKey = seatDragState.startKey;
    const isAdditive = seatDragState.isAdditive;

    seatDragState.isDown = false;
    seatDragState.isDragging = false;

    justHandledPointerGesture = true;
    setTimeout(() => {
      justHandledPointerGesture = false;
    }, 100);

    if (wasDragging) {
      // Completed horizontal drag selection
      updateSelectionVisuals();
      updatePropertiesPanel();
    } else {
      // Completed single click on a seat
      if (isAdditive) {
        if (state.selectedSeatIds.has(startKey)) {
          state.selectedSeatIds.delete(startKey);
        } else {
          state.selectedSeatIds.add(startKey);
        }
      } else {
        if (
          state.selectedSeatIds.has(startKey) &&
          state.selectedSeatIds.size === 1
        ) {
          // Clicking the only selected seat again deselects it
          state.selectedSeatIds.clear();
        } else {
          state.selectedSeatIds.clear();
          state.selectedSeatIds.add(startKey);
        }
      }

      updateSelectionVisuals();
      updatePropertiesPanel();
    }
  }

  // -------------------------------------------------------------
  // Click Handler for Aisle Spacers & Keyboard Activation
  // -------------------------------------------------------------
  function handleCellClick(row, seat, rIdx, cIdx, isMulti) {
    const key = getCellKey(seat, rIdx, cIdx);
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();

    if (seat.type === "aisle" || seat.type === "space") {
      // Clicking an aisle spacer selects it for width adjustments or removal
      if (!isMulti) {
        if (
          state.selectedSeatIds.has(key) &&
          state.selectedSeatIds.size === 1
        ) {
          state.selectedSeatIds.clear();
        } else {
          state.selectedSeatIds.clear();
          state.selectedSeatIds.add(key);
        }
      } else {
        if (state.selectedSeatIds.has(key)) {
          state.selectedSeatIds.delete(key);
        } else {
          state.selectedSeatIds.add(key);
        }
      }
    } else {
      // Keyboard Enter/Space fallback on physical seats
      if (!isMulti) {
        if (
          state.selectedSeatIds.has(key) &&
          state.selectedSeatIds.size === 1
        ) {
          state.selectedSeatIds.clear();
        } else {
          state.selectedSeatIds.clear();
          state.selectedSeatIds.add(key);
        }
      } else {
        if (state.selectedSeatIds.has(key)) {
          state.selectedSeatIds.delete(key);
        } else {
          state.selectedSeatIds.add(key);
        }
      }
    }

    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function handleHorizontalAisleCellClick(rowAisle, rIdx, cIdx, isMulti) {
    // Use the aisle's unique id in the key so it matches the DOM dataset.cellKey
    const aisleId = rowAisle?.id || rIdx;
    const key = `row_aisle_${aisleId}_c${cIdx}`;
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();

    if (!isMulti) {
      if (state.selectedSeatIds.has(key) && state.selectedSeatIds.size === 1) {
        state.selectedSeatIds.clear();
      } else {
        state.selectedSeatIds.clear();
        state.selectedSeatIds.add(key);
      }
    } else {
      if (state.selectedSeatIds.has(key)) {
        state.selectedSeatIds.delete(key);
      } else {
        state.selectedSeatIds.add(key);
      }
    }

    if (dom.rowSelectTarget) {
      dom.rowSelectTarget.value = rIdx;
    }

    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function handleRowAisleHeaderClick(rowAisle, rIdx, maxCols, isAdditive) {
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();

    const aisleId = rowAisle?.id || rIdx;
    const aisleKeys = [];
    for (let c = 0; c < maxCols; c++) {
      aisleKeys.push(`row_aisle_${aisleId}_c${c}`);
    }

    const allSelected = aisleKeys.every((k) => state.selectedSeatIds.has(k));

    if (isAdditive) {
      if (allSelected) {
        aisleKeys.forEach((k) => state.selectedSeatIds.delete(k));
      } else {
        aisleKeys.forEach((k) => state.selectedSeatIds.add(k));
      }
    } else {
      if (allSelected && state.selectedSeatIds.size === aisleKeys.length) {
        state.selectedSeatIds.clear();
      } else {
        state.selectedSeatIds.clear();
        aisleKeys.forEach((k) => state.selectedSeatIds.add(k));
      }
    }

    if (dom.rowSelectTarget) {
      dom.rowSelectTarget.value = rIdx;
    }

    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function selectRowSeats(rIdx) {
    const row = state.layout.rows[rIdx];
    if (!row || !Array.isArray(row.seats)) return;

    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();

    if (dom.rowSelectTarget) {
      dom.rowSelectTarget.value = rIdx;
    }

    const rowPhysicalSeats = row.seats.filter(
      (s) => s.type === "seat" || s.type === "blocked",
    );
    const allSelected = rowPhysicalSeats.every((s, idx) => {
      const key = getCellKey(s, rIdx, s.colIndex != null ? s.colIndex : idx);
      return state.selectedSeatIds.has(key);
    });

    if (allSelected) {
      rowPhysicalSeats.forEach((s, idx) => {
        const key = getCellKey(s, rIdx, s.colIndex != null ? s.colIndex : idx);
        state.selectedSeatIds.delete(key);
      });
    } else {
      rowPhysicalSeats.forEach((s, idx) => {
        const key = getCellKey(s, rIdx, s.colIndex != null ? s.colIndex : idx);
        state.selectedSeatIds.add(key);
      });
    }

    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function selectAllSeats() {
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();
    state.selectedSeatIds.clear();
    state.layout.rows.forEach((row, rIdx) => {
      row.seats.forEach((seat, cIdx) => {
        if (seat.type === "seat" || seat.type === "blocked") {
          const key = getCellKey(seat, rIdx, cIdx);
          state.selectedSeatIds.add(key);
        }
      });
    });
    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function clearSelection() {
    state.selectedColumnIndex = null;
    state.selectedColumnIndices.clear();
    state.selectedSeatIds.clear();
    updateSelectionVisuals();
    updatePropertiesPanel();
  }

  function updateSelectionVisuals() {
    // 1. Update seat cells
    const cells = dom.matrixContainer.querySelectorAll(".seat-cell");
    cells.forEach((cell) => {
      const key = cell.dataset.cellKey || cell.dataset.seatId;
      if (state.selectedSeatIds.has(key)) {
        cell.classList.add("selected");
      } else {
        cell.classList.remove("selected");
      }
    });

    // 2. Update column header buttons and aisle spacers
    const colBtns = dom.matrixContainer.querySelectorAll(
      ".column-header-btn, .column-header-aisle-spacer",
    );
    colBtns.forEach((btn) => {
      const c = parseInt(btn.dataset.colIndex, 10);
      if (state.selectedColumnIndices && state.selectedColumnIndices.has(c)) {
        btn.classList.add("selected");
      } else {
        btn.classList.remove("selected");
      }
    });

    // 3. Update horizontal row aisle blocks (the .seat-cell loop above already
    //    handles their selected state via dataset.cellKey; nothing extra needed here)

    const count = state.selectedSeatIds.size;
    if (dom.selectionCountPill) {
      dom.selectionCountPill.innerText = `${count} Selected`;
    }
  }

  // -------------------------------------------------------------
  // Box / Marquee Drag Selection on Canvas Background
  // -------------------------------------------------------------
  function setupMarqueeSelection() {
    if (!dom.scrollArea || !dom.marquee) return;

    let startX = 0;
    let startY = 0;
    let isDragging = false;

    dom.scrollArea.addEventListener("mousedown", (e) => {
      // Ignore if clicking directly on a button, seat cell, or aisle
      if (e.target.closest(".seat-cell") || e.target.closest("button")) return;

      isDragging = true;
      const scrollRect = dom.scrollArea.getBoundingClientRect();
      startX = e.clientX - scrollRect.left + dom.scrollArea.scrollLeft;
      startY = e.clientY - scrollRect.top + dom.scrollArea.scrollTop;

      dom.marquee.style.left = `${startX}px`;
      dom.marquee.style.top = `${startY}px`;
      dom.marquee.style.width = "0px";
      dom.marquee.style.height = "0px";
      dom.marquee.style.display = "block";

      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        state.selectedColumnIndex = null;
        state.selectedColumnIndices.clear();
        state.selectedSeatIds.clear();
        updateSelectionVisuals();
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (!isDragging) return;

      const scrollRect = dom.scrollArea.getBoundingClientRect();
      const currentX = e.clientX - scrollRect.left + dom.scrollArea.scrollLeft;
      const currentY = e.clientY - scrollRect.top + dom.scrollArea.scrollTop;

      const minX = Math.min(startX, currentX);
      const minY = Math.min(startY, currentY);
      const width = Math.abs(currentX - startX);
      const height = Math.abs(currentY - startY);

      dom.marquee.style.left = `${minX}px`;
      dom.marquee.style.top = `${minY}px`;
      dom.marquee.style.width = `${width}px`;
      dom.marquee.style.height = `${height}px`;

      // Calculate intersection with physical seats
      const marqueeRect = dom.marquee.getBoundingClientRect();
      const cells = dom.matrixContainer.querySelectorAll(".seat-cell");

      cells.forEach((cell) => {
        const type = cell.dataset.type || "seat";
        if (type !== "seat" && type !== "blocked") return;

        const cellRect = cell.getBoundingClientRect();
        const intersects = !(
          cellRect.right < marqueeRect.left ||
          cellRect.left > marqueeRect.right ||
          cellRect.bottom < marqueeRect.top ||
          cellRect.top > marqueeRect.bottom
        );

        if (intersects) {
          const key = cell.dataset.cellKey || cell.dataset.seatId;
          if (key) state.selectedSeatIds.add(key);
        }
      });

      updateSelectionVisuals();
    });

    window.addEventListener("mouseup", () => {
      if (!isDragging) return;
      isDragging = false;
      dom.marquee.style.display = "none";
      updatePropertiesPanel();
    });
  }

  // -------------------------------------------------------------
  // Properties Panel Management
  // -------------------------------------------------------------
  function renderCategoryChips() {
    if (!dom.categoryPainterGroup) return;
    dom.categoryPainterGroup.innerHTML = "";

    state.categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "category-paint-btn";
      btn.innerHTML = `
        <span class="cat-dot" style="background-color: ${cat.color || "#3b82f6"};"></span>
        <span>${cat.name}</span>
        <span class="cat-price">₹${cat.price}</span>
      `;

      btn.addEventListener("click", () => {
        applyCategoryToSelected(cat.categoryId);
      });

      dom.categoryPainterGroup.appendChild(btn);
    });
  }

  function updatePropertiesPanel() {
    const count = state.selectedSeatIds.size;

    // Explicit Column Selection Presentation
    if (
      state.selectedColumnIndex !== null &&
      state.selectedColumnIndices &&
      state.selectedColumnIndices.size > 0
    ) {
      if (dom.propEmptyState) dom.propEmptyState.style.display = "none";
      if (dom.propContent) dom.propContent.style.display = "block";

      const colIdx = state.selectedColumnIndex;
      const colBtn = dom.matrixContainer?.querySelector(
        `.column-header-btn[data-col-index="${colIdx}"]`,
      );
      const colNum = colBtn
        ? colBtn.dataset.colNumber || colBtn.innerText.trim()
        : colIdx + 1;

      if (dom.propSelectionTitle) {
        dom.propSelectionTitle.innerHTML = `<i class="fa-solid fa-arrows-up-down text-warning me-1"></i> Column ${colNum} Selected <span class="badge bg-warning text-dark ms-1">${count} Seats</span>`;
      }

      if (dom.propAisleCallout) dom.propAisleCallout.style.display = "none";
      if (dom.propCategorySection)
        dom.propCategorySection.style.display = "block";
      if (dom.propPriceSection) dom.propPriceSection.style.display = "block";
      if (dom.propBlockedSection)
        dom.propBlockedSection.style.display = "block";

      if (dom.customPriceInput) dom.customPriceInput.value = "";
      if (dom.toggleBlockBtn) {
        dom.toggleBlockBtn.innerHTML =
          '<i class="fa-solid fa-ban me-1"></i> Toggle Blocked';
      }

      if (dom.aisleValidationNotice)
        dom.aisleValidationNotice.style.display = "block";
      if (dom.aisleValidationText) {
        dom.aisleValidationText.innerHTML = `Column <strong>${colNum}</strong> selected (${count} seats across rows). Ready to insert <strong>Aisle Across All Rows</strong> at this column boundary.`;
      }
      return;
    }

    if (count === 0) {
      if (dom.propEmptyState) dom.propEmptyState.style.display = "block";
      if (dom.propContent) dom.propContent.style.display = "none";
      if (dom.propSelectionTitle)
        dom.propSelectionTitle.innerText = "Seat Properties";
      if (dom.aisleValidationNotice)
        dom.aisleValidationNotice.style.display = "block";
      if (dom.aisleValidationText) {
        dom.aisleValidationText.innerHTML =
          "Select a seat, column, or aisle to use editor controls.";
      }
      return;
    }

    if (dom.propEmptyState) dom.propEmptyState.style.display = "none";
    if (dom.propContent) dom.propContent.style.display = "block";

    if (count === 1) {
      const key = Array.from(state.selectedSeatIds)[0];
      const { row, seat, rIdx, cIdx, rowAisle, isHorizontalAisle } =
        findCellByKey(key);

      if (!seat && !row) return;

      if (isHorizontalAisle) {
        const rowBefore = state.layout.rows[rIdx]?.rowLabel || "A";
        const rowAfter = state.layout.rows[rIdx + 1]?.rowLabel || "B";
        if (dom.propSelectionTitle) {
          dom.propSelectionTitle.innerText = `Row ${rowBefore} - Row ${rowAfter} — Aisle Block (Col ${cIdx + 1})`;
        }
        if (dom.propAisleCallout) dom.propAisleCallout.style.display = "block";
        if (dom.propCategorySection)
          dom.propCategorySection.style.display = "none";
        if (dom.propPriceSection) dom.propPriceSection.style.display = "none";
        if (dom.propBlockedSection)
          dom.propBlockedSection.style.display = "none";

        const aisleW = rowAisle?.aisleWidth || seat?.aisleWidth || 1;
        if (dom.aisleWidthSelect) dom.aisleWidthSelect.value = String(aisleW);
        if (dom.aisleWidthDisplayBadge)
          dom.aisleWidthDisplayBadge.innerText = `${aisleW}x Width`;

        if (dom.aisleValidationNotice)
          dom.aisleValidationNotice.style.display = "block";
        if (dom.aisleValidationText) {
          dom.aisleValidationText.innerHTML = `Selected <strong>Horizontal Aisle Block</strong> between Row ${rowBefore} and Row ${rowAfter} at Column ${cIdx + 1} (${aisleW}x width). Click <strong>Remove Aisle</strong> to remove this block.`;
        }

        if (dom.rowSelectTarget) dom.rowSelectTarget.value = rIdx;
        return;
      }

      const isAisle = seat.type === "aisle" || seat.type === "space";

      if (isAisle) {
        // Single Aisle selected
        if (dom.propSelectionTitle) {
          dom.propSelectionTitle.innerText = `Row ${row.rowLabel} — Aisle Gap`;
        }
        if (dom.propAisleCallout) dom.propAisleCallout.style.display = "block";
        if (dom.propCategorySection)
          dom.propCategorySection.style.display = "none";
        if (dom.propPriceSection) dom.propPriceSection.style.display = "none";
        if (dom.propBlockedSection)
          dom.propBlockedSection.style.display = "none";

        // Update Aisle Width dropdown & badge to match selected aisle
        const aisleW = seat.aisleWidth || 1;
        if (dom.aisleWidthSelect) dom.aisleWidthSelect.value = String(aisleW);
        if (dom.aisleWidthDisplayBadge)
          dom.aisleWidthDisplayBadge.innerText = `${aisleW}x Width`;

        if (dom.aisleValidationNotice)
          dom.aisleValidationNotice.style.display = "block";
        if (dom.aisleValidationText) {
          dom.aisleValidationText.innerHTML = `Selected <strong>Row ${row.rowLabel} Aisle Gap</strong> (${aisleW}x width). Click <strong>Remove Aisle</strong> or adjust width.`;
        }

        if (dom.rowSelectTarget) dom.rowSelectTarget.value = rIdx;
      } else {
        // Single physical seat selected
        if (dom.propSelectionTitle) {
          dom.propSelectionTitle.innerText = `Seat: ${seat.seatId}`;
        }
        if (dom.propAisleCallout) dom.propAisleCallout.style.display = "none";
        if (dom.propCategorySection)
          dom.propCategorySection.style.display = "block";
        if (dom.propPriceSection) dom.propPriceSection.style.display = "block";
        if (dom.propBlockedSection)
          dom.propBlockedSection.style.display = "block";

        if (dom.customPriceInput) {
          dom.customPriceInput.value = seat.price != null ? seat.price : "";
        }

        // Blocked state toggle text
        if (dom.toggleBlockBtn) {
          const isBlocked = seat.type === "blocked";
          dom.toggleBlockBtn.innerHTML = isBlocked
            ? '<i class="fa-solid fa-check me-1"></i> Unblock Seat'
            : '<i class="fa-solid fa-ban me-1"></i> Block Seat';
        }

        if (dom.aisleValidationNotice)
          dom.aisleValidationNotice.style.display = "block";
        if (dom.aisleValidationText) {
          dom.aisleValidationText.innerHTML = `Selected <strong>Seat ${seat.seatId}</strong> (Row ${row.rowLabel}, Pos ${cIdx + 1}). Ready to insert aisle before or after.`;
        }

        if (dom.rowSelectTarget) dom.rowSelectTarget.value = rIdx;
      }
    } else {
      // Multiple items selected
      const selectedHorizontalAisles = new Set();
      let allHorizontalAisle = true;
      state.selectedSeatIds.forEach((k) => {
        const info = findCellByKey(k);
        if (info && info.isHorizontalAisle && info.rowAisle) {
          selectedHorizontalAisles.add(info.rowAisle);
        } else {
          allHorizontalAisle = false;
        }
      });

      if (allHorizontalAisle && selectedHorizontalAisles.size > 0) {
        const firstAisle = Array.from(selectedHorizontalAisles)[0];
        const aisleW = firstAisle.aisleWidth || 1;
        const rowBefore =
          state.layout.rows[firstAisle.afterRowIndex]?.rowLabel || "A";
        const rowAfter =
          state.layout.rows[firstAisle.afterRowIndex + 1]?.rowLabel || "B";
        if (dom.propSelectionTitle) {
          dom.propSelectionTitle.innerText = `${count} Aisle Blocks Selected`;
        }
        if (dom.propAisleCallout) dom.propAisleCallout.style.display = "block";
        if (dom.propCategorySection)
          dom.propCategorySection.style.display = "none";
        if (dom.propPriceSection) dom.propPriceSection.style.display = "none";
        if (dom.propBlockedSection)
          dom.propBlockedSection.style.display = "none";

        if (dom.aisleWidthSelect) dom.aisleWidthSelect.value = String(aisleW);
        if (dom.aisleWidthDisplayBadge)
          dom.aisleWidthDisplayBadge.innerText = `${aisleW}x Width`;

        if (dom.aisleValidationNotice)
          dom.aisleValidationNotice.style.display = "block";
        if (dom.aisleValidationText) {
          dom.aisleValidationText.innerHTML = `Selected <strong>${count} Horizontal Aisle Blocks</strong> (${aisleW}x width). Click <strong>Remove Aisle</strong> to remove them.`;
        }
        if (dom.rowSelectTarget)
          dom.rowSelectTarget.value = firstAisle.afterRowIndex;
        return;
      }

      if (dom.propSelectionTitle) {
        dom.propSelectionTitle.innerText = `${count} Positions Selected`;
      }
      if (dom.propAisleCallout) dom.propAisleCallout.style.display = "none";
      if (dom.propCategorySection)
        dom.propCategorySection.style.display = "block";
      if (dom.propPriceSection) dom.propPriceSection.style.display = "block";
      if (dom.propBlockedSection)
        dom.propBlockedSection.style.display = "block";

      if (dom.customPriceInput) dom.customPriceInput.value = "";
      if (dom.toggleBlockBtn) {
        dom.toggleBlockBtn.innerHTML =
          '<i class="fa-solid fa-ban me-1"></i> Toggle Blocked';
      }

      if (dom.aisleValidationNotice)
        dom.aisleValidationNotice.style.display = "block";
      if (dom.aisleValidationText) {
        dom.aisleValidationText.innerHTML = `${count} positions selected across row/grid.`;
      }
    }
  }

  // -------------------------------------------------------------
  // Seat Mutations & Undo History
  // -------------------------------------------------------------
  function pushUndoSnapshot() {
    if (!state.layout) return;
    const snapshot = JSON.stringify(state.layout);
    state.undoStack.push(snapshot);
    if (state.undoStack.length > state.maxUndo) {
      state.undoStack.shift();
    }
    updateUndoButtonState();
  }

  function handleUndo() {
    if (state.undoStack.length === 0) return;
    const previous = state.undoStack.pop();
    state.layout = JSON.parse(previous);
    ensureAisleKeys();
    clearSelection();
    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    updateUndoButtonState();
    showToast("Undo applied", "info");
  }

  function updateUndoButtonState() {
    if (dom.undoBtn) {
      dom.undoBtn.disabled = state.undoStack.length === 0;
    }
  }

  function applyCategoryToSelected(categoryId) {
    if (state.selectedSeatIds.size === 0) {
      showToast("Please select one or more seats first", "warning");
      return;
    }

    let modified = 0;
    pushUndoSnapshot();

    state.selectedSeatIds.forEach((key) => {
      const { seat } = findCellByKey(key);
      if (seat && (seat.type === "seat" || seat.type === "blocked")) {
        seat.category = categoryId;
        modified++;
      }
    });

    if (modified === 0) {
      state.undoStack.pop();
      updateUndoButtonState();
      showToast("Aisle gaps do not have categories", "info");
      return;
    }

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    showToast(
      `Assigned ${categoryId.toUpperCase()} to ${modified} seat(s)`,
      "success",
    );
  }

  function handleApplyCustomPrice() {
    if (state.selectedSeatIds.size === 0) return;
    const val = parseFloat(dom.customPriceInput.value);

    if (isNaN(val) || val < 0) {
      showToast("Please enter a valid non-negative price", "warning");
      return;
    }

    pushUndoSnapshot();

    let modified = 0;
    state.selectedSeatIds.forEach((key) => {
      const { seat } = findCellByKey(key);
      if (seat && (seat.type === "seat" || seat.type === "blocked")) {
        seat.price = val;
        modified++;
      }
    });

    renderGrid();
    updateLiveStats();
    showToast(`Custom price ₹${val} applied to ${modified} seat(s)`, "success");
  }

  function handleResetCustomPrice() {
    if (state.selectedSeatIds.size === 0) return;

    pushUndoSnapshot();

    state.selectedSeatIds.forEach((key) => {
      const { seat } = findCellByKey(key);
      if (seat) seat.price = null;
    });

    if (dom.customPriceInput) dom.customPriceInput.value = "";
    renderGrid();
    updateLiveStats();
    showToast("Reset to category base price", "info");
  }

  function handleToggleBlock() {
    if (state.selectedSeatIds.size === 0) return;

    let modified = 0;
    pushUndoSnapshot();

    state.selectedSeatIds.forEach((key) => {
      const { seat } = findCellByKey(key);
      if (seat && (seat.type === "seat" || seat.type === "blocked")) {
        seat.type = seat.type === "blocked" ? "seat" : "blocked";
        modified++;
      }
    });

    if (modified === 0) {
      state.undoStack.pop();
      updateUndoButtonState();
      showToast("Cannot block aisle gaps", "info");
      return;
    }

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
  }

  // -------------------------------------------------------------
  // Aisle Controls Implementation
  // -------------------------------------------------------------
  function showAisleValidationNotice(msg) {
    if (dom.aisleValidationNotice && dom.aisleValidationText) {
      dom.aisleValidationNotice.style.display = "block";
      dom.aisleValidationText.innerHTML = `<span class="text-danger fw-semibold"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${msg}</span>`;
    }
    showToast(msg, "warning");
  }

  function handleInsertAisleBefore() {
    if (state.selectedSeatIds.size === 0) {
      showAisleValidationNotice(
        "Please select a seat or aisle position in the grid first.",
      );
      return;
    }

    const key = Array.from(state.selectedSeatIds)[0];
    const { row, seat, rIdx, cIdx } = findCellByKey(key);

    if (!row || !seat) {
      showAisleValidationNotice(
        "Target seat position not found. Please click a seat in the grid.",
      );
      return;
    }

    if (row.seats.length >= 60) {
      showToast("Maximum row length (60) reached", "warning");
      return;
    }

    pushUndoSnapshot();

    const width = parseFloat(dom.aisleWidthSelect?.value) || 1.0;
    const newAisle = {
      seatId: null,
      _aisleKey: `aisle_r${rIdx}_c${cIdx}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      colIndex: cIdx,
      seatNumber: null,
      category: null,
      type: "aisle",
      aisleWidth: width,
      price: null,
    };

    // Insert immediately BEFORE cIdx
    row.seats.splice(cIdx, 0, newAisle);

    // Re-index colIndex across row positions without modifying physical seatId or seatNumber
    row.seats.forEach((s, idx) => {
      s.colIndex = idx;
    });

    if (row.seats.length > (state.layout.gridCols || 0)) {
      state.layout.gridCols = row.seats.length;
    }

    // Select the newly inserted aisle so manager can immediately see and configure it
    state.selectedSeatIds.clear();
    state.selectedSeatIds.add(newAisle._aisleKey);

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    showToast(
      `Inserted ${width}x aisle before ${seat.seatId || "aisle"} in Row ${row.rowLabel}`,
      "success",
    );
  }

  function handleInsertAisleAfter() {
    if (state.selectedSeatIds.size === 0) {
      showAisleValidationNotice(
        "Please select a seat or aisle position in the grid first.",
      );
      return;
    }

    const key = Array.from(state.selectedSeatIds)[0];
    const { row, seat, rIdx, cIdx } = findCellByKey(key);

    if (!row || !seat) {
      showAisleValidationNotice(
        "Target seat position not found. Please click a seat in the grid.",
      );
      return;
    }

    if (row.seats.length >= 60) {
      showToast("Maximum row length (60) reached", "warning");
      return;
    }

    pushUndoSnapshot();

    const width = parseFloat(dom.aisleWidthSelect?.value) || 1.0;
    const newAisle = {
      seatId: null,
      _aisleKey: `aisle_r${rIdx}_c${cIdx + 1}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      colIndex: cIdx + 1,
      seatNumber: null,
      category: null,
      type: "aisle",
      aisleWidth: width,
      price: null,
    };

    // Insert immediately AFTER cIdx
    row.seats.splice(cIdx + 1, 0, newAisle);

    // Re-index colIndex across row positions without modifying physical seatId or seatNumber
    row.seats.forEach((s, idx) => {
      s.colIndex = idx;
    });

    if (row.seats.length > (state.layout.gridCols || 0)) {
      state.layout.gridCols = row.seats.length;
    }

    // Select the newly inserted aisle
    state.selectedSeatIds.clear();
    state.selectedSeatIds.add(newAisle._aisleKey);

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    showToast(
      `Inserted ${width}x aisle after ${seat.seatId || "aisle"} in Row ${row.rowLabel}`,
      "success",
    );
  }

  function handleInsertColumnAisle() {
    let targetCol = null;

    if (
      state.selectedColumnIndex !== null &&
      state.selectedColumnIndex !== undefined
    ) {
      targetCol = state.selectedColumnIndex;
    } else if (state.selectedSeatIds.size > 0) {
      const key = Array.from(state.selectedSeatIds)[0];
      const { seat, cIdx } = findCellByKey(key);
      if (seat && cIdx >= 0) {
        targetCol = cIdx;
      }
    }

    if (targetCol === null || targetCol < 0) {
      showAisleValidationNotice(
        "Select a column header, seat, or aisle to specify the column boundary.",
      );
      return;
    }

    // Check if targetCol is already a continuous aisle across all rows to prevent duplicate aisle insertion
    const allAlreadyAisle =
      state.layout.rows.length > 0 &&
      state.layout.rows.every((r) => {
        const s = r.seats ? r.seats[targetCol] : null;
        return s && (s.type === "aisle" || s.type === "space");
      });
    if (allAlreadyAisle) {
      showToast(
        `Column ${targetCol + 1} is already a continuous aisle`,
        "warning",
      );
      return;
    }

    pushUndoSnapshot();

    const width = parseFloat(dom.aisleWidthSelect?.value) || 1.0;

    // Insert continuous aisle at targetCol across all applicable rows
    state.layout.rows.forEach((r, rowIdx) => {
      const insertPos = Math.min(targetCol, r.seats.length);
      const newAisle = {
        seatId: null,
        _aisleKey: `aisle_r${rowIdx}_c${insertPos}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        colIndex: insertPos,
        seatNumber: null,
        category: null,
        type: "aisle",
        aisleWidth: width,
        price: null,
      };

      r.seats.splice(insertPos, 0, newAisle);
      r.seats.forEach((s, idx) => {
        s.colIndex = idx;
      });
    });

    state.layout.gridCols = Math.max(
      ...state.layout.rows.map((r) => r.seats.length),
    );

    clearSelection();
    renderGrid();
    updateLiveStats();
    showToast(
      `Inserted ${width}x aisle across all ${state.layout.rows.length} rows at column boundary ${targetCol + 1}`,
      "success",
    );
  }

  function handleRemoveAisle() {
    if (state.selectedSeatIds.size === 0) {
      showAisleValidationNotice(
        "Select an aisle gap or an adjacent seat to remove its aisle.",
      );
      return;
    }

    pushUndoSnapshot();

    // 1. Check if any selected items are horizontal aisle blocks
    const rowAisleBlocksToRemove = [];
    state.selectedSeatIds.forEach((key) => {
      const cellInfo = findCellByKey(key);
      if (
        cellInfo &&
        cellInfo.isHorizontalAisle &&
        cellInfo.rowAisle &&
        cellInfo.cIdx >= 0
      ) {
        rowAisleBlocksToRemove.push({
          rowAisle: cellInfo.rowAisle,
          cIdx: cellInfo.cIdx,
        });
      }
    });

    if (rowAisleBlocksToRemove.length > 0 && Array.isArray(state.layout.rowAisles)) {
      const affectedAisles = new Set();
      rowAisleBlocksToRemove.forEach(({ rowAisle, cIdx }) => {
        if (!Array.isArray(rowAisle.removedCols)) {
          rowAisle.removedCols = [];
        }
        if (!rowAisle.removedCols.includes(cIdx)) {
          rowAisle.removedCols.push(cIdx);
        }
        affectedAisles.add(rowAisle);
      });

      const maxCols = Math.max(
        ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
        state.layout.gridCols || 10,
      );

      affectedAisles.forEach((aisle) => {
        const remainingCount =
          maxCols - (aisle.removedCols ? aisle.removedCols.length : 0);
        if (remainingCount <= 0) {
          state.layout.rowAisles = state.layout.rowAisles.filter(
            (a) => a !== aisle,
          );
        }
      });

      clearSelection();
      renderGrid();
      updateLiveStats();
      updatePropertiesPanel();
      showToast(
        `Removed ${rowAisleBlocksToRemove.length} horizontal aisle block(s)`,
        "info",
      );
      return;
    }

    let removedCount = 0;

    // 2. Check if any selected items are directly aisles
    const aislesToRemove = [];
    state.selectedSeatIds.forEach((key) => {
      const { row, seat, cIdx } = findCellByKey(key);
      if (seat && (seat.type === "aisle" || seat.type === "space") && row) {
        aislesToRemove.push({ row, seat, cIdx });
      }
    });

    if (aislesToRemove.length > 0) {
      // Sort descending by cIdx to avoid splicing index offset issues
      aislesToRemove.sort((a, b) => b.cIdx - a.cIdx);
      aislesToRemove.forEach(({ row, cIdx }) => {
        row.seats.splice(cIdx, 1);
        row.seats.forEach((s, idx) => {
          s.colIndex = idx;
        });
        removedCount++;
      });

      state.layout.gridCols = Math.max(
        ...state.layout.rows.map((r) => r.seats.length),
      );
      clearSelection();
      renderGrid();
      updateLiveStats();
      showToast(`Removed ${removedCount} aisle gap(s)`, "info");
      return;
    }

    // 3. If a physical seat is selected, check for adjacent aisles
    const key = Array.from(state.selectedSeatIds)[0];
    const { row, seat, rIdx, cIdx } = findCellByKey(key);

    if (row && seat) {
      // Check for adjacent horizontal aisle after or before this row at column cIdx
      if (Array.isArray(state.layout.rowAisles)) {
        const adjacentHorizontal = state.layout.rowAisles.find(
          (a) =>
            (a.afterRowIndex === rIdx || a.afterRowIndex === rIdx - 1) &&
            (!a.removedCols || !a.removedCols.includes(cIdx)),
        );
        if (adjacentHorizontal) {
          if (!Array.isArray(adjacentHorizontal.removedCols)) {
            adjacentHorizontal.removedCols = [];
          }
          adjacentHorizontal.removedCols.push(cIdx);
          const maxCols = Math.max(
            ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
            state.layout.gridCols || 10,
          );
          if (adjacentHorizontal.removedCols.length >= maxCols) {
            state.layout.rowAisles = state.layout.rowAisles.filter(
              (a) => a !== adjacentHorizontal,
            );
          }
          clearSelection();
          renderGrid();
          updateLiveStats();
          updatePropertiesPanel();
          showToast("Removed adjacent horizontal aisle block", "info");
          return;
        }
      }

      // Check immediately before
      if (
        cIdx > 0 &&
        (row.seats[cIdx - 1].type === "aisle" ||
          row.seats[cIdx - 1].type === "space")
      ) {
        row.seats.splice(cIdx - 1, 1);
        row.seats.forEach((s, idx) => {
          s.colIndex = idx;
        });
        removedCount++;
      } else if (
        cIdx < row.seats.length - 1 &&
        (row.seats[cIdx + 1].type === "aisle" ||
          row.seats[cIdx + 1].type === "space")
      ) {
        // Check immediately after
        row.seats.splice(cIdx + 1, 1);
        row.seats.forEach((s, idx) => {
          s.colIndex = idx;
        });
        removedCount++;
      }

      if (removedCount > 0) {
        state.layout.gridCols = Math.max(
          ...state.layout.rows.map((r) => r.seats.length),
        );
        renderGrid();
        updateLiveStats();
        updatePropertiesPanel();
        showToast(`Removed adjacent aisle in Row ${row.rowLabel}`, "info");
        return;
      }
    }

    // Nothing was removed; revert undo snapshot and alert user
    state.undoStack.pop();
    updateUndoButtonState();
    showAisleValidationNotice(
      "No aisle found adjacent to selected seat. Click directly on an aisle gap to remove it.",
    );
  }

  function handleAisleWidthChange() {
    const newWidth = parseFloat(dom.aisleWidthSelect?.value) || 1.0;
    if (dom.aisleWidthDisplayBadge) {
      dom.aisleWidthDisplayBadge.innerText = `${newWidth}x Width`;
    }

    let updatedCount = 0;
    const touchedRowAisles = new Set();

    state.selectedSeatIds.forEach((key) => {
      const cellInfo = findCellByKey(key);
      const { seat, rowAisle } = cellInfo || {};
      if (seat && (seat.type === "aisle" || seat.type === "space")) {
        if (updatedCount === 0) pushUndoSnapshot();
        seat.aisleWidth = newWidth;
        if (rowAisle && !touchedRowAisles.has(rowAisle)) {
          rowAisle.aisleWidth = newWidth;
          touchedRowAisles.add(rowAisle);
        }
        updatedCount++;
      }
    });

    if (updatedCount > 0) {
      renderGrid();
      updateLiveStats();
      showToast(`Updated aisle width to ${newWidth}x`, "success");
    }
  }

  // -------------------------------------------------------------
  // Row Operations (Add, Remove, Append/Pop Seat)
  // -------------------------------------------------------------
  function populateRowSelector() {
    if (!dom.rowSelectTarget || !state.layout) return;
    const currentVal = dom.rowSelectTarget.value;
    dom.rowSelectTarget.innerHTML = "";

    state.layout.rows.forEach((row, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.innerText = `Row ${row.rowLabel} (${row.seats.length} positions)`;
      dom.rowSelectTarget.appendChild(opt);
    });

    if (
      currentVal &&
      dom.rowSelectTarget.querySelector(`option[value="${currentVal}"]`)
    ) {
      dom.rowSelectTarget.value = currentVal;
    }
  }

  function handleAddRow() {
    if (!state.layout) return;
    if (state.layout.rows.length >= 26) {
      showToast("Maximum row limit (26) reached", "warning");
      return;
    }

    pushUndoSnapshot();

    const nextIndex = state.layout.rows.length;
    const nextLabel = String.fromCharCode(65 + nextIndex); // A, B, C...
    const colCount = state.layout.gridCols || state.screen?.seatsPerRow || 10;

    const newSeats = [];
    for (let c = 0; c < colCount; c++) {
      newSeats.push({
        seatId: `${nextLabel}-${c + 1}`,
        colIndex: c,
        seatNumber: c + 1,
        category: "standard",
        type: "seat",
        price: null,
      });
    }

    state.layout.rows.push({
      rowIndex: nextIndex,
      rowLabel: nextLabel,
      seatCount: colCount,
      seats: newSeats,
    });

    state.layout.gridRows = state.layout.rows.length;

    renderGrid();
    updateLiveStats();
    showToast(`Added Row ${nextLabel}`, "success");
  }

  function handleInsertVerticalAisle() {
    if (!state.layout || !Array.isArray(state.layout.rows)) return;

    if (state.layout.rows.length < 2) {
      showToast(
        "At least two rows are required to insert an aisle.",
        "warning",
      );
      return;
    }

    // Use selected physical seat's row to determine boundary;
    // skip horizontal aisle blocks so they don't trap the boundary at an existing aisle.
    let selectedRowIndex = parseInt(dom.rowSelectTarget?.value, 10);
    if (state.selectedSeatIds.size > 0) {
      const firstKey = Array.from(state.selectedSeatIds)[0];
      const cellInfo = findCellByKey(firstKey);
      // Only use row index from physical seats; ignore horizontal aisle blocks
      if (cellInfo && !cellInfo.isHorizontalAisle && cellInfo.rIdx >= 0) {
        selectedRowIndex = cellInfo.rIdx;
      }
    }

    if (Number.isNaN(selectedRowIndex) || selectedRowIndex < 0) {
      selectedRowIndex = 0;
    }

    // Boundary is between the selected row and the next row.
    // If manager selected the last row, insert before it (after row length - 2)
    let boundary = selectedRowIndex;
    if (boundary >= state.layout.rows.length - 1) {
      boundary = state.layout.rows.length - 2;
    }

    if (!Array.isArray(state.layout.rowAisles)) {
      state.layout.rowAisles = [];
    }

    if (
      state.layout.rowAisles.some(
        (aisle) => Number(aisle.afterRowIndex) === Number(boundary),
      )
    ) {
      showToast("An aisle already exists at this row boundary.", "warning");
      return;
    }

    pushUndoSnapshot();

    const width = parseFloat(dom.aisleWidthSelect?.value) || 1.0;
    // Generate a unique stable ID for this aisle so the selection keys match the DOM
    const newAisleId = `row-aisle-${boundary}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;

    state.layout.rowAisles.push({
      id: newAisleId,
      afterRowIndex: boundary,
      type: "aisle",
      aisleWidth: width,
    });

    const maxCols = Math.max(
      ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
      state.layout.gridCols || 10,
    );

    // Select the newly inserted horizontal aisle blocks using the stable aisle id
    clearSelection();
    for (let c = 0; c < maxCols; c++) {
      state.selectedSeatIds.add(`row_aisle_${newAisleId}_c${c}`);
    }

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();

    showToast(
      `Inserted horizontal aisle between Row ${state.layout.rows[boundary].rowLabel} and Row ${state.layout.rows[boundary + 1].rowLabel}`,
      "success",
    );
  }

  async function handleRemoveRow() {
    if (!state.layout || state.layout.rows.length <= 1) {
      showToast("Layout must contain at least one row", "warning");
      return;
    }

    const targetIdx = parseInt(
      dom.rowSelectTarget?.value || state.layout.rows.length - 1,
      10,
    );
    const targetRow = state.layout.rows[targetIdx];

    const confirmed = await window.gfConfirm({
      title: "Remove Row",
      message: `Are you sure you want to remove Row ${targetRow.rowLabel}?`,
      confirmText: "Remove Row",
      confirmClass: "btn-danger",
    });
    if (!confirmed) return;

    pushUndoSnapshot();
    state.layout.rows.splice(targetIdx, 1);

    // Re-index row indices
    state.layout.rows.forEach((r, idx) => {
      r.rowIndex = idx;
    });

    if (Array.isArray(state.layout.rowAisles)) {
      state.layout.rowAisles = state.layout.rowAisles
        .filter(
          (a) =>
            a.afterRowIndex !== targetIdx &&
            a.afterRowIndex < state.layout.rows.length - 1,
        )
        .map((a) => {
          if (a.afterRowIndex > targetIdx) {
            return { ...a, afterRowIndex: a.afterRowIndex - 1 };
          }
          return a;
        });
    }

    state.layout.gridRows = state.layout.rows.length;

    clearSelection();
    renderGrid();
    updateLiveStats();
    showToast(`Removed Row ${targetRow.rowLabel}`, "info");
  }

  function handleAddSeatToRow() {
    const targetIdx = parseInt(dom.rowSelectTarget?.value, 10);

    if (isNaN(targetIdx) || !state.layout.rows[targetIdx]) {
      showToast("Please select a target row first", "warning");
      return;
    }

    const row = state.layout.rows[targetIdx];

    if (row.seats.length >= 60) {
      showToast("Maximum 60 positions allowed per row", "warning");
      return;
    }

    pushUndoSnapshot();

    // Find the first empty position.
    // An empty position should be represented by type: "space".
    const emptyIdx = row.seats.findIndex((seat) => seat.type === "space");

    if (emptyIdx !== -1) {
      // Replace the empty position with a seat.
      const existingSeat = row.seats[emptyIdx];

      // Find the first unused positive seat number.
      const usedNumbers = new Set(
        row.seats
          .filter((seat) => seat.type === "seat" || seat.type === "blocked")
          .map((seat) => Number(seat.seatNumber))
          .filter((number) => Number.isInteger(number) && number > 0),
      );

      let seatNumber = 1;
      while (usedNumbers.has(seatNumber)) {
        seatNumber++;
      }

      row.seats[emptyIdx] = {
        seatId: `${row.rowLabel}-${seatNumber}`,
        colIndex: existingSeat.colIndex ?? emptyIdx,
        seatNumber,
        category: "standard",
        type: "seat",
        price: null,
      };

      row.seatCount = row.seats.filter((seat) => seat.type === "seat").length;

      renderGrid();
      updateLiveStats();

      showToast(
        `Added seat ${row.rowLabel}-${seatNumber} at the empty position`,
        "success",
      );

      return;
    }

    // No empty position exists, so append a seat at the end.
    const usedNumbers = new Set(
      row.seats
        .filter((seat) => seat.type === "seat" || seat.type === "blocked")
        .map((seat) => Number(seat.seatNumber))
        .filter((number) => Number.isInteger(number) && number > 0),
    );

    let seatNumber = 1;
    while (usedNumbers.has(seatNumber)) {
      seatNumber++;
    }

    row.seats.push({
      seatId: `${row.rowLabel}-${seatNumber}`,
      colIndex: row.seats.length,
      seatNumber,
      category: "standard",
      type: "seat",
      price: null,
    });

    row.seatCount = row.seats.filter((seat) => seat.type === "seat").length;

    if (row.seats.length > (state.layout.gridCols || 0)) {
      state.layout.gridCols = row.seats.length;
    }

    renderGrid();
    updateLiveStats();

    showToast(
      `Added seat ${row.rowLabel}-${seatNumber} to Row ${row.rowLabel}`,
      "success",
    );
  }

  // function handleAddSeatToRow() {
  //   const targetIdx = parseInt(dom.rowSelectTarget?.value, 10);
  //   if (isNaN(targetIdx) || !state.layout.rows[targetIdx]) {
  //     showToast("Please select a target row first", "warning");
  //     return;
  //   }

  //   const row = state.layout.rows[targetIdx];
  //   if (row.seats.length >= 60) {
  //     showToast("Maximum 60 positions allowed per row", "warning");
  //     return;
  //   }

  //   pushUndoSnapshot();

  //   // Determine the next sequential seat number for physical seats in this row
  //   const maxSeatNum = row.seats.reduce(
  //     (max, s) => (s.seatNumber && s.seatNumber > max ? s.seatNumber : max),
  //     0,
  //   );
  //   const nextSeatNum = maxSeatNum + 1;
  //   const nextCol = row.seats.length;

  //   row.seats.push({
  //     seatId: `${row.rowLabel}-${nextSeatNum}`,
  //     colIndex: nextCol,
  //     seatNumber: nextSeatNum,
  //     category: "standard",
  //     type: "seat",
  //     price: null,
  //   });

  //   row.seatCount = row.seats.filter((s) => s.type === "seat").length;

  //   if (row.seats.length > (state.layout.gridCols || 0)) {
  //     state.layout.gridCols = row.seats.length;
  //   }

  //   renderGrid();
  //   updateLiveStats();
  //   showToast(
  //     `Added seat ${row.rowLabel}-${nextSeatNum} to Row ${row.rowLabel}`,
  //     "success",
  //   );
  // }

  function handleRemoveSeatFromRow() {
    const targetIdx = parseInt(dom.rowSelectTarget?.value, 10);

    if (isNaN(targetIdx) || !state.layout.rows[targetIdx]) {
      showToast("Please select a target row first", "warning");
      return;
    }

    const row = state.layout.rows[targetIdx];

    if (row.seats.length <= 1) {
      showToast("Row must have at least one position", "warning");
      return;
    }

    // Find selected cells that belong to the target row
    const selectedCells = [];

    state.selectedSeatIds.forEach((key) => {
      const cell = findCellByKey(key);

      if (cell.rIdx === targetIdx && cell.cIdx !== -1) {
        selectedCells.push(cell);
      }
    });

    // Require an explicit seat selection
    if (selectedCells.length === 0) {
      showToast("Select a seat in the target row to remove", "warning");
      return;
    }

    if (selectedCells.length > 1) {
      showToast("Select only one position to remove", "warning");
      return;
    }

    const selectedCell = selectedCells[0];

    pushUndoSnapshot();

    const removed = row.seats[selectedCell.cIdx];

    row.seats[selectedCell.cIdx] = {
      type: "space",
      colIndex: selectedCell.cIdx,
      seatNumber: null,
      seatId: null,
      category: null,
      price: null,
    };

    row.seatCount = row.seats.filter((s) => s.type === "seat").length;

    state.selectedSeatIds.clear();

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();

    showToast(
      `Removed ${removed.seatId || "position"} from Row ${row.rowLabel}`,
      "info",
    );
  }

  function handleAddColumn() {
    if (!state.layout || !Array.isArray(state.layout.rows) || state.layout.rows.length === 0) {
      showToast("Layout must contain at least one row", "warning");
      return;
    }

    // Maximum allowed column limit (backend validation enforces max 50 columns)
    const anyRowAtMax = state.layout.rows.some((row) => row.seats && row.seats.length >= 50);
    if (anyRowAtMax) {
      showToast("Maximum column limit (50) reached", "warning");
      return;
    }

    pushUndoSnapshot();

    state.layout.rows.forEach((row) => {
      if (!Array.isArray(row.seats)) {
        row.seats = [];
      }

      // Generate seat number sequentially for this row based on the highest existing physical seat
      const maxSeatNum = row.seats.reduce((max, s) => {
        const num = Number(s.seatNumber);
        return Number.isInteger(num) && num > max ? num : max;
      }, 0);

      let nextSeatNum = maxSeatNum + 1;
      while (row.seats.some((s) => s.seatId === `${row.rowLabel}-${nextSeatNum}`)) {
        nextSeatNum++;
      }

      const nextColIndex = row.seats.length;
      const newSeat = {
        seatId: `${row.rowLabel}-${nextSeatNum}`,
        colIndex: nextColIndex,
        seatNumber: nextSeatNum,
        category: "standard",
        type: "seat",
        price: null,
      };

      row.seats.push(newSeat);
      row.seatCount = row.seats.filter((s) => s.type === "seat").length;
    });

    state.layout.gridCols = Math.max(
      ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
      10,
    );

    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    showToast(`Added a new seat column across all ${state.layout.rows.length} rows`, "success");
  }

  function handleRemoveColumn() {
    if (!state.layout || !Array.isArray(state.layout.rows) || state.layout.rows.length === 0) {
      showToast("Layout must contain at least one row", "warning");
      return;
    }

    const anyRowAtMin = state.layout.rows.some((row) => !row.seats || row.seats.length <= 1);
    if (anyRowAtMin) {
      showToast("Cannot remove column: each row must have at least one position", "warning");
      return;
    }

    pushUndoSnapshot();

    state.layout.rows.forEach((row) => {
      if (Array.isArray(row.seats) && row.seats.length > 0) {
        row.seats.pop();
        row.seatCount = row.seats.filter((s) => s.type === "seat").length;
      }
    });

    state.layout.gridCols = Math.max(
      ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
      1,
    );

    clearSelection();
    renderGrid();
    updateLiveStats();
    updatePropertiesPanel();
    showToast(`Removed the last column across all rows`, "info");
  }

  // -------------------------------------------------------------
  // Live Statistics Calculation
  // -------------------------------------------------------------
  function updateLiveStats() {
    if (!state.layout || !Array.isArray(state.layout.rows)) return;

    let totalPhysical = 0;
    let activeSellable = 0;
    let blockedCount = 0;
    let aisleCount = 0;
    let estRevenue = 0;

    const catCounts = {};
    state.categories.forEach((c) => {
      catCounts[c.categoryId] = 0;
    });

    state.layout.rows.forEach((row) => {
      row.seats.forEach((seat) => {
        const type = seat.type || "seat";

        if (type === "seat") {
          activeSellable++;
          totalPhysical++;

          const catId = seat.category || "standard";
          catCounts[catId] = (catCounts[catId] || 0) + 1;

          const catObj = getCategoryObj(catId);
          const price =
            seat.price != null ? seat.price : catObj ? catObj.price : 150;
          estRevenue += price;
        } else if (type === "blocked") {
          blockedCount++;
          totalPhysical++;
        } else if (type === "space" || type === "aisle") {
          aisleCount++;
        }
      });
    });

    const maxGridCols = Math.max(
      ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
      0,
    );
    if (Array.isArray(state.layout.rowAisles)) {
      state.layout.rowAisles.forEach((aisle) => {
        const removed = Array.isArray(aisle.removedCols)
          ? aisle.removedCols.length
          : 0;
        aisleCount += Math.max(maxGridCols - removed, 0);
      });
    }

    // Update state layout cache
    state.layout.totalSeats = totalPhysical;
    state.layout.activeSeats = activeSellable;
    state.layout.blockedSeats = blockedCount;

    // Update DOM
    if (dom.statActiveSeats) dom.statActiveSeats.innerText = activeSellable;
    if (dom.statBlockedSeats) dom.statBlockedSeats.innerText = blockedCount;
    if (dom.statAisleSpaces) dom.statAisleSpaces.innerText = aisleCount;
    if (dom.statTotalSeats) dom.statTotalSeats.innerText = totalPhysical;
    if (dom.statEstRevenue)
      dom.statEstRevenue.innerText = `₹${estRevenue.toLocaleString("en-IN")}`;

    // Render Progress Bar & Legend
    renderCategoryProgressBar(catCounts, activeSellable);
    renderCategoryLegend(catCounts, aisleCount);
  }

  function renderCategoryProgressBar(catCounts, totalActive) {
    if (!dom.categoryProgressBar) return;
    dom.categoryProgressBar.innerHTML = "";

    if (totalActive === 0) return;

    state.categories.forEach((cat) => {
      const count = catCounts[cat.categoryId] || 0;
      if (count > 0) {
        const pct = (count / totalActive) * 100;
        const seg = document.createElement("div");
        seg.className = "cat-progress-segment";
        seg.style.width = `${pct}%`;
        seg.style.backgroundColor = cat.color || "#3b82f6";
        seg.title = `${cat.name}: ${count} seats (${pct.toFixed(1)}%)`;
        dom.categoryProgressBar.appendChild(seg);
      }
    });
  }

  function renderCategoryLegend(catCounts, aisleCount) {
    if (!dom.categoryLegendContainer) return;
    dom.categoryLegendContainer.innerHTML = "";

    // Render Category Chips
    state.categories.forEach((cat) => {
      const count = catCounts[cat.categoryId] || 0;
      const chip = document.createElement("div");
      chip.className = "category-chip";
      chip.innerHTML = `
        <span class="category-dot" style="background-color: ${cat.color || "#3b82f6"};"></span>
        <span>${cat.name}</span>
        <span class="badge bg-light text-dark border">₹${cat.price}</span>
        <span class="text-muted small ms-1">(${count})</span>
      `;
      dom.categoryLegendContainer.appendChild(chip);
    });

    // Render Aisle / Walkway indicator in legend
    if (aisleCount > 0) {
      const aisleChip = document.createElement("div");
      aisleChip.className = "category-chip";
      aisleChip.innerHTML = `
        <span class="aisle-legend-indicator me-1"></span>
        <span>Aisle / Walkway</span>
        <span class="text-muted small ms-1">(${aisleCount})</span>
      `;
      dom.categoryLegendContainer.appendChild(aisleChip);
    }
  }

  // -------------------------------------------------------------
  // Zoom Handling
  // -------------------------------------------------------------
  function changeZoom(delta) {
    setZoom(state.zoomLevel + delta);
  }

  function setZoom(val) {
    const clamped = Math.min(Math.max(val, 0.6), 1.6);
    state.zoomLevel = clamped;
    if (dom.matrixContainer) {
      dom.matrixContainer.style.transform = `scale(${clamped})`;
    }
    if (dom.zoomIndicator) {
      dom.zoomIndicator.innerText = `${Math.round(clamped * 100)}%`;
    }
  }

  // -------------------------------------------------------------
  // Save Draft & Publish
  // -------------------------------------------------------------
  async function saveDraft(isAuto = false) {
    if (!state.layout) return;

    const payload = serializeCurrentLayout();

    if (dom.saveDraftBtn) {
      dom.saveDraftBtn.disabled = true;
      dom.saveDraftBtn.innerHTML =
        '<span class="spinner-border spinner-border-sm me-1"></span> Saving...';
    }

    try {
      const url = `/manager/theaters/${state.theaterId}/screens/${state.screenId}/layout/draft`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to save draft layout");
      }

      state.layout._id = data.layout._id;
      state.layout.version = data.layout.version;
      state.layout.updatedAt = data.layout.updatedAt;

      updateStatusBadge(null, data.layout);
      showToast(data.message || "Draft saved successfully", "success");
    } catch (err) {
      console.error("Save draft error:", err);
      showToast(err.message || "Error saving draft", "danger");
    } finally {
      if (dom.saveDraftBtn) {
        dom.saveDraftBtn.disabled = false;
        dom.saveDraftBtn.innerHTML =
          '<i class="fa-solid fa-floppy-disk me-1"></i> Save Draft';
      }
    }
  }

  function openPublishModal() {
    if (!state.layout) return;

    if (state.layout.activeSeats < 1) {
      showToast("Cannot publish layout without any sellable seats", "danger");
      return;
    }

    if (dom.publishSummaryText) {
      dom.publishSummaryText.innerText = `This screen will be published with ${state.layout.activeSeats} sellable seats and ${state.layout.blockedSeats || 0} blocked positions across ${state.layout.rows.length} rows.`;
    }

    const modal = new bootstrap.Modal(dom.publishModalEl);
    modal.show();
  }

  async function handlePublishConfirm() {
    const payload = serializeCurrentLayout();

    if (dom.publishConfirmBtn) {
      dom.publishConfirmBtn.disabled = true;
      dom.publishConfirmBtn.innerHTML =
        '<span class="spinner-border spinner-border-sm me-1"></span> Publishing...';
    }

    try {
      const url = `/manager/theaters/${state.theaterId}/screens/${state.screenId}/layout/publish`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to publish layout");
      }

      const modalInstance = bootstrap.Modal.getInstance(dom.publishModalEl);
      if (modalInstance) modalInstance.hide();

      state.layout = data.layout;
      updateStatusBadge(data.layout, null);
      showToast(
        "Seat layout published successfully! It is now active for future shows.",
        "success",
      );
    } catch (err) {
      console.error("Publish error:", err);
      showToast(err.message || "Failed to publish layout", "danger");
    } finally {
      if (dom.publishConfirmBtn) {
        dom.publishConfirmBtn.disabled = false;
        dom.publishConfirmBtn.innerHTML =
          '<i class="fa-solid fa-check-circle me-1"></i> Confirm & Publish';
      }
    }
  }

  function serializeCurrentLayout() {
    return {
      name: state.layout.name || `${state.screen?.name || "Screen"} Layout`,
      gridRows: state.layout.rows.length,
      gridCols: state.layout.gridCols || 10,
      categories: state.categories,
      rowAisles: Array.isArray(state.layout.rowAisles)
        ? state.layout.rowAisles.map((aisle) => ({
            id: aisle.id || undefined,
            afterRowIndex: Number(aisle.afterRowIndex),
            type: "aisle",
            aisleWidth: Number(aisle.aisleWidth) || 1,
            removedCols: Array.isArray(aisle.removedCols)
              ? [...aisle.removedCols]
              : [],
          }))
        : [],
      rows: state.layout.rows.map((row, rIdx) => ({
        rowIndex: rIdx,
        rowLabel: row.rowLabel,
        seatCount: row.seats.filter((s) => s.type === "seat").length,
        seats: row.seats.map((seat, cIdx) => {
          const isAisle = seat.type === "aisle" || seat.type === "space";
          return {
            seatId: isAisle ? null : seat.seatId,
            colIndex: cIdx,
            seatNumber: isAisle ? null : seat.seatNumber,
            category: isAisle ? null : seat.category || "standard",
            type: isAisle ? "aisle" : seat.type || "seat",
            aisleWidth: isAisle ? Number(seat.aisleWidth) || 1 : 1,
            price: isAisle
              ? null
              : seat.price != null
                ? Number(seat.price)
                : null,
          };
        }),
      })),
    };
  }

  // -------------------------------------------------------------
  // Preview Modal
  // -------------------------------------------------------------
  function openPreviewModal() {
    const previewContainer = document.getElementById("previewGridWrapper");
    const previewStats = document.getElementById("previewStatsText");
    if (!previewContainer) return;

    previewContainer.innerHTML = "";

    if (previewStats && state.layout) {
      previewStats.innerText = `${state.layout.activeSeats} Sellable Seats • ${state.layout.rows.length} Rows`;
    }

    state.layout.rows.forEach((row, rIdx) => {
      const rDiv = document.createElement("div");
      rDiv.className = "d-flex align-items-center justify-content-center gap-1";

      const lSpan = document.createElement("span");
      lSpan.className = "text-muted small fw-bold me-2";
      lSpan.style.width = "20px";
      lSpan.innerText = row.rowLabel;
      rDiv.appendChild(lSpan);

      row.seats.forEach((seat, cIdx) => {
        const sSpan = document.createElement("span");
        const type = seat.type || "seat";
        sSpan.className = `preview-seat type-${type}`;

        // Calculate preview vertical shift if any horizontal aisles above rIdx were deleted at cIdx
        let totalShiftPx = 0;
        if (Array.isArray(state.layout.rowAisles)) {
          state.layout.rowAisles.forEach((aisle) => {
            if (
              Number(aisle.afterRowIndex) < rIdx &&
              Array.isArray(aisle.removedCols) &&
              aisle.removedCols.includes(cIdx)
            ) {
              const aisleW = Number(aisle.aisleWidth) || 1;
              totalShiftPx += (28 * aisleW) + 4;
            }
          });
        }
        if (totalShiftPx > 0) {
          sSpan.style.transform = `translateY(-${totalShiftPx}px)`;
        }

        if (type === "aisle" || type === "space") {
          const w = seat.aisleWidth || 1;
          sSpan.style.setProperty("--aisle-width", w);
          sSpan.style.width = `calc(28px * ${w})`;
          sSpan.style.minWidth = "16px";
        } else if (type === "seat") {
          const cat = getCategoryObj(seat.category);
          sSpan.style.backgroundColor = cat?.color || "#3b82f6";
          sSpan.innerText = seat.seatNumber;
        } else if (type === "blocked") {
          sSpan.innerText = "✕";
        }

        rDiv.appendChild(sSpan);
      });

      previewContainer.appendChild(rDiv);

      // Render horizontal row aisle after this row, if one exists
      const rowAisle = (state.layout.rowAisles || []).find(
        (aisle) => aisle.afterRowIndex === rIdx,
      );
      if (rowAisle) {
        const aisleRowDiv = document.createElement("div");
        aisleRowDiv.className =
          "d-flex align-items-center justify-content-center gap-1 preview-horizontal-aisle-row";
        const spacer = document.createElement("span");
        spacer.style.width = "20px";
        spacer.className = "me-2";
        aisleRowDiv.appendChild(spacer);

        const w = rowAisle.aisleWidth || 1;
        const maxCols = Math.max(
          ...state.layout.rows.map((r) => (r.seats ? r.seats.length : 0)),
        );
        for (let c = 0; c < maxCols; c++) {
          if (Array.isArray(rowAisle.removedCols) && rowAisle.removedCols.includes(c)) {
            const emptyP = document.createElement("span");
            emptyP.style.width = "28px";
            emptyP.style.visibility = "hidden";
            aisleRowDiv.appendChild(emptyP);
            continue;
          }
          const aBlock = document.createElement("span");
          aBlock.className =
            "preview-seat type-aisle preview-horizontal-aisle-block";
          aBlock.style.setProperty("--aisle-width", w);
          aBlock.style.height = `calc(28px * ${w})`;
          aBlock.style.width = "28px";
          aisleRowDiv.appendChild(aBlock);
        }
        previewContainer.appendChild(aisleRowDiv);
      }
    });

    const modal = new bootstrap.Modal(dom.previewModalEl);
    modal.show();
  }

  // -------------------------------------------------------------
  // Notification Toast Helper
  // -------------------------------------------------------------
  function showToast(message, type = "success") {
    const toastEl = document.getElementById("editorToast");
    const toastMsgEl = document.getElementById("editorToastMessage");
    if (!toastEl || !toastMsgEl) return;

    toastEl.classList.remove(
      "bg-success",
      "bg-danger",
      "bg-warning",
      "bg-info",
    );
    if (type === "success") toastEl.classList.add("bg-success");
    else if (type === "danger") toastEl.classList.add("bg-danger");
    else if (type === "warning")
      toastEl.classList.add("bg-warning", "text-dark");
    else toastEl.classList.add("bg-info");

    toastMsgEl.innerText = message;
    const toast = new bootstrap.Toast(toastEl, { delay: 4000 });
    toast.show();
  }

  function showLoadingSpinner(show) {
    const spinner = document.getElementById("canvasLoadingOverlay");
    if (spinner) {
      spinner.style.display = show ? "flex" : "none";
    }
  }
})();
