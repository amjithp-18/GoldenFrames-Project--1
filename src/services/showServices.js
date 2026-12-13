const mongoose = require("mongoose");
const Show = require("../models/show");
const Movie = require("../models/movies");
const Theater = require("../models/theater");
const Screen = require("../models/screen");
const SeatLayout = require("../models/seatLayout");
const Booking = require("../models/booking");
const ShowSeat = require("../models/showSeat");
const Refund = require("../models/refund");
const { initializeShowSeatInventory } = require("./seatSelectionService");
const ticketService = require("./ticketService");
const adminRefundService = require("./adminRefundService");
const couponService = require("./couponService");
const emailServices = require("./emailServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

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


function getDateBounds(dateInput) {
  let d;
  if (typeof dateInput === "string" && dateInput.includes("-")) {
    const parts = dateInput.split("T")[0].split("-").map(Number);
    d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  } else {
    d = new Date(dateInput);
  }

  const startOfDay = new Date(d);
  startOfDay.setUTCHours(0, 0, 0, 0);

  const endOfDay = new Date(d);
  endOfDay.setUTCHours(23, 59, 59, 999);

  return { startOfDay, endOfDay, normalizedDate: startOfDay };
}


async function checkScheduleConflict(screenId, showDate, startTime, endTime, excludeShowId = null) {
  const newStartMinutes = parseTimeToMinutes(startTime);
  const newEndMinutes = parseTimeToMinutes(endTime);

  if (newStartMinutes === null || newEndMinutes === null) {
    throw new Error("Invalid start or end time format");
  }

  if (newEndMinutes <= newStartMinutes) {
    throw new Error("End time must be later than start time");
  }

  const { startOfDay, endOfDay } = getDateBounds(showDate);

  const query = {
    screen: screenId,
    showDate: { $gte: startOfDay, $lte: endOfDay },
    status: "scheduled",
    isDeleted: { $ne: true },
  };

  if (excludeShowId) {
    query._id = { $ne: excludeShowId };
  }

  const existingShows = await Show.find(query)
    .populate("movie", "title")
    .populate("screen", "name")
    .lean();

  for (const existing of existingShows) {
    const exStart = parseTimeToMinutes(existing.startTime);
    const exEnd = parseTimeToMinutes(existing.endTime);

    if (exStart !== null && exEnd !== null) {
      // Conflict condition: newStart < existingEnd AND newEnd > existingStart
      if (newStartMinutes < exEnd && newEndMinutes > exStart) {
        const screenName = existing.screen?.name || "This screen";
        const movieTitle = existing.movie?.title ? ` (${existing.movie.title})` : "";
        const formattedStart = formatTime12h(existing.startTime);
        const formattedEnd = formatTime12h(existing.endTime);

        return {
          hasConflict: true,
          conflictingShow: existing,
          message: `${screenName} already has a show${movieTitle} scheduled from ${formattedStart} to ${formattedEnd}.`,
        };
      }
    }
  }

  return { hasConflict: false };
}

/**
 * Fetch approved theaters belonging to the logged-in manager
 */
async function getManagerTheaters(managerId) {
  if (!managerId) return [];
  return await Theater.find({
    managerId,
    isDeleted: { $ne: true },
    status: "approved",
  })
    .sort({ name: 1 })
    .lean();
}

/**
 * Fetch all screens belonging to a manager's theater (with ownership verification)
 */
async function getTheaterScreens(theaterId, managerId) {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    throw new Error("Invalid theater ID");
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    throw new Error("Theater not found or unauthorized");
  }

  return await Screen.find({
    theater: theater._id,
    isDeleted: { $ne: true },
  })
    .sort({ name: 1 })
    .lean();
}

/**
 * Fetch active movies available for shows
 */
async function getActiveMovies() {
  return await Movie.find({ isActive: true })
    .select("_id title poster rating genres runtime releaseDate")
    .sort({ title: 1 })
    .lean();
}

