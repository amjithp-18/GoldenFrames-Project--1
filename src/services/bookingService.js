const crypto = require("crypto");
const mongoose = require("mongoose");
const Booking = require("../models/booking");
const Show = require("../models/show");
const ShowSeat = require("../models/showSeat");
const SeatLayout = require("../models/seatLayout");
const Wallet = require("../models/wallet");
const WalletTransaction = require("../models/walletTransaction");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");
const Offer = require("../models/offer");
const offerService = require("./offerService");
const couponService = require("./couponService");
const walletService = require("./walletService");
const seatSelectionService = require("./seatSelectionService");
const ticketService = require("./ticketService");
const financeService = require("./financeService");
const adminRefundService = require("./adminRefundService");

//  * Generate a clean, unique booking reference code.

function generateBookingReference() {
  const timestamp = Date.now().toString(36).toUpperCase().slice(-5);
  const randomHex = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `GF-${timestamp}-${randomHex}`;
}

/**
 * Parse time string (e.g., "14:30" or "02:30 PM") into minutes from midnight.
 */
function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return null;
  const str = timeStr.trim();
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
 * Calculate UTC Date object for show date and wall-clock time string.
 * Show date is stored as UTC midnight; time is in IST (UTC+5:30).
 */
function getShowDateTime(showDate, timeStr) {
  if (!showDate) return null;
  const d = new Date(showDate);
  if (isNaN(d.getTime())) return null;
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return d;

  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  // UTC time = UTC midnight + (mins - 330) minutes
  return new Date(Date.UTC(year, month, day, 0, mins - 330, 0));
}

/**
 * Classify a booking into one of: upcoming, completed, cancelled, failed, pending.
 */
function classifyBooking(booking, now = new Date()) {
  const show = booking.show || {};
  const showStart = getShowDateTime(show.showDate, show.startTime);
  const runtimeMins = (show.movie && show.movie.runtime) || 120;
  const showEnd =
    getShowDateTime(show.showDate, show.endTime) ||
    (showStart ? new Date(showStart.getTime() + runtimeMins * 60000) : null);

  const isHoldExpired =
    booking.bookingStatus === "expired" ||
    (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now);

  if (booking.bookingStatus === "cancelled") {
    return {
      category: "cancelled",
      badgeText: "Cancelled",
      badgeClass: "badge-status-cancelled",
      canCancel: false,
      canDownload: false,
      showStart,
      showEnd,
    };
  }

  if (
    booking.bookingStatus === "expired" ||
    booking.paymentStatus === "failed" ||
    (booking.bookingStatus === "pending" && isHoldExpired)
  ) {
    return {
      category: "failed",
      badgeText:
        booking.bookingStatus === "expired" || isHoldExpired ? "Expired" : "Failed",
      badgeClass: "badge-status-failed",
      canCancel: false,
      canDownload: false,
      showStart,
      showEnd,
    };
  }

  if (booking.bookingStatus === "confirmed") {
    const isPast = showEnd
      ? now >= showEnd
      : showStart
      ? now >= showStart
      : false;
    if (isPast || show.status === "completed") {
      return {
        category: "completed",
        badgeText: "Completed",
        badgeClass: "badge-status-completed",
        canCancel: false,
        canDownload: true,
        showStart,
        showEnd,
      };
    } else {
      const canCancel = showStart ? now < showStart : false;
      return {
        category: "upcoming",
        badgeText: "Upcoming",
        badgeClass: "badge-status-upcoming",
        canCancel,
        canDownload: true,
        showStart,
        showEnd,
      };
    }
  }

  return {
    category: "pending",
    badgeText: "Pending",
    badgeClass: "badge-status-pending",
    canCancel: false,
    canDownload: false,
    showStart,
    showEnd,
  };
}

