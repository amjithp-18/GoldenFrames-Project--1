const mongoose = require("mongoose");
const Theater = require("../models/theater");
const Screen = require("../models/screen");
const SeatLayout = require("../models/seatLayout");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

const DEFAULT_CATEGORIES = [
  { categoryId: "standard", name: "Standard", price: 150, color: "#3b82f6" },
  { categoryId: "premium", name: "Premium", price: 220, color: "#10b981" },
  { categoryId: "vip", name: "VIP", price: 320, color: "#f59e0b" },
  { categoryId: "recliner", name: "Recliner", price: 420, color: "#ec4899" },
];

/**
 * Server-side verification of theater ownership and screen membership.
 * Ensures the logged-in manager owns the theater and the screen belongs to that theater.
 */
async function verifyTheaterAndScreenOwnership(theaterId, screenId, managerId) {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    const error = new Error(MESSAGES.SEAT_LAYOUT.INVALID_THEATER_ID);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  if (!screenId || !mongoose.Types.ObjectId.isValid(screenId)) {
    const error = new Error(MESSAGES.SEAT_LAYOUT.INVALID_SCREEN_ID);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    const error = new Error(MESSAGES.THEATER.NOT_FOUND);
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  const theaterOwnerId = (theater.managerId || theater.manager)?.toString();
  const currentMgrStr = managerId?.toString();

  if (!currentMgrStr || theaterOwnerId !== currentMgrStr) {
    const error = new Error(MESSAGES.SCREEN.OWNERSHIP_DENIED);
    error.statusCode = HTTP_STATUS.FORBIDDEN;
    throw error;
  }

  const screen = await Screen.findOne({
    _id: screenId,
    theater: theater._id,
    isDeleted: { $ne: true },
  });

  if (!screen) {
    const error = new Error(MESSAGES.SCREEN.NOT_FOUND);
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  return { theater, screen };
}

/**
 * Generate default seat grid configuration from Screen dimensions.
 * Creates rows labeled A..Z with sequential seats (A-1, A-2...).
 */
function generateDefaultLayout(screen) {
  const totalRows = Math.min(Math.max(Number(screen.totalRows) || 1, 1), 26);
  const seatsPerRow = Math.min(Math.max(Number(screen.seatsPerRow) || 1, 1), 50);

  const categories = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES));

  const rows = [];
  for (let r = 0; r < totalRows; r++) {
    const rowLabel = String.fromCharCode(65 + r); // A, B, C...

    // Categorize top rows if screen has sufficient depth
    let rowCategory = "standard";
    if (totalRows >= 8) {
      if (r < 2) rowCategory = "recliner";
      else if (r < 4) rowCategory = "vip";
      else if (r < 6) rowCategory = "premium";
    } else if (totalRows >= 4) {
      if (r === 0) rowCategory = "vip";
      else if (r === 1) rowCategory = "premium";
    }

    const seats = [];
    for (let c = 0; c < seatsPerRow; c++) {
      const seatNumber = c + 1;
      seats.push({
        seatId: `${rowLabel}-${seatNumber}`,
        colIndex: c,
        seatNumber: seatNumber,
        category: rowCategory,
        type: "seat",
        price: null,
      });
    }

    rows.push({
      rowIndex: r,
      rowLabel: rowLabel,
      seatCount: seatsPerRow,
      seats: seats,
    });
  }

  const totalSeats = totalRows * seatsPerRow;

  return {
    name: `${screen.name} Default Layout`,
    gridRows: totalRows,
    gridCols: seatsPerRow,
    categories: categories,
    rows: rows,
    totalSeats: totalSeats,
    activeSeats: totalSeats,
    blockedSeats: 0,
  };
}

/**
 * Validate layout payload structure, seat categorization, and uniqueness.
 * Enforces strict rules when isPublishing is true.
 */
