const crypto = require("crypto");
const mongoose = require("mongoose");
const Show = require("../models/show");
require("../models/movies");
require("../models/theater");
require("../models/screen");
const SeatLayout = require("../models/seatLayout");
const ShowSeat = require("../models/showSeat");
const Booking = require("../models/booking");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

const HOLD_DURATION_MINUTES = 10;
const MAX_SEATS_PER_RESERVATION = 10;

/**
 * Convert time string ("HH:mm" or "hh:mm AM/PM") into total minutes from midnight.
 */
function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return null;
  const str = timeStr.trim();

  // Match 12-hour format "hh:mm AM|PM"
  const ampmMatch = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const meridiem = ampmMatch[3].toUpperCase();
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (meridiem === "PM" && hours < 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }

  // Match 24-hour format "HH:mm"
  const match24 = str.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hours = parseInt(match24[1], 10);
    const minutes = parseInt(match24[2], 10);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return hours * 60 + minutes;
  }

  return null;
}

/**
 * Format minutes or raw time string to user-friendly "hh:mm AM/PM"
 */
function formatTime12h(timeStr) {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return timeStr;
  let h = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")} ${ampm}`;
}

/**
 * Check if a show has already passed / expired in IST time.
 */
function isShowExpired(show, currentDateTime = new Date()) {
  if (!show || !show.showDate) return true;
  if (show.status && show.status !== "scheduled") return true;
  if (show.isDeleted) return true;

  const showDate = new Date(show.showDate);
  const now = new Date(currentDateTime);

  // Compare calendar days in UTC midnight values
  const showDayVal = Date.UTC(
    showDate.getUTCFullYear(),
    showDate.getUTCMonth(),
    showDate.getUTCDate()
  );
  const nowDayVal = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  // Past date
  if (showDayVal < nowDayVal) return true;

  // Today - check if time has passed (stored IST wall clock)
  if (showDayVal === nowDayVal) {
    const timeStrToTest = show.endTime || show.startTime;
    if (timeStrToTest) {
      const showMins = parseTimeToMinutes(timeStrToTest);
      if (showMins !== null) {
        const IST_OFFSET_MINS = 330; // UTC+5:30
        const nowUtcMins = now.getUTCHours() * 60 + now.getUTCMinutes();
        const nowIstMins = (nowUtcMins + IST_OFFSET_MINS) % (24 * 60);
        if (showMins <= nowIstMins) return true;
      }
    }
  }

  return false;
}

/**
 * Format a Date object to a readable string (e.g. "Sun, 25 Oct 2026")
 */
function formatShowDate(dateObj) {
  if (!dateObj) return "";
  const d = new Date(dateObj);
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}