/**
 * Fetch manager shows with search & filters
 */
async function getManagerShows(managerId, filters = {}) {
  if (!managerId) return [];

  // 1. Get all theater IDs owned by this manager
  const managerTheaters = await Theater.find({
    managerId,
    isDeleted: { $ne: true },
  }).select("_id");

  const theaterIds = managerTheaters.map((t) => t._id);

  const query = {
    $or: [{ manager: managerId }, { theater: { $in: theaterIds } }],
    isDeleted: { $ne: true },
  };

  // Optional filters
  if (filters.theaterId && mongoose.Types.ObjectId.isValid(filters.theaterId)) {
    query.theater = filters.theaterId;
  }

  if (filters.movieId && mongoose.Types.ObjectId.isValid(filters.movieId)) {
    query.movie = filters.movieId;
  }

  if (
    filters.status &&
    ["scheduled", "cancellation_pending", "cancelled", "completed"].includes(filters.status)
  ) {
    query.status = filters.status;
  }

  if (filters.date) {
    const { startOfDay, endOfDay } = getDateBounds(filters.date);
    query.showDate = { $gte: startOfDay, $lte: endOfDay };
  }

  const shows = await Show.find(query)
    .populate("movie", "title poster rating genres runtime")
    .populate("theater", "name city address")
    .populate("screen", "name screenType totalSeats totalRows seatsPerRow")
    .sort({ showDate: -1, startTime: 1 })
    .lean();

  // If text search is provided, filter by movie title, theater name, or screen name
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    return shows.filter((s) => {
      const movieTitle = s.movie?.title?.toLowerCase() || "";
      const theaterName = s.theater?.name?.toLowerCase() || "";
      const screenName = s.screen?.name?.toLowerCase() || "";
      const city = s.theater?.city?.toLowerCase() || "";
      return movieTitle.includes(q) || theaterName.includes(q) || screenName.includes(q) || city.includes(q);
    });
  }

  return shows;
}

/**
 * Get show by ID with manager ownership check
 */
async function getShowById(showId, managerId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    throw new Error("Invalid show ID");
  }

  const show = await Show.findOne({
    _id: showId,
    isDeleted: { $ne: true },
  })
    .populate("movie", "title poster rating genres runtime")
    .populate("theater", "name city address managerId")
    .populate("screen", "name screenType totalSeats totalRows seatsPerRow")
    .lean();

  if (!show) {
    throw new Error("Show not found");
  }

  // Authorization check
  const showManagerId = show.manager?.toString();
  const theaterManagerId = show.theater?.managerId?.toString();
  const currentMgrStr = managerId.toString();

  if (showManagerId !== currentMgrStr && theaterManagerId !== currentMgrStr) {
    throw new Error("Unauthorized access to this show");
  }

  return show;
}

/**
 * Create a new movie show
 */