function validateLayoutPayload(data, screen, isPublishing = false) {
  const errors = [];

  const gridRows = parseInt(data.gridRows, 10);
  const gridCols = parseInt(data.gridCols, 10);

  if (isNaN(gridRows) || gridRows < 1 || gridRows > 26) {
    errors.push("Grid rows must be between 1 and 26");
  }

  if (isNaN(gridCols) || gridCols < 1 || gridCols > 50) {
    errors.push("Grid columns must be between 1 and 50");
  }

  // Validate Categories
  if (!Array.isArray(data.categories) || data.categories.length === 0) {
    errors.push("At least one seat category is required");
  }

  const validCategoryIds = new Set();
  const sanitizedCategories = [];

  if (Array.isArray(data.categories)) {
    data.categories.forEach((cat, index) => {
      const id = String(cat.categoryId || "").trim().toLowerCase();
      const name = String(cat.name || "").trim();
      const price = Number(cat.price);

      if (!id) {
        errors.push(`Category at index ${index} must have a valid identifier`);
      } else if (validCategoryIds.has(id)) {
        errors.push(`Duplicate category identifier: ${id}`);
      } else {
        validCategoryIds.add(id);
      }

      if (!name) {
        errors.push(`Category '${id || index}' must have a name`);
      }

      if (isNaN(price) || price < 0) {
        errors.push(`Category '${name || id}' price must be a valid non-negative number`);
      }

      sanitizedCategories.push({
        categoryId: id,
        name: name || id,
        price: isNaN(price) || price < 0 ? 150 : price,
        color: cat.color ? String(cat.color).trim() : "#3b82f6",
      });
    });
  }

  // Validate Rows and Seats
  if (!Array.isArray(data.rows) || data.rows.length === 0) {
    errors.push("Layout must contain at least one row");
  }

  const sanitizedRows = [];
  const seenSeatIds = new Set();
  let totalSeats = 0;
  let activeSeats = 0;
  let blockedSeats = 0;

  if (Array.isArray(data.rows)) {
    data.rows.forEach((row, rIdx) => {
      const rowIndex = parseInt(row.rowIndex, 10);
      const rowLabel = String(row.rowLabel || "").trim().toUpperCase();

      if (!rowLabel) {
        errors.push(`Row at index ${rIdx} must have a label (e.g. A, B, C)`);
      }

      const rowSeats = [];
      let rowSellableCount = 0;

      if (Array.isArray(row.seats)) {
        row.seats.forEach((seat, cIdx) => {
          const colIndex = parseInt(seat.colIndex, 10);
          const type = ["seat", "space", "aisle", "blocked"].includes(seat.type)
            ? seat.type
            : "seat";

          let category = String(seat.category || "standard").trim().toLowerCase();
          if (!validCategoryIds.has(category)) {
            category = sanitizedCategories[0]?.categoryId || "standard";
          }

          const rawSeatId = seat.seatId ? String(seat.seatId).trim() : "";
          const seatNumber = seat.seatNumber ? parseInt(seat.seatNumber, 10) : null;

          if (type === "seat" || type === "blocked") {
            const finalSeatId = rawSeatId || `${rowLabel}-${colIndex + 1}`;

            if (seenSeatIds.has(finalSeatId)) {
              errors.push(`Duplicate seat ID detected: '${finalSeatId}' in row ${rowLabel}`);
            } else {
              seenSeatIds.add(finalSeatId);
            }

            if (type === "seat") {
              activeSeats += 1;
              totalSeats += 1;
              rowSellableCount += 1;
            } else {
              blockedSeats += 1;
              totalSeats += 1;
            }

            rowSeats.push({
              seatId: finalSeatId,
              colIndex: isNaN(colIndex) ? cIdx : colIndex,
              seatNumber: seatNumber || colIndex + 1,
              category: category,
              type: type,
              price: seat.price != null && !isNaN(Number(seat.price)) ? Number(seat.price) : null,
            });
          } else {
            // Space or aisle (no fake seat IDs, preserve adjustable aisle width)
            const width = seat.aisleWidth != null && !isNaN(Number(seat.aisleWidth))
              ? Math.min(Math.max(Number(seat.aisleWidth), 0.5), 4)
              : 1;

            rowSeats.push({
              seatId: null,
              colIndex: isNaN(colIndex) ? cIdx : colIndex,
              seatNumber: null,
              category: null,
              type: type,
              aisleWidth: width,
              price: null,
            });
          }
        });
      }

      sanitizedRows.push({
        rowIndex: isNaN(rowIndex) ? rIdx : rowIndex,
        rowLabel: rowLabel || String.fromCharCode(65 + rIdx),
        seatCount: rowSellableCount,
        seats: rowSeats,
      });
    });
  }

  // Validate Horizontal Row Aisles
  const sanitizedRowAisles = [];
  if (Array.isArray(data.rowAisles)) {
    const seenBoundaries = new Set();
    data.rowAisles.forEach((aisle) => {
      const afterRowIndex = parseInt(aisle.afterRowIndex, 10);
      if (
        !isNaN(afterRowIndex) &&
        afterRowIndex >= 0 &&
        afterRowIndex < sanitizedRows.length - 1 &&
        !seenBoundaries.has(afterRowIndex)
      ) {
        seenBoundaries.add(afterRowIndex);
        const width =
          aisle.aisleWidth != null && !isNaN(Number(aisle.aisleWidth))
            ? Math.min(Math.max(Number(aisle.aisleWidth), 0.5), 4)
            : 1;
        sanitizedRowAisles.push({
          id: aisle.id ? String(aisle.id).trim() : `row-aisle-${afterRowIndex}-${Date.now()}`,
          afterRowIndex: afterRowIndex,
          type: "aisle",
          aisleWidth: width,
          removedCols: Array.isArray(aisle.removedCols)
            ? aisle.removedCols
                .map((c) => parseInt(c, 10))
                .filter((c) => !isNaN(c) && c >= 0)
            : [],
        });
      }
    });
  }

  // Publishing strict constraints (Requirement 8)
  if (isPublishing) {
    if (activeSeats < 1) {
      errors.push(MESSAGES.SEAT_LAYOUT.NO_SELLABLE_SEATS);
    }
  }

  if (errors.length > 0) {
    const error = new Error(errors.join(". "));
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    error.validationErrors = errors;
    throw error;
  }

  return {
    name: data.name ? String(data.name).trim() : `${screen.name} Layout`,
    gridRows: gridRows,
    gridCols: gridCols,
    categories: sanitizedCategories,
    rowAisles: sanitizedRowAisles,
    rows: sanitizedRows,
    totalSeats: totalSeats,
    activeSeats: activeSeats,
    blockedSeats: blockedSeats,
  };
}