async function createBooking(data, userId) {
  const { showId, holdToken, paymentMethod = null } = data;

  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const error = new Error(MESSAGES.COMMON.UNAUTHORIZED || "Please log in to proceed");
    error.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw error;
  }

  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const error = new Error("Invalid show identifier");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  if (!holdToken || typeof holdToken !== "string" || holdToken.trim().length === 0) {
    const error = new Error("Valid seat reservation token is required to create a booking");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }


  


  const existingBooking = await Booking.findOne({ holdToken })
    .populate("show", "movie theater screen showDate startTime endTime ticketPrice")
    .populate("theater", "name city address")
    .populate("screen", "name screenType");

  if (existingBooking) {
  
    if (existingBooking.user.toString() === userId.toString()) {
      return {
        success: true,
        isExisting: true,
        booking: existingBooking,
      };
    } else {
      const error = new Error("This seat hold does not belong to your account.");
      error.statusCode = HTTP_STATUS.FORBIDDEN;
      throw error;
    }
  }


  const show = await Show.findOne({
    _id: showId,
    isDeleted: { $ne: true },
  })
    .populate("movie")
    .populate("theater")
    .populate("screen")
    .populate("seatLayout");

  if (!show) {
    const error = new Error(MESSAGES.SHOW.NOT_FOUND || "Show not found");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  if (show.status !== "scheduled") {
    const error = new Error(`Cannot book tickets for a ${show.status} show.`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  if (!show.theater || show.theater.isDeleted || show.theater.status !== "approved" || show.theater.isActive === false) {
    const error = new Error("The cinema theater for this show is currently unavailable or blocked.");
    error.statusCode = HTTP_STATUS.FORBIDDEN;
    throw error;
  }


  const now = new Date();
  const heldSeats = await ShowSeat.find({
    show: show._id,
    holdToken: holdToken,
    customer: userId,
    status: "held",
  });

  if (!heldSeats || heldSeats.length === 0) {
    const error = new Error("No active seat hold found. Your reservation may have expired or been released.");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const earliestExpiry = heldSeats.reduce(
    (min, s) => (!min || (s.holdExpiresAt && s.holdExpiresAt < min) ? s.holdExpiresAt : min),
    null
  );

  if (earliestExpiry && new Date(earliestExpiry) <= now) {

    await ShowSeat.updateMany(
      { show: show._id, holdToken: holdToken },
      { $set: { status: "available", holdToken: null, holdExpiresAt: null, customer: null } }
    );

    const error = new Error("Your seat reservation has expired. Please select your seats again.");
    error.statusCode = HTTP_STATUS.CONFLICT;
    throw error;
  }


  let targetLayout = show.seatLayout;
  if (!targetLayout || !Array.isArray(targetLayout.rows)) {
    targetLayout = await SeatLayout.findOne({
      screen: show.screen._id,
      theater: show.theater._id,
      status: "published",
      isDeleted: { $ne: true },
    });
  }

  const categoryMap = new Map();
  (targetLayout?.categories || []).forEach((c) => {
    categoryMap.set(c.categoryId, c);
  });

  const seatLookup = new Map();
  (targetLayout?.rows || []).forEach((row) => {
    (row.seats || []).forEach((seat) => {
      if (seat.seatId) {
        seatLookup.set(seat.seatId, { ...seat.toObject(), rowLabel: row.rowLabel });
      }
    });
  });

  const seatSnapshots = [];
  let subtotal = 0;

  for (const hs of heldSeats) {
    const layoutSeat = seatLookup.get(hs.seatId);
    let price = Number(show.ticketPrice) || 150;

    if (layoutSeat) {
      const cat = categoryMap.get(layoutSeat.category);
      if (layoutSeat.price != null && !isNaN(Number(layoutSeat.price)) && Number(layoutSeat.price) > 0) {
        price = Number(layoutSeat.price);
      } else if (cat && cat.price != null && !isNaN(Number(cat.price))) {
        price = Number(cat.price);
      }
    }

    seatSnapshots.push({
      seatId: hs.seatId,
      seatNumber: layoutSeat?.seatNumber || null,
      rowLabel: layoutSeat?.rowLabel || hs.seatId.split("-")[0] || "",
      category: layoutSeat?.category || "standard",
      price: price,
    });

    subtotal += price;
  }

  // 6. Automatic Best-Offer Calculation
  const { offer: bestOffer, discount = 0 } = await offerService.getBestEligibleOffer({
    show,
    theaterId: show.theater._id,
    movieId: show.movie?._id || show.movie,
    subtotal,
  });

  const appliedDiscount = Math.max(0, Math.min(Number(discount) || 0, subtotal));
  const convenienceFee = 0;
  const totalAmount = Math.max(0, subtotal - appliedDiscount + convenienceFee);

  // 7. Create Booking Document in pending state
  const bookingReference = generateBookingReference();

  const booking = await Booking.create({
    bookingReference,
    user: userId,
    show: show._id,
    theater: show.theater._id,
    screen: show.screen._id,
    seats: seatSnapshots,
    seatCount: seatSnapshots.length,
    subtotal: subtotal,
    discount: appliedDiscount,
    offer: bestOffer,
    convenienceFee: convenienceFee,
    totalAmount: totalAmount,
    bookingStatus: "pending",
    paymentStatus: "pending",
    holdToken: holdToken,
    holdExpiresAt: earliestExpiry,
    paymentDetails: {
      paymentMethod: paymentMethod,
      transactionId: null,
      paidAt: null,
    },
  });

  // 7. Associate ShowSeat documents with this booking
  await ShowSeat.updateMany(
    { show: show._id, holdToken: holdToken },
    { $set: { booking: booking._id } }
  );
 
  return {
    success: true,
    isExisting: false,
    message: MESSAGES.BOOKING.CREATED || "Booking initialized successfully",
    booking: booking,
  };
}



/**
 * Retrieve booking by ID with ownership verification.
 */
async function getBookingById(bookingId, userId) {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const error = new Error("Invalid booking ID");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user: userId,
  })
    .populate({
      path: "show",
      populate: [
        { path: "movie", select: "title poster rating runtime genres language certification format overview backdrop" },
        { path: "theater", select: "name city address" },
        { path: "screen", select: "name screenType" },
      ],
    })
    .populate("theater", "name city address facilities")
    .populate("screen", "name screenType");

  if (!booking) {
    const error = new Error(MESSAGES.BOOKING.NOT_FOUND || "Booking not found or unauthorized");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  return booking;
}


//  * Server-side payment confirmation boundary.


async function confirmBookingPayment(bookingId, paymentData = {}, userId) {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const error = new Error("Invalid booking ID");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user: userId,
  });

  if (!booking) {
    const error = new Error(MESSAGES.BOOKING.NOT_FOUND || "Booking not found");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  if (booking.bookingStatus === "confirmed" && booking.paymentStatus === "completed") {
    const tickets = await ticketService.generateTicketsForBooking(booking);
    await financeService.recordBookingFinancials(booking, { actorType: "user", actorId: userId });
    return {
      success: true,
      alreadyConfirmed: true,
      message: "Booking is already confirmed",
      booking: booking,
      tickets,
    };
  }

  if (booking.bookingStatus !== "pending") {
    const error = new Error(`Cannot confirm payment for a booking with status '${booking.bookingStatus}'`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 1. Check hold validity
  const now = new Date();
  if (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now) {
    booking.bookingStatus = "expired";
    booking.paymentStatus = "failed";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "expired");

    const error = new Error("Reservation hold expired before payment was completed. Seats have been released.");
    error.statusCode = HTTP_STATUS.CONFLICT;
    throw error;
  }


  if (booking.offer && booking.offer.offerId) {
    const appliedOffer = await Offer.findById(booking.offer.offerId);
    if (
      !appliedOffer ||
      appliedOffer.status !== "active" ||
      (appliedOffer.expiryDate && new Date(appliedOffer.expiryDate) < now)
    ) {
      const error = new Error("The promotional offer applied to this reservation has expired or is no longer active.");
      error.statusCode = HTTP_STATUS.CONFLICT;
      throw error;
    }
  }

  const seatIds = booking.seats.map((s) => s.seatId);
  const seatUpdateResult = await ShowSeat.updateMany(
    {
      show: booking.show,
      seatId: { $in: seatIds },
      holdToken: booking.holdToken,
      status: "held",
    },
    {
      $set: {
        status: "booked",
        holdToken: null,
        holdExpiresAt: null,
        booking: booking._id,
      },
    }
  );

  if (seatUpdateResult.matchedCount !== booking.seatCount) {
    // If not all seats matched the active hold, fail cleanly
    booking.paymentStatus = "failed";
    booking.bookingStatus = "cancelled";
    booking.cancellationReason = "Seat hold was partially or fully lost during payment";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "failed");

    const error = new Error("Seat hold could not be finalized. Please restart seat selection.");
    error.statusCode = HTTP_STATUS.CONFLICT;
    throw error;
  }

  // 3. Mark booking as confirmed
  booking.bookingStatus = "confirmed";
  booking.paymentStatus = "completed";
  booking.paymentDetails = {
    paymentMethod: paymentData.paymentMethod || "wallet",
    transactionId: paymentData.transactionId || `TXN-${Date.now().toString(36).toUpperCase()}`,
    paidAt: new Date(),
  };

  await booking.save();

  const tickets = await ticketService.generateTicketsForBooking(booking);
  await couponService.consumeCouponRedemptionForBooking(booking);
  await financeService.recordBookingFinancials(booking, { actorType: "user", actorId: userId });

  return {
    success: true,
    alreadyConfirmed: false,
    message: MESSAGES.PAYMENT.SUCCESS || "Payment completed and booking confirmed",
    booking: booking,
    tickets,
  };
}

/**
 * Retrieve booking overview statistics for user header cards.
 */
async function getBookingStatistics(userId) {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return {
      totalCount: 0,
      upcomingCount: 0,
      completedCount: 0,
      cancelledCount: 0,
      failedCount: 0,
    };
  }

  const allBookings = await Booking.find({ user: userId })
    .populate({
      path: "show",
      select: "showDate startTime endTime status movie",
      populate: { path: "movie", select: "runtime" },
    })
    .lean();

  const now = new Date();
  let totalCount = allBookings.length;
  let upcomingCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let failedCount = 0;

  for (const b of allBookings) {
    const cl = classifyBooking(b, now);
    if (cl.category === "upcoming") upcomingCount++;
    else if (cl.category === "completed") completedCount++;
    else if (cl.category === "cancelled") cancelledCount++;
    else if (cl.category === "failed") failedCount++;
  }

  return {
    totalCount,
    upcomingCount,
    completedCount,
    cancelledCount,
    failedCount,
  };
}