async function createShow(data, managerId) {
  const { movieId, theaterId, screenId, showDate, startTime, endTime, ticketPrice = 150 } = data;

  // 1. Basic field presence
  if (!movieId || !theaterId || !screenId || !showDate || !startTime || !endTime) {
    throw new Error("Please provide all required fields (Movie, Theater, Screen, Date, Start Time, End Time)");
  }

  // 2. Validate IDs
  if (!mongoose.Types.ObjectId.isValid(movieId)) throw new Error("Invalid movie ID");
  if (!mongoose.Types.ObjectId.isValid(theaterId)) throw new Error("Invalid theater ID");
  if (!mongoose.Types.ObjectId.isValid(screenId)) throw new Error("Invalid screen ID");

  // 3. Validate Movie
  const movie = await Movie.findOne({ _id: movieId, isActive: true });
  if (!movie) {
    throw new Error("Selected movie is not active or available in the catalog");
  }

  // 4. Validate Theater & Manager Authorization
  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    throw new Error("Theater not found or does not belong to your manager account");
  }

  if (theater.status !== "approved") {
    throw new Error(`Cannot schedule shows for theater '${theater.name}' because it is ${theater.status}`);
  }
  if (theater.isActive === false) {
    throw new Error(`Cannot schedule shows for theater '${theater.name}' because it is blocked by an administrator`);
  }

  // 5. Validate Screen belongs to Theater
  const screen = await Screen.findOne({
    _id: screenId,
    theater: theater._id,
    isDeleted: { $ne: true },
  });

  if (!screen) {
    throw new Error("Selected screen does not belong to the selected theater");
  }

  // 6. Validate Date
  const parsedDate = new Date(showDate);
  if (isNaN(parsedDate.getTime())) {
    throw new Error("Invalid show date format");
  }

  const { normalizedDate, endOfDay } = getDateBounds(showDate);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  if (endOfDay < todayStart) {
    throw new Error("Show date cannot be in the past");
  }

  // 7. Validate Time & Conflicts
  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);

  if (startMins === null) throw new Error("Invalid start time format (use HH:mm or hh:mm AM/PM)");
  if (endMins === null) throw new Error("Invalid end time format (use HH:mm or hh:mm AM/PM)");

  if (endMins <= startMins) {
    throw new Error("End time must be later than start time");
  }

  const conflictCheck = await checkScheduleConflict(screen._id, normalizedDate, startTime, endTime);
  if (conflictCheck.hasConflict) {
    const conflictError = new Error(conflictCheck.message);
    conflictError.statusCode = HTTP_STATUS.CONFLICT;
    throw conflictError;
  }

  // 8. Validate Ticket Pricing
  const price = Number(ticketPrice);
  if (isNaN(price) || price < 0) {
    throw new Error("Ticket price must be a valid non-negative number");
  }

  // 9. Find published seat layout for this screen to pin layout version
  const publishedLayout = await SeatLayout.findOne({
    screen: screen._id,
    theater: theater._id,
    status: "published",
    isDeleted: { $ne: true },
  });

  // 10. Create Show
  const newShow = await Show.create({
    movie: movie._id,
    theater: theater._id,
    screen: screen._id,
    seatLayout: publishedLayout ? publishedLayout._id : null,
    manager: managerId,
    showDate: normalizedDate,
    startTime: formatTime12h(startTime),
    endTime: formatTime12h(endTime),
    ticketPrice: price,
    status: "scheduled",
  });

  // 11. Initialize ShowSeat inventory if layout was published
  if (publishedLayout) {
    try {
      await initializeShowSeatInventory(newShow._id);
    } catch (invErr) {
      console.warn(`[ShowService] Notice: ShowSeat inventory auto-initialization deferred for show ${newShow._id}:`, invErr.message);
    }
  }

  const populatedShow = await Show.findById(newShow._id)
    .populate("movie", "title poster rating genres runtime")
    .populate("theater", "name city address")
    .populate("screen", "name screenType totalSeats totalRows seatsPerRow")
    .populate("seatLayout");

  return populatedShow;
}

/**
 * Update an existing show
 */