/**
 * Retrieve layout status and configurations for a specific screen.
 */
async function getScreenLayouts(theaterId, screenId, managerId) {
  const { theater, screen } = await verifyTheaterAndScreenOwnership(theaterId, screenId, managerId);

  const [publishedLayout, draftLayout] = await Promise.all([
    SeatLayout.findOne({
      screen: screen._id,
      status: "published",
      isDeleted: { $ne: true },
    }).lean(),
    SeatLayout.findOne({
      screen: screen._id,
      status: "draft",
      isDeleted: { $ne: true },
    })
      .sort({ updatedAt: -1 })
      .lean(),
  ]);

  return {
    theater,
    screen,
    publishedLayout,
    draftLayout,
  };
}

/**
 * Get existing draft or initialize a fresh draft from published layout or default dimensions.
 */
async function getOrCreateDraftLayout(theaterId, screenId, managerId) {
  const { theater, screen } = await verifyTheaterAndScreenOwnership(theaterId, screenId, managerId);

  // 1. Return active draft if one already exists
  let draft = await SeatLayout.findOne({
    screen: screen._id,
    status: "draft",
    isDeleted: { $ne: true },
  });

  if (draft) {
    return { theater, screen, layout: draft, isNew: false };
  }

  // 2. If a published layout exists, clone its geometry into a new draft
  const published = await SeatLayout.findOne({
    screen: screen._id,
    status: "published",
    isDeleted: { $ne: true },
  });

  if (published) {
    const draftPayload = {
      screen: screen._id,
      theater: theater._id,
      manager: managerId,
      name: `${published.name} (Draft)`,
      version: published.version + 1,
      status: "draft",
      isPublished: false,
      gridRows: published.gridRows,
      gridCols: published.gridCols,
      categories: published.categories,
      rowAisles: published.rowAisles || [],
      rows: published.rows,
      totalSeats: published.totalSeats,
      activeSeats: published.activeSeats,
      blockedSeats: published.blockedSeats,
    };

    draft = await SeatLayout.create(draftPayload);
    return { theater, screen, layout: draft, isNew: true };
  }

  // 3. Otherwise generate a default layout from screen dimensions
  const defaultLayout = generateDefaultLayout(screen);
  draft = await SeatLayout.create({
    screen: screen._id,
    theater: theater._id,
    manager: managerId,
    name: defaultLayout.name,
    version: 1,
    status: "draft",
    isPublished: false,
    gridRows: defaultLayout.gridRows,
    gridCols: defaultLayout.gridCols,
    categories: defaultLayout.categories,
    rows: defaultLayout.rows,
    totalSeats: defaultLayout.totalSeats,
    activeSeats: defaultLayout.activeSeats,
    blockedSeats: defaultLayout.blockedSeats,
  });

  return { theater, screen, layout: draft, isNew: true };
}