/**
 * Retrieve user's bookings with search, tab categorization, filters, sorting, and pagination.
 */
async function getUserBookings(userId, options = {}) {
  const {
    tab = "all",
    search = "",
    status = "",
    paymentStatus = "",
    dateFrom = null,
    dateTo = null,
    sort = "newest",
    page = 1,
    limit = 10,
  } = options;

  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const error = new Error("Invalid or missing user ID");
    error.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw error;
  }

  const query = { user: userId };

  if (status) {
    query.bookingStatus = status;
  }
  if (paymentStatus) {
    query.paymentStatus = paymentStatus;
  }
  if (dateFrom || dateTo) {
    query.createdAt = {};
    if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const toDate = new Date(dateTo);
      toDate.setHours(23, 59, 59, 999);
      query.createdAt.$lte = toDate;
    }
  }

  // Pre-filter with Mongo where possible based on tab
  if (tab === "cancelled") {
    query.bookingStatus = "cancelled";
  } else if (tab === "failed") {
    query.$or = [{ bookingStatus: "expired" }, { paymentStatus: "failed" }];
  } else if (tab === "upcoming" || tab === "completed") {
    query.bookingStatus = "confirmed";
  }

  const allCandidates = await Booking.find(query)
    .populate({
      path: "show",
      populate: [
        {
          path: "movie",
          select:
            "title poster rating runtime genres language certification format overview backdrop",
        },
        { path: "theater", select: "name city address" },
        { path: "screen", select: "name screenType" },
      ],
    })
    .populate("theater", "name city address facilities")
    .populate("screen", "name screenType")
    .sort({ createdAt: -1 })
    .lean();

  const now = new Date();
  const processedBookings = [];
  const searchLower = (search || "").trim().toLowerCase();

  for (const b of allCandidates) {
    const classification = classifyBooking(b, now);
    b.classification = classification;

    // Filter by tab
    if (tab === "upcoming" && classification.category !== "upcoming") continue;
    if (tab === "completed" && classification.category !== "completed") continue;
    if (tab === "cancelled" && classification.category !== "cancelled") continue;
    if (tab === "failed" && classification.category !== "failed") continue;

    // Filter by search (movie title, booking reference, theater name)
    if (searchLower) {
      const movieTitle = (b.show?.movie?.title || "").toLowerCase();
      const ref = (b.bookingReference || "").toLowerCase();
      const theaterName = (
        b.theater?.name ||
        b.show?.theater?.name ||
        ""
      ).toLowerCase();
      const matches =
        movieTitle.includes(searchLower) ||
        ref.includes(searchLower) ||
        theaterName.includes(searchLower);
      if (!matches) continue;
    }

    processedBookings.push(b);
  }

  // Sorting
  if (sort === "oldest") {
    processedBookings.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  } else if (sort === "show_asc") {
    processedBookings.sort((a, b) => {
      const aStart = a.classification?.showStart || new Date(0);
      const bStart = b.classification?.showStart || new Date(0);
      return aStart - bStart;
    });
  } else if (sort === "show_desc") {
    processedBookings.sort((a, b) => {
      const aStart = a.classification?.showStart || new Date(0);
      const bStart = b.classification?.showStart || new Date(0);
      return bStart - aStart;
    });
  } else {
    // Default: newest first
    processedBookings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  const totalBookings = processedBookings.length;
  const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
  const totalPages = Math.ceil(totalBookings / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const skip = (parsedPage - 1) * parsedLimit;
  const paginatedBookings = processedBookings.slice(skip, skip + parsedLimit);

  // Format dates and times for presentation
  const formattedBookings = paginatedBookings.map((b) => {
    const show = b.show || {};
    return {
      ...b,
      formattedBookingDate: b.createdAt
        ? new Date(b.createdAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "",
      formattedShowDate: show.showDate
        ? seatSelectionService.formatShowDate(show.showDate)
        : "",
      formattedStartTime: show.startTime
        ? seatSelectionService.formatTime12h(show.startTime)
        : "",
      formattedEndTime: show.endTime
        ? seatSelectionService.formatTime12h(show.endTime)
        : "",
    };
  });

  return {
    bookings: formattedBookings,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      totalBookings,
      limit: parsedLimit,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Retrieve comprehensive details for a single booking with security and formatted view data.
 */
async function getBookingDetails(bookingId, userId) {
  const booking = await getBookingById(bookingId, userId);
  const now = new Date();
  const classification = classifyBooking(booking, now);

  const show = booking.show || {};
  const movie = show.movie || {};
  const theater = booking.theater || show.theater || {};
  const screen = booking.screen || show.screen || {};

  const tickets =
    booking.bookingStatus === "confirmed" && booking.paymentStatus === "completed"
      ? await ticketService.getTicketsForBooking(booking._id, userId)
      : [];

  const cancellationPolicy = {
    isEligible: classification.canCancel,
    refundableAmount: Math.max(
      0,
      Number(booking.totalAmount) - Number(booking.convenienceFee || 0)
    ),
    convenienceFeeDeducted: Number(booking.convenienceFee || 0),
    cutoffTime: classification.cancellationCutoff,
    terms:
      "Cancellations are permitted up to show start time. Ticket cost is refunded immediately to your GoldenFrames Wallet. Convenience fees are non-refundable.",
  };

  return {
    booking,
    classification,
    show,
    movie,
    theater,
    screen,
    tickets,
    cancellationPolicy,
    formattedBookingDate: booking.createdAt
      ? new Date(booking.createdAt).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      : "",
    formattedShowDate: show.showDate
      ? seatSelectionService.formatShowDate(show.showDate)
      : "",
    formattedStartTime: show.startTime
      ? seatSelectionService.formatTime12h(show.startTime)
      : "",
    formattedEndTime: show.endTime
      ? seatSelectionService.formatTime12h(show.endTime)
      : "",
  };
}

/**
 * Cancel a confirmed booking: release seats safely, credit refund to wallet, record transaction.
 */
async function cancelBooking(bookingId, userId, reason = "") {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const error = new Error("Invalid booking identifier");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user: userId,
  }).populate("show");

  if (!booking) {
    const error = new Error("Booking not found or access denied");
    error.statusCode = HTTP_STATUS.NOT_FOUND;
    throw error;
  }

  if (booking.bookingStatus === "cancelled") {
    const error = new Error("This booking has already been cancelled.");
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  if (booking.bookingStatus !== "confirmed") {
    const error = new Error(
      `Cannot cancel a booking with status '${booking.bookingStatus}'`
    );
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  const now = new Date();
  const show = booking.show || {};
  const showStart = getShowDateTime(show.showDate, show.startTime);

  if (showStart && now >= showStart) {
    const error = new Error(
      "Bookings cannot be cancelled once the show has started or completed."
    );
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw error;
  }

  // 1. Calculate refund amount (Ticket cost refunded to wallet; convenience fee retained)
  const refundAmountRupees = Math.max(
    0,
    Number(booking.totalAmount) - Number(booking.convenienceFee || 0)
  );
  const refundAmountPaise = Math.round(refundAmountRupees * 100);

  // 2. Atomic update to mark booking as cancelled
  const updatedBooking = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      user: userId,
      bookingStatus: "confirmed",
    },
    {
      $set: {
        bookingStatus: "cancelled",
        paymentStatus: "refunded",
        cancellationReason:
          reason && reason.trim().length > 0
            ? reason.trim()
            : "User requested cancellation",
        cancelledAt: new Date(),
      },
    },
    { new: true }
  );

  if (!updatedBooking) {
    const error = new Error(
      "Booking could not be cancelled. It may have been updated concurrently."
    );
    error.statusCode = HTTP_STATUS.CONFLICT;
    throw error;
  }

  // 3. Release booked seats in ShowSeat back to available
  const seatIds = booking.seats.map((s) => s.seatId);
  await ShowSeat.updateMany(
    {
      show: booking.show?._id || booking.show,
      seatId: { $in: seatIds },
      booking: booking._id,
    },
    {
      $set: {
        status: "available",
        booking: null,
        customer: null,
        holdToken: null,
        holdExpiresAt: null,
      },
    }
  );

  // 3b. Invalidate all associated QR tickets so they cannot be scanned
  await ticketService.invalidateTicketsForBooking(booking._id, "cancelled");

  // 4. Credit refund to user's Wallet
  let creditedWallet = null;
  if (refundAmountPaise > 0) {
    const userWallet = await walletService.getOrCreateWallet(userId);
    const idempotencyKey = `REFUND-${booking._id.toString()}`;

    const existingTxn = await WalletTransaction.findOne({ idempotencyKey });
    if (!existingTxn) {
      creditedWallet = await Wallet.findOneAndUpdate(
        { _id: userWallet._id, isActive: true },
        { $inc: { balancePaise: refundAmountPaise } },
        { new: true }
      );

      await WalletTransaction.create({
        wallet: userWallet._id,
        user: userId,
        type: "credit",
        source: "refund",
        amountPaise: refundAmountPaise,
        balanceAfterPaise: creditedWallet.balancePaise,
        status: "completed",
        referenceId: booking._id,
        idempotencyKey: idempotencyKey,
        description: `Refund for cancelled booking ${booking.bookingReference}`,
      });
    }
  }

  // 5. Record auditable financial refund & commission/theater reversals
  await financeService.recordBookingRefundReversal({
    booking: updatedBooking,
    refundAmountRupees,
    actor: { actorType: "user", actorId: userId },
  });

  // 6. Ensure Refund Management record exists
  await adminRefundService.ensureRefundRecordForCancelledBooking(updatedBooking, {
    status: "completed",
    refundMethod: "wallet",
  });

  return {
    success: true,
    message: `Booking ${booking.bookingReference} cancelled successfully. ₹${refundAmountRupees} has been refunded to your wallet.`,
    booking: updatedBooking,
    refund: {
      refundAmountRupees,
      convenienceFeeDeducted: booking.convenienceFee || 0,
      newWalletBalanceRupees: creditedWallet
        ? creditedWallet.balancePaise / 100
        : null,
    },
  };
}

module.exports = {
  createBooking,
  getBookingById,
  confirmBookingPayment,
  generateBookingReference,
  getUserBookings,
  getBookingDetails,
  getBookingStatistics,
  cancelBooking,
  classifyBooking,
  getShowDateTime,
  parseTimeToMinutes,
};