async function updateShow(showId, data, managerId) {
  const show = await getShowById(showId, managerId);

  const { movieId, theaterId, screenId, showDate, startTime, endTime, ticketPrice, status } = data;

  const targetMovieId = movieId || show.movie?._id;
  const targetTheaterId = theaterId || show.theater?._id;
  const targetScreenId = screenId || show.screen?._id;
  const targetShowDate = showDate || show.showDate;
  const targetStartTime = startTime || show.startTime;
  const targetEndTime = endTime || show.endTime;
  const targetPrice = ticketPrice !== undefined ? Number(ticketPrice) : show.ticketPrice;

  // Validate Movie
  const movie = await Movie.findOne({ _id: targetMovieId, isActive: true });
  if (!movie) throw new Error("Selected movie is not active");

  // Validate Theater & Manager Authorization
  const theater = await Theater.findOne({
    _id: targetTheaterId,
    managerId,
    isDeleted: { $ne: true },
  });
  if (!theater) throw new Error("Theater not found or unauthorized");
  if (theater.status !== "approved") throw new Error("Theater is not approved");
  if (theater.isActive === false) throw new Error("Theater is blocked by an administrator");

  // Validate Screen
  const screen = await Screen.findOne({
    _id: targetScreenId,
    theater: theater._id,
    isDeleted: { $ne: true },
  });
  if (!screen) throw new Error("Selected screen does not belong to this theater");

  // Validate Date & Times
  const { normalizedDate } = getDateBounds(targetShowDate);
  const startMins = parseTimeToMinutes(targetStartTime);
  const endMins = parseTimeToMinutes(targetEndTime);

  if (startMins === null || endMins === null) throw new Error("Invalid time format");
  if (endMins <= startMins) throw new Error("End time must be later than start time");

  // Check schedule conflict excluding current show
  const conflictCheck = await checkScheduleConflict(
    screen._id,
    normalizedDate,
    targetStartTime,
    targetEndTime,
    show._id
  );

  if (conflictCheck.hasConflict) {
    const conflictError = new Error(conflictCheck.message);
    conflictError.statusCode = HTTP_STATUS.CONFLICT;
    throw conflictError;
  }

  if (isNaN(targetPrice) || targetPrice < 0) {
    throw new Error("Ticket price must be a valid non-negative number");
  }

  // Update show document
  const updated = await Show.findByIdAndUpdate(
    show._id,
    {
      $set: {
        movie: movie._id,
        theater: theater._id,
        screen: screen._id,
        showDate: normalizedDate,
        startTime: formatTime12h(targetStartTime),
        endTime: formatTime12h(targetEndTime),
        ticketPrice: targetPrice,
        ...(status && ["scheduled", "cancelled", "completed"].includes(status) ? { status } : {}),
      },
    },
    { new: true, runValidators: true }
  )
    .populate("movie", "title poster rating genres runtime")
    .populate("theater", "name city address")
    .populate("screen", "name screenType totalSeats totalRows seatsPerRow");

  return updated;
}

/**
 * Aggregated refund progress summary for a cancelled show (no PII/individual records).
 */