async function initializeShowSeatInventory(showId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const error = new Error("Invalid show identifier provided");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 1. Fetch Show
  const show = await Show.findOne({
    _id: showId,
    isDeleted: { $ne: true },
  });

  if (!show) {
    const error = new Error(MESSAGES.SHOW.NOT_FOUND || "Show not found");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  // 2. Determine and pin the published seat layout version
  let targetLayout = null;

  if (show.seatLayout) {
    targetLayout = await SeatLayout.findOne({
      _id: show.seatLayout,
      isDeleted: { $ne: true },
    }).lean();
  }

  if (!targetLayout) {
    // Find the currently published layout for this screen
    targetLayout = await SeatLayout.findOne({
      screen: show.screen,
      theater: show.theater,
      status: "published",
      isDeleted: { $ne: true },
    }).lean();

    // future layout publishing from corrupting the show's inventory.
    if (targetLayout) {
      await Show.findByIdAndUpdate(show._id, { seatLayout: targetLayout._id });
      show.seatLayout = targetLayout._id;
    }
  }

  if (!targetLayout || !Array.isArray(targetLayout.rows) || targetLayout.rows.length === 0) {
    return {
      initialized: false,
      message: "No published seat layout available for this screen.",
      totalSellableSeats: 0,
      newSeatsCount: 0,
    };
  }

  const sellableSeats = [];
  targetLayout.rows.forEach((row) => {
    (row.seats || []).forEach((seat) => {
      if (seat && seat.type === "seat" && seat.seatId) {
        sellableSeats.push({
          seatId: seat.seatId,
          seatNumber: seat.seatNumber,
          rowLabel: row.rowLabel,
          category: seat.category || "standard",
        });
      }
    });
  });

  if (sellableSeats.length === 0) {
    return {
      initialized: false,
      message: "The layout contains no sellable seats.",
      totalSellableSeats: 0,
      newSeatsCount: 0,
    };
  }

  const existingRecords = await ShowSeat.find({ show: show._id }).select("seatId status").lean();
  const existingSeatIdSet = new Set(existingRecords.map((r) => r.seatId));

  const docsToInsert = [];
  sellableSeats.forEach((seat) => {
    if (!existingSeatIdSet.has(seat.seatId)) {
      docsToInsert.push({
        show: show._id,
        seatId: seat.seatId,
        status: "available",
        holdToken: null,
        holdExpiresAt: null,
        booking: null,
        customer: null,
      });
    }
  });

  let newSeatsCount = 0;
  if (docsToInsert.length > 0) {
    try {
      const inserted = await ShowSeat.insertMany(docsToInsert, { ordered: false });
      newSeatsCount = inserted.length;
    } catch (insertErr) {

      if (insertErr.code !== 11000 && !insertErr.writeErrors?.some((e) => e.code === 11000)) {
        console.error("ShowSeat bulk insert error:", insertErr.message);
        throw insertErr;
      }
    }
  }

  return {
    initialized: true,
    totalSellableSeats: sellableSeats.length,
    existingSeatsCount: existingRecords.length,
    newSeatsCount: newSeatsCount,
    layoutId: targetLayout._id,
    layoutVersion: targetLayout.version,
  };
}


async function getShowSeatSelectionData(showId, currentUserId = null) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const error = new Error("Invalid show identifier provided");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const show = await Show.findOne({
    _id: showId,
    isDeleted: { $ne: true },
  })
    .populate("movie")
    .populate("theater")
    .populate("screen")
    .populate("seatLayout")
    .lean();

  if (!show) {
    const error = new Error(MESSAGES.SHOW.NOT_FOUND || "Show not found");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  if (show.status === "cancelled") {
    const error = new Error("This show has been cancelled");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    error.code = "SHOW_CANCELLED";
    error.show = show;
    throw error;
  }

  if (show.status !== "scheduled") {
    const error = new Error(`This show is currently ${show.status}`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    error.code = "SHOW_NOT_SCHEDULED";
    error.show = show;
    throw error;
  }

  // 3. Check if show is expired
  if (isShowExpired(show)) {
    const error = new Error("This showtime has already passed");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    error.code = "SHOW_EXPIRED";
    error.show = show;
    throw error;
  }


  if (!show.theater || show.theater.isDeleted || show.theater.status !== "approved" || show.theater.isActive === false) {
    const error = new Error("The cinema theater for this show is currently unavailable");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    error.code = "THEATER_UNAVAILABLE";
    throw error;
  }

  if (!show.screen || show.screen.isDeleted) {
    const error = new Error("The auditorium screen for this show is currently unavailable");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    error.code = "SCREEN_UNAVAILABLE";
    throw error;
  }

  // 5. Ensure ShowSeat inventory is initialized for this show
  await initializeShowSeatInventory(show._id);

  // 6. Query appropriate SeatLayout (pinned version or published)
  let publishedLayout = show.seatLayout;
  if (!publishedLayout || !Array.isArray(publishedLayout.rows)) {
    publishedLayout = await SeatLayout.findOne({
      screen: show.screen._id,
      theater: show.theater._id,
      status: "published",
      isDeleted: { $ne: true },
    }).lean();
  }

  // Prepare normalized show header metadata
  const showDetails = {
    _id: show._id,
    showDate: show.showDate,
    formattedDate: formatShowDate(show.showDate),
    startTime: formatTime12h(show.startTime),
    endTime: formatTime12h(show.endTime),
    rawStartTime: show.startTime,
    rawEndTime: show.endTime,
    ticketPrice: Number(show.ticketPrice) || 150,
    status: show.status,
    movie: {
      _id: show.movie?._id,
      title: show.movie?.title || "Movie",
      poster: show.movie?.poster || "/images/movie-poster-1.png",
      backdrop: show.movie?.backdrop || "",
      rating: show.movie?.rating || 0,
      runtime: show.movie?.runtime || 0,
      genres: Array.isArray(show.movie?.genres) ? show.movie.genres : [],
      language: show.movie?.language || "",
    },
    theater: {
      _id: show.theater._id,
      name: show.theater.name,
      address: show.theater.address || "",
      city: show.theater.city || "",
      state: show.theater.state || "",
      facilities: Array.isArray(show.theater.facilities) ? show.theater.facilities : [],
    },
    screen: {
      _id: show.screen._id,
      name: show.screen.name,
      screenType: show.screen.screenType || "2D",
      totalSeats: show.screen.totalSeats || 0,
    },
  };

  // 7. Handle missing published layout gracefully
  if (!publishedLayout || !Array.isArray(publishedLayout.rows) || publishedLayout.rows.length === 0) {
    return {
      show: showDetails,
      layout: null,
      hasPublishedLayout: false,
      message: "The seat layout for this screen has not been published yet.",
    };
  }

  // 8. Fetch current ShowSeat inventory states to overlay live status
  const inventoryRecords = await ShowSeat.find({ show: show._id }).lean();
  const inventoryMap = new Map();
  inventoryRecords.forEach((item) => {
    inventoryMap.set(item.seatId, item);
  });

  const now = new Date();

  // 9. Process layout categories & fallback pricing
  const categoryMap = new Map();
  const processedCategories = (publishedLayout.categories || []).map((cat) => {
    const cObj = {
      categoryId: cat.categoryId,
      name: cat.name || cat.categoryId,
      price: Number(cat.price) != null && !isNaN(Number(cat.price)) ? Number(cat.price) : showDetails.ticketPrice,
      color: cat.color || "#3b82f6",
    };
    categoryMap.set(cObj.categoryId, cObj);
    return cObj;
  });

  // Calculate track widths for shared CSS Grid columns
  const maxCols = publishedLayout.rows.reduce(
    (max, r) => (Array.isArray(r.seats) && r.seats.length > max ? r.seats.length : max),
    0
  );

  const columnWidths = [];
  for (let c = 0; c < maxCols; c++) {
    let maxAisleWidth = 1.0;
    let isAisleCol = false;
    publishedLayout.rows.forEach((r) => {
      const s = r.seats ? r.seats[c] : null;
      if (s && (s.type === "aisle" || s.type === "space")) {
        const w = s.aisleWidth != null ? Number(s.aisleWidth) : 1.0;
        if (w > maxAisleWidth) maxAisleWidth = w;
        isAisleCol = true;
      }
    });
    if (isAisleCol && maxAisleWidth !== 1.0) {
      columnWidths.push(`calc(34px * ${maxAisleWidth})`);
    } else {
      columnWidths.push("34px");
    }
  }

  // 10. Build sanitized, enriched rows with real-time seat availability
  const enrichedRows = publishedLayout.rows.map((row) => {
    const rowSeats = Array.isArray(row.seats)
      ? row.seats.map((seat, cIdx) => {
          const type = seat.type || "seat";
          const colIndex = seat.colIndex != null ? Number(seat.colIndex) : cIdx;
          const seatNumber = seat.seatNumber != null ? Number(seat.seatNumber) : null;
          const categoryId = seat.category ? seat.category.toLowerCase() : "standard";
          const catInfo = categoryMap.get(categoryId) || processedCategories[0] || {
            categoryId: "standard",
            name: "Standard",
            price: showDetails.ticketPrice,
            color: "#3b82f6",
          };

          // Pricing precedence:
          // 1. seat.price if valid and positive
          // 2. category.price
          // 3. show.ticketPrice
          let effectivePrice = showDetails.ticketPrice;
          if (seat.price != null && !isNaN(Number(seat.price)) && Number(seat.price) > 0) {
            effectivePrice = Number(seat.price);
          } else if (catInfo && catInfo.price != null) {
            effectivePrice = catInfo.price;
          }

          const seatId = seat.seatId || `${row.rowLabel}-${colIndex + 1}`;

          // Overlay real-time inventory status
          const inv = inventoryMap.get(seatId);
          let effectiveStatus = "available";
          let isHeldByCurrentUser = false;

          if (type === "blocked") {
            effectiveStatus = "blocked";
          } else if (inv) {
            if (inv.status === "booked") {
              effectiveStatus = "booked";
            } else if (inv.status === "held") {
              if (inv.holdExpiresAt && new Date(inv.holdExpiresAt) > now) {
                effectiveStatus = "held";
                if (currentUserId && inv.customer && inv.customer.toString() === currentUserId.toString()) {
                  isHeldByCurrentUser = true;
                }
              } else {
                // Expired hold is reclaimable / available
                effectiveStatus = "available";
              }
            } else {
              effectiveStatus = "available";
            }
          }

          return {
            seatId: type === "seat" || type === "blocked" ? seatId : null,
            seatNumber: seatNumber,
            rowLabel: row.rowLabel,
            colIndex: colIndex,
            type: type,
            category: categoryId,
            categoryName: catInfo.name,
            categoryColor: catInfo.color,
            price: type === "seat" ? effectivePrice : null,
            aisleWidth: seat.aisleWidth != null ? Number(seat.aisleWidth) : 1,
            isSelectable: type === "seat" && (effectiveStatus === "available" || isHeldByCurrentUser),
            status: effectiveStatus,
            isHeldByCurrentUser: isHeldByCurrentUser,
          };
        })
      : [];

    return {
      rowIndex: row.rowIndex,
      rowLabel: row.rowLabel,
      seatCount: row.seatCount || 0,
      seats: rowSeats,
    };
  });

  const processedLayout = {
    _id: publishedLayout._id,
    name: publishedLayout.name,
    version: publishedLayout.version,
    gridRows: publishedLayout.gridRows,
    gridCols: publishedLayout.gridCols,
    maxCols: maxCols,
    columnWidths: columnWidths,
    gridTemplateCols: `32px ${columnWidths.join(" ")} 32px`,
    categories: processedCategories,
    rowAisles: publishedLayout.rowAisles || [],
    rows: enrichedRows,
    totalSeats: publishedLayout.totalSeats || 0,
    activeSeats: publishedLayout.activeSeats || 0,
    blockedSeats: publishedLayout.blockedSeats || 0,
  };

  return {
    show: showDetails,
    layout: processedLayout,
    hasPublishedLayout: true,
  };
}

/**
 * Server-side validation of user-selected seats.
 * Validates existence, type, pricing, and live availability.
 */
async function validateSelectedSeats(showId, seatIds = [], currentUserId = null) {
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    const error = new Error("Please select at least one seat to proceed");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }



  // Check for duplicate seat IDs in request
  const uniqueSeatIds = new Set(seatIds);
  if (uniqueSeatIds.size !== seatIds.length) {
    const error = new Error("Duplicate seat selections are not allowed");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const { show, layout, hasPublishedLayout } = await getShowSeatSelectionData(showId, currentUserId);

  if (!hasPublishedLayout || !layout) {
    const error = new Error("No published seat layout available for this show");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // Index physical seats
  const seatLookup = new Map();
  layout.rows.forEach((row) => {

    (row.seats || []).forEach((seat) => {
      if (seat.seatId) {
        seatLookup.set(seat.seatId, seat);
      }
    });
  });


  // Query live ShowSeat inventory
  const inventory = await ShowSeat.find({
    show: show._id,
    seatId: { $in: seatIds },
  }).lean();

  const invMap = new Map();
  inventory.forEach((item) => invMap.set(item.seatId, item));

  const now = new Date();
  const validatedSeats = [];
  let subtotal = 0;

  for (const sId of seatIds) {
    const seat = seatLookup.get(sId);
    if (!seat) {
      const error = new Error(`Seat "${sId}" does not exist in the screen layout`);
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }

    if (seat.type !== "seat") {
      const error = new Error(`Seat "${sId}" is not available for selection (${seat.type})`);
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }



    // Check inventory record
    const inv = invMap.get(sId);
    if (inv) {
      if (inv.status === "booked") {
        const error = new Error(`Seat "${sId}" is already booked.`);
        error.statusCode = HTTP_STATUS.CONFLICT;
        throw error;
      }

      if (inv.status === "held" && inv.holdExpiresAt && new Date(inv.holdExpiresAt) > now) {
        const isMyHold = currentUserId && inv.customer && inv.customer.toString() === currentUserId.toString();
        if (!isMyHold) {
          const error = new Error(`Seat "${sId}" is currently reserved by another customer.`);
          error.statusCode = HTTP_STATUS.CONFLICT;
          throw error;
        }
      }
    }

    validatedSeats.push({
      seatId: seat.seatId,
      seatNumber: seat.seatNumber,
      rowLabel: seat.rowLabel,
      category: seat.category,
      categoryName: seat.categoryName,
      price: seat.price,
    });

    subtotal += seat.price;
  }

  return {
    success: true,
    showId: show._id,
    seatCount: validatedSeats.length,
    seats: validatedSeats,
    subtotal: subtotal,
    currency: "INR",
  };
}


// * Temporary Hold Operation with Double-Booking Concurrency Strategy

async function holdSelectedSeats(showId, seatIds = [], userId) {
  // 1. Authenticated customer validation
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const error = new Error(MESSAGES.COMMON.UNAUTHORIZED || "Please log in to reserve seats");
    error.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw error;
  }

  // 2. Validate seat selection payload
  if (!Array.isArray(seatIds) || seatIds.length === 0) {
    const error = new Error("Please select at least one seat to proceed");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  if (seatIds.length > MAX_SEATS_PER_RESERVATION) {
    const error = new Error(`You can select a maximum of ${MAX_SEATS_PER_RESERVATION} seats per booking.`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // Reject duplicates
  const uniqueSeatIds = Array.from(new Set(seatIds.map((s) => String(s).trim())));
  if (uniqueSeatIds.length !== seatIds.length) {
    const error = new Error("Duplicate seat selections are not allowed");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 3. Validate Show and inventory initialization
  await initializeShowSeatInventory(showId);
  const { show, layout, hasPublishedLayout } = await getShowSeatSelectionData(showId, userId);

  if (!hasPublishedLayout || !layout) {
    const error = new Error("No published seat layout available for this show");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 4. Verify every requested seat exists in the physical layout as type === "seat"
  const seatLookup = new Map();
  layout.rows.forEach((row) => {
    (row.seats || []).forEach((seat) => {
      if (seat.seatId) {
        seatLookup.set(seat.seatId, seat);
      }
    });
  });

  const verifiedSeats = [];
  let subtotal = 0;

  for (const sId of uniqueSeatIds) {
    const s = seatLookup.get(sId);
    if (!s || s.type !== "seat") {
      const error = new Error(`Seat "${sId}" is not a valid sellable seat in this auditorium.`);
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      throw error;
    }
    verifiedSeats.push({
      seatId: s.seatId,
      seatNumber: s.seatNumber,
      rowLabel: s.rowLabel,
      category: s.category,
      categoryName: s.categoryName,
      price: s.price,
    });
    subtotal += s.price;
  }

  // 5. Generate secure, unpredictable hold token & expiration timestamp
  const holdToken = crypto.randomBytes(32).toString("hex");
  const holdExpiresAt = new Date(Date.now() + HOLD_DURATION_MINUTES * 60 * 1000);
  const now = new Date();

  // 6. Release any previous active hold this customer has on seats NOT in the current selection
  await ShowSeat.updateMany(
    {
      show: show._id,
      customer: userId,
      status: "held",
      seatId: { $nin: uniqueSeatIds },
    },
    {
      $set: {
        status: "available",
        holdToken: null,
        holdExpiresAt: null,
        customer: null,
      },
    }
  );

  // 7. Atomic reservation condition
  // A seat can be claimed IF:
  // - status === "available"
  // - status === "held" AND holdExpiresAt <= now (expired hold reclaimed)
  // - status === "held" AND customer === userId (customer renewing/extending their own hold)
  const reservationFilter = {
    show: show._id,
    seatId: { $in: uniqueSeatIds },
    $or: [
      { status: "available" },
      { status: "held", holdExpiresAt: { $lte: now } },
      { status: "held", customer: userId },
    ],
  };

  const updatePayload = {
    $set: {
      status: "held",
      holdToken: holdToken,
      holdExpiresAt: holdExpiresAt,
      customer: userId,
    },
  };

  const updateResult = await ShowSeat.updateMany(reservationFilter, updatePayload);

  // 8. Verify all requested seats were successfully acquired
  if (updateResult.matchedCount !== uniqueSeatIds.length) {
    // Partial acquisition detected — roll back any seats tagged with our unique holdToken immediately
    await ShowSeat.updateMany(
      {
        show: show._id,
        holdToken: holdToken,
      },
      {
        $set: {
          status: "available",
          holdToken: null,
          holdExpiresAt: null,
          customer: null,
        },
      }
    );

    const conflictError = new Error(
      MESSAGES.BOOKING.SEATS_UNAVAILABLE || "One or more selected seats were just taken. Please pick other seats."
    );
    conflictError.statusCode = HTTP_STATUS.CONFLICT;
    throw conflictError;
  }

  return {
    success: true,
    message: "Seats held successfully",
    showId: show._id,
    holdToken: holdToken,
    holdExpiresAt: holdExpiresAt,
    expiresInSeconds: HOLD_DURATION_MINUTES * 60,
    seatCount: verifiedSeats.length,
    seats: verifiedSeats,
    subtotal: subtotal,
    currency: "INR",
  };
}

/**
 * Release an active hold held by a customer.
 */
async function releaseSeatHold(showId, holdToken, userId) {
  if (!showId || !holdToken || !userId) {
    const error = new Error("Invalid parameters provided for releasing hold");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const result = await ShowSeat.updateMany(
    {
      show: showId,
      holdToken: holdToken,
      customer: userId,
      status: "held",
    },
    {
      $set: {
        status: "available",
        holdToken: null,
        holdExpiresAt: null,
        customer: null,
      },
    }
  );

  // Cancel any pending booking tied to this hold
  await Booking.updateMany(
    {
      show: showId,
      holdToken: holdToken,
      user: userId,
      bookingStatus: "pending",
    },
    {
      $set: {
        bookingStatus: "cancelled",
        cancellationReason: "User released hold",
        cancelledAt: new Date(),
      },
    }
  );

  return {
    success: true,
    releasedSeatsCount: result.modifiedCount,
  };
}

module.exports = {
  initializeShowSeatInventory,
  getShowSeatSelectionData,
  validateSelectedSeats,
  holdSelectedSeats,
  releaseSeatHold,
  formatTime12h,
  formatShowDate,
  isShowExpired,
  HOLD_DURATION_MINUTES,
};