async function saveDraftLayout(theaterId, screenId, managerId, layoutData) {
  const { theater, screen } = await verifyTheaterAndScreenOwnership(theaterId, screenId, managerId);
  if (theater.isActive === false) {
    const error = new Error("Cannot modify seat layout for a blocked theater.");
    error.statusCode = HTTP_STATUS.FORBIDDEN;
    throw error;
  }

  const validated = validateLayoutPayload(layoutData, screen, false);

  let draft = await SeatLayout.findOne({
    screen: screen._id,
    status: "draft",
    isDeleted: { $ne: true },
  });

  if (layoutData.layoutId && mongoose.Types.ObjectId.isValid(layoutData.layoutId)) {
    const targetDoc = await SeatLayout.findById(layoutData.layoutId);
    if (targetDoc && targetDoc.status === "published") {
      // Never mutate published documents; target the draft instead
      console.warn(`[SeatLayout] Refusing to overwrite published layout ${targetDoc._id} via draft save.`);
    } else if (targetDoc && targetDoc.status === "draft") {
      draft = targetDoc;
    }
  }

  if (draft) {
    draft.name = validated.name || draft.name;
    draft.gridRows = validated.gridRows;
    draft.gridCols = validated.gridCols;
    draft.categories = validated.categories;
    draft.rowAisles = validated.rowAisles;
    draft.rows = validated.rows;
    draft.totalSeats = validated.totalSeats;
    draft.activeSeats = validated.activeSeats;
    draft.blockedSeats = validated.blockedSeats;
    await draft.save();
  } else {

    const latest = await SeatLayout.findOne({ screen: screen._id }).sort({ version: -1 });
    const version = (latest?.version || 0) + 1;

    draft = await SeatLayout.create({
      screen: screen._id,
      theater: theater._id,
      manager: managerId,
      name: validated.name || `${screen.name} Layout Draft`,
      version: version,
      status: "draft",
      isPublished: false,
      gridRows: validated.gridRows,
      gridCols: validated.gridCols,
      categories: validated.categories,
      rowAisles: validated.rowAisles,
      rows: validated.rows,
      totalSeats: validated.totalSeats,
      activeSeats: validated.activeSeats,
      blockedSeats: validated.blockedSeats,
    });
  }

  return {
    success: true,
    message: MESSAGES.SEAT_LAYOUT.DRAFT_SAVED,
    layout: draft,
  };
}


// * Publish layout.