async function getAggregatedRefundSummaryForShow(showId) {
  const showObjectId = new mongoose.Types.ObjectId(showId);
  const [cancelledBookingsCount, statusGroups] = await Promise.all([
    Booking.countDocuments({ show: showObjectId, bookingStatus: "cancelled" }),
    Refund.aggregate([
      { $match: { show: showObjectId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = {
    pending: 0,
    approved: 0,
    processing: 0,
    completed: 0,
    rejected: 0,
    failed: 0,
  };
  let refundRequestsGenerated = 0;
  for (const g of statusGroups) {
    if (g._id && Object.prototype.hasOwnProperty.call(counts, g._id)) {
      counts[g._id] = g.count;
    }
    refundRequestsGenerated += g.count || 0;
  }

  return {
    totalAffectedBookings: cancelledBookingsCount,
    refundRequestsGenerated,
    pending: counts.pending,
    approved: counts.approved,
    processing: counts.processing,
    completed: counts.completed,
    rejected: counts.rejected,
    failed: counts.failed,
  };
}

/**
 * Preview affected bookings and show details before Manager cancels a show.
 */
async function getShowCancellationPreview(showId, managerId) {
  const show = await getShowById(showId, managerId);
  const [paidBookingsCount, unpaidBookingsCount, refundSummary] = await Promise.all([
    Booking.countDocuments({
      show: show._id,
      bookingStatus: "confirmed",
      paymentStatus: "completed",
    }),
    Booking.countDocuments({
      show: show._id,
      bookingStatus: "pending",
    }),
    getAggregatedRefundSummaryForShow(show._id),
  ]);

  return {
    show,
    paidBookingsCount,
    unpaidBookingsCount,
    affectedBookingsCount: paidBookingsCount + unpaidBookingsCount,
    refundSummary,
  };
}

/**
 * Manager: Submit a show cancellation request for Admin approval.
 * Sets show.status = "cancellation_pending" so new bookings & seat holds are blocked.
 */
async function requestShowCancellation(showId, managerId, cancellationReason = "") {
  const show = await getShowById(showId, managerId);
  if (show.theater?.isActive === false) {
    const err = new Error("This theater is blocked by an administrator.");
    err.statusCode = 403;
    throw err;
  }

  if (show.status === "completed") {
    const err = new Error("Completed shows cannot be cancelled.");
    err.statusCode = 400;
    throw err;
  }
  if (show.status === "cancelled") {
    const err = new Error("This show is already cancelled.");
    err.statusCode = 400;
    throw err;
  }

  if (show.status === "cancellation_pending") {
    const summary = await getAggregatedRefundSummaryForShow(show._id);
    return { show, alreadyPending: true, summary };
  }

  const reason = String(cancellationReason || "").trim().slice(0, 300);
  if (!reason || reason.length < 5) {
    const err = new Error("Cancellation reason is required (minimum 5 characters).");
    err.statusCode = 400;
    throw err;
  }

  const affectedBookingsCount = await Booking.countDocuments({
    show: show._id,
    bookingStatus: { $in: ["pending", "confirmed"] },
  });

  const now = new Date();
  const updatedShow = await Show.findOneAndUpdate(
    { _id: show._id, status: "scheduled" },
    {
      $set: {
        status: "cancellation_pending",
        cancellationReason: reason,
        "cancellationRequest.status": "pending",
        "cancellationRequest.reason": reason,
        "cancellationRequest.requestedBy": managerId,
        "cancellationRequest.requestedAt": now,
        "cancellationRequest.reviewedBy": null,
        "cancellationRequest.reviewedAt": null,
        "cancellationRequest.rejectionReason": "",
        "cancellationRequest.affectedBookingsCount": affectedBookingsCount,
        "cancellationRequest.batchStatus": "none",
      },
    },
    { returnDocument: "after" }
  )
    .populate("movie", "title")
    .populate("theater", "name")
    .populate("screen", "name");

  if (!updatedShow) {
    const err = new Error("Show could not be queued for cancellation.");
    err.statusCode = 409;
    throw err;
  }

  const summary = await getAggregatedRefundSummaryForShow(show._id);
  return {
    show: updatedShow,
    alreadyPending: false,
    summary,
  };
}

/**
 * Direct manager show cancellation is disabled — managers must submit a request for Admin approval.
 */
async function cancelShow(showId, managerId) {
  await getShowById(showId, managerId);
  const err = new Error(
    "Managers cannot directly cancel shows. Please submit a cancellation request for Admin approval."
  );
  err.statusCode = 403;
  throw err;
}

/**
 * Delete a show (soft-delete)
 */
async function deleteShow(showId, managerId) {
  const show = await getShowById(showId, managerId);

  await Show.findByIdAndUpdate(show._id, {
    $set: {
      isDeleted: true,
      deletedAt: new Date(),
      status: "cancelled",
    },
  });

  await ticketService.invalidateTicketsForShow(show._id, "cancelled");

  return { success: true, message: MESSAGES.SHOW.DELETED, showId: show._id };
}

module.exports = {
  parseTimeToMinutes,
  formatTime12h,
  getDateBounds,
  checkScheduleConflict,
  getManagerTheaters,
  getTheaterScreens,
  getActiveMovies,
  getManagerShows,
  getShowById,
  createShow,
  updateShow,
  requestShowCancellation,
  cancelShow,
  getShowCancellationPreview,
  getAggregatedRefundSummaryForShow,
  deleteShow,
};