async function publishLayout(theaterId, screenId, managerId, layoutData) {
  const { theater, screen } = await verifyTheaterAndScreenOwnership(theaterId, screenId, managerId);

  if (theater.status !== "approved") {
    const error = new Error(`Cannot publish seat layout for an unapproved theater (${theater.status})`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }
  if (theater.isActive === false) {
    const error = new Error("Cannot modify seat layout for a blocked theater.");
    error.statusCode = HTTP_STATUS.FORBIDDEN;
    throw error;
  }

  // Strict validation for publishing
  const validated = validateLayoutPayload(layoutData, screen, true);
  const latest = await SeatLayout.findOne({ screen: screen._id }).sort({ version: -1 });
  const nextVersion = (latest?.version || 0) + 1;

  await SeatLayout.updateMany(
    { screen: screen._id, status: "published" },
    { $set: { status: "archived" } }
  );

  // Create newly published layout document
  const publishedLayout = await SeatLayout.create({
    screen: screen._id,
    theater: theater._id,
    manager: managerId,
    name: validated.name || `${screen.name} Published Layout v${nextVersion}`,
    version: nextVersion,
    status: "published",
    isPublished: true,
    publishedAt: new Date(),
    gridRows: validated.gridRows,
    gridCols: validated.gridCols,
    categories: validated.categories,
    rowAisles: validated.rowAisles,
    rows: validated.rows,
    totalSeats: validated.totalSeats,
    activeSeats: validated.activeSeats,
    blockedSeats: validated.blockedSeats,
  });

  // Clean up any remaining draft for this screen now that changes have been published
  await SeatLayout.deleteMany({
    screen: screen._id,
    status: "draft",
  });

  console.log(
    `[Audit] Seat layout v${publishedLayout.version} published for screen '${screen.name}' (${screen._id}) by manager ${managerId}. Sellable seats: ${publishedLayout.activeSeats}`
  );

  return {
    success: true,
    message: MESSAGES.SEAT_LAYOUT.PUBLISHED,
    layout: publishedLayout,
  };
}

/**
 * Fetch all theaters, screens, and their seat layout statuses for the manager dashboard.
 */
async function getAllTheaterScreenLayouts(managerId) {
  if (!managerId) return { theaters: [], screens: [], stats: {} };

  const theaters = await Theater.find({
    managerId: managerId,
    isDeleted: { $ne: true },
  })
    .sort({ name: 1 })
    .lean();

  const theaterIds = theaters.map((t) => t._id);

  const screens = await Screen.find({
    theater: { $in: theaterIds },
    isDeleted: { $ne: true },
  })
    .populate("theater", "name city status")
    .sort({ createdAt: -1 })
    .lean();

  const screenIds = screens.map((s) => s._id);

  const [publishedLayouts, draftLayouts] = await Promise.all([
    SeatLayout.find({
      screen: { $in: screenIds },
      status: "published",
      isDeleted: { $ne: true },
    }).lean(),
    SeatLayout.find({
      screen: { $in: screenIds },
      status: "draft",
      isDeleted: { $ne: true },
    }).lean(),
  ]);

  const publishedMap = new Map();
  publishedLayouts.forEach((pl) => publishedMap.set(pl.screen.toString(), pl));

  const draftMap = new Map();
  draftLayouts.forEach((dl) => draftMap.set(dl.screen.toString(), dl));

  let totalPublished = 0;
  let totalDrafts = 0;
  let totalSellableSeats = 0;

  const screensWithLayouts = screens.map((scr) => {
    const sId = scr._id.toString();
    const published = publishedMap.get(sId) || null;
    const draft = draftMap.get(sId) || null;

    if (published) {
      totalPublished += 1;
      totalSellableSeats += published.activeSeats || 0;
    } else {
      totalSellableSeats += scr.totalSeats || 0;
    }

    if (draft) totalDrafts += 1;

    return {
      ...scr,
      publishedLayout: published,
      draftLayout: draft,
      hasLayout: Boolean(published || draft),
    };
  });

  return {
    theaters,
    screens: screensWithLayouts,
    stats: {
      totalScreens: screens.length,
      publishedCount: totalPublished,
      draftCount: totalDrafts,
      unconfiguredCount: screens.length - totalPublished,
      totalSellableSeats,
    },
  };
}

module.exports = {
  DEFAULT_CATEGORIES,
  verifyTheaterAndScreenOwnership,
  generateDefaultLayout,
  validateLayoutPayload,
  getScreenLayouts,
  getOrCreateDraftLayout,
  saveDraftLayout,
  publishLayout,
  getAllTheaterScreenLayouts,
};
