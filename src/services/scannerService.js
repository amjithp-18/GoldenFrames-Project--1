const crypto = require("crypto");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Ticket = require("../models/ticket");
const Theater = require("../models/theater");
const Show = require("../models/show");
const ScannerAuthorization = require("../models/scannerAuthorization");
const TheaterScannerSession = require("../models/theaterScannerSession");
const TicketVerificationLog = require("../models/ticketVerificationLog");
const ticketService = require("./ticketService");
const { formatTime12h, isShowExpired } = require("./seatSelectionService");
const HTTP_STATUS = require("../constants/statusCodes");

const AUTH_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function normalizeToken(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return trimmed.startsWith("GF1:") ? trimmed.slice(4).trim() : trimmed;
}

/**
 * Retrieve all approved, active theaters owned by a manager.
 */
async function getManagerTheaters(managerId) {
  return Theater.find({
    managerId,
    isDeleted: { $ne: true },
  })
    .select("name address city state status isActive")
    .sort({ createdAt: -1 })
    .lean();
}

/**
 * Verify manager owns theaterId and return theater document.
 */
async function verifyManagerTheater(theaterId, managerId) {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    const err = new Error("Invalid theater ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  }).lean();

  if (!theater) {
    const err = new Error("Theater not found or access denied");
    err.statusCode = HTTP_STATUS.FORBIDDEN;
    throw err;
  }

  return theater;
}

/**
 * Manager dashboard data for Scanner Access.
 */
async function getScannerAccessDashboard(managerId, theaterId = null) {
  const theaters = await getManagerTheaters(managerId);
  const theaterIds = theaters.map((t) => t._id);

  let selectedTheater = null;
  if (theaterId && mongoose.Types.ObjectId.isValid(theaterId)) {
    selectedTheater =
      theaters.find((t) => t._id.toString() === theaterId.toString()) || null;
  }
  if (!selectedTheater && theaters.length > 0) {
    selectedTheater =
      theaters.find((t) => t.status === "approved" && t.isActive) ||
      theaters[0];
  }

  const filterTheaterIds = selectedTheater
    ? [selectedTheater._id]
    : theaterIds;

  const sessions =
    filterTheaterIds.length > 0
      ? await TheaterScannerSession.find({
          theater: { $in: filterTheaterIds },
        })
          .populate("theater", "name city")
          .select("-sessionTokenHash")
          .sort({ authorizedAt: -1 })
          .lean()
      : [];

  const now = new Date();
  let activeCount = 0;
  let expiredCount = 0;
  let revokedCount = 0;

  const enrichedSessions = sessions.map((s) => {
    let status = "active";
    if (s.isRevoked) {
      status = "revoked";
      revokedCount++;
    } else if (new Date(s.expiresAt) <= now) {
      status = "expired";
      expiredCount++;
    } else {
      activeCount++;
    }
    return { ...s, status };
  });

  return {
    theaters,
    selectedTheater,
    stats: {
      total: sessions.length,
      active: activeCount,
      expired: expiredCount,
      revoked: revokedCount,
    },
    devices: enrichedSessions,
  };
}

/**
 * Generate a short-lived, single-use authorization token + QR code for a theater.
 */
async function createDeviceAuthorization(
  managerId,
  theaterId,
  deviceLabel = "",
  baseUrl = ""
) {
  const theater = await verifyManagerTheater(theaterId, managerId);

  if (theater.status !== "approved" || !theater.isActive) {
    const err = new Error(
      "Only approved and active theaters can authorize scanner devices"
    );
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = ticketService.hashToken(rawToken);
  const expiresAt = new Date(Date.now() + AUTH_CODE_TTL_MS);

  const authDoc = await ScannerAuthorization.create({
    theater: theater._id,
    createdByManager: managerId,
    tokenHash,
    deviceLabel: String(deviceLabel || "").trim().slice(0, 80),
    expiresAt,
  });

  const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
  const authorizationUrl = `${cleanBase}/scanner/authorize?token=${rawToken}`;
  const qrDataUrl = await QRCode.toDataURL(authorizationUrl, {
    width: 260,
    margin: 2,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return {
    authorizationId: authDoc._id,
    theaterName: theater.name,
    deviceLabel: authDoc.deviceLabel,
    authorizationUrl,
    qrDataUrl,
    expiresAt,
  };
}

/**
 * Revoke an authorized scanner device immediately.
 */
async function revokeScannerDevice(sessionId, managerId) {
  if (!sessionId || !mongoose.Types.ObjectId.isValid(sessionId)) {
    const err = new Error("Invalid device session ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const session = await TheaterScannerSession.findById(sessionId);
  if (!session) {
    const err = new Error("Scanner device session not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  await verifyManagerTheater(session.theater, managerId);

  if (session.isRevoked) {
    return {
      success: true,
      alreadyRevoked: true,
      message: "Device session is already revoked",
      device: session,
    };
  }

  session.isRevoked = true;
  session.revokedAt = new Date();
  await session.save();

  return {
    success: true,
    alreadyRevoked: false,
    message: `Device "${session.deviceName}" has been revoked immediately`,
    device: session,
  };
}

/**
 * Permanently delete a scanner device session and its authorization record,
 * immediately invalidating any active scanner session token without touching
 * historical tickets or verification logs.
 */
async function deleteScannerDevice(deviceId, managerId) {
  if (!deviceId || !mongoose.Types.ObjectId.isValid(deviceId)) {
    const err = new Error("Invalid device ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const session = await TheaterScannerSession.findById(deviceId);
  if (!session) {
    const err = new Error("Scanner device record not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  await verifyManagerTheater(session.theater, managerId);

  const theaterId = session.theater;
  const authId = session.authorization;
  const deviceName = session.deviceName;

  await TheaterScannerSession.deleteOne({ _id: session._id });

  if (authId) {
    await ScannerAuthorization.deleteOne({ _id: authId });
  }

  const dashboard = await getScannerAccessDashboard(managerId, theaterId);

  return {
    success: true,
    message: `Device "${deviceName}" has been permanently deleted`,
    deletedDeviceId: session._id,
    stats: dashboard.stats,
  };
}

/**
 * Staff device authorization: atomically consume single-use auth token and issue session cookie token.
 */
async function authorizeScannerDevice(
  rawAuthToken,
  deviceName = "Staff Scanner",
  userAgent = ""
) {
  const cleanToken = normalizeToken(rawAuthToken);
  if (!cleanToken) {
    const err = new Error("Authorization token is required");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const tokenHash = ticketService.hashToken(cleanToken);
  const now = new Date();

  // Atomic single-use claim prevents token reuse and concurrent races
  const authDoc = await ScannerAuthorization.findOneAndUpdate(
    {
      tokenHash,
      isUsed: false,
      isRevoked: false,
      expiresAt: { $gt: now },
    },
    {
      $set: {
        isUsed: true,
        usedAt: now,
      },
    },
    { new: true }
  );

  if (!authDoc) {
    const existing = await ScannerAuthorization.findOne({ tokenHash }).lean();
    if (!existing) {
      const err = new Error("Invalid authorization QR code");
      err.statusCode = HTTP_STATUS.UNAUTHORIZED;
      throw err;
    }
    if (existing.isUsed) {
      const err = new Error(
        "This authorization QR code has already been used. Please request a new one from your manager."
      );
      err.statusCode = HTTP_STATUS.CONFLICT;
      throw err;
    }
    if (existing.isRevoked) {
      const err = new Error("This authorization request has been revoked");
      err.statusCode = HTTP_STATUS.FORBIDDEN;
      throw err;
    }
    const err = new Error(
      "This authorization QR code has expired. Please request a new one from your manager."
    );
    err.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw err;
  }

  const theater = await Theater.findOne({
    _id: authDoc.theater,
    status: "approved",
    isActive: true,
    isDeleted: { $ne: true },
  }).lean();

  if (!theater) {
    const err = new Error("Theater is not active or approved for scanning");
    err.statusCode = HTTP_STATUS.FORBIDDEN;
    throw err;
  }

  const rawSessionToken = crypto.randomBytes(32).toString("hex");
  const sessionTokenHash = ticketService.hashToken(rawSessionToken);
  const finalDeviceName =
    String(deviceName || "").trim() ||
    authDoc.deviceLabel ||
    "Gate Scanner Device";

  const session = await TheaterScannerSession.create({
    theater: theater._id,
    authorizedByManager: authDoc.createdByManager,
    authorization: authDoc._id,
    sessionTokenHash,
    deviceName: finalDeviceName.slice(0, 80),
    userAgent: String(userAgent || "").slice(0, 250),
    authorizedAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    lastActivityAt: now,
  });

  return {
    rawSessionToken,
    session,
    theater,
  };
}

/**
 * Validate a scanner session cookie token on every protected request.
 */
async function validateScannerSession(rawSessionToken) {
  if (!rawSessionToken || typeof rawSessionToken !== "string") {
    return null;
  }

  const sessionTokenHash = ticketService.hashToken(rawSessionToken.trim());
  const session = await TheaterScannerSession.findOne({ sessionTokenHash });

  if (!session) return null;
  if (session.isRevoked) return null;
  if (new Date(session.expiresAt) <= new Date()) return null;

  const theater = await Theater.findOne({
    _id: session.theater,
    status: "approved",
    isActive: true,
    isDeleted: { $ne: true },
  }).lean();

  if (!theater) return null;

  session.lastActivityAt = new Date();
  await session.save();

  return {
    session: session.toObject(),
    theater,
  };
}

/**
 * Revoke current scanner session (logout).
 */
async function logoutScannerSession(rawSessionToken) {
  if (!rawSessionToken || typeof rawSessionToken !== "string") return;
  const sessionTokenHash = ticketService.hashToken(rawSessionToken.trim());
  await TheaterScannerSession.updateOne(
    { sessionTokenHash },
    { $set: { isRevoked: true, revokedAt: new Date() } }
  );
}

/**
 * Get today's & upcoming eligible shows for the authenticated scanner theater.
 */
async function getTheaterShowsForScanner(theaterId) {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  const shows = await Show.find({
    theater: theaterId,
    status: "scheduled",
    isDeleted: { $ne: true },
    showDate: { $gte: startOfToday },
  })
    .populate("movie", "title poster runtime language certification")
    .populate("screen", "name screenType")
    .sort({ showDate: 1, startTime: 1 })
    .lean();

  return shows
    .filter((s) => !isShowExpired(s, now))
    .map((s) => ({
      _id: s._id,
      showDate: s.showDate,
      startTime: formatTime12h(s.startTime),
      endTime: formatTime12h(s.endTime),
      movie: s.movie || { title: "Movie" },
      screen: s.screen || { name: "Screen" },
    }));
}

/**
 * Record a verification attempt in TicketVerificationLog (never stores raw QR token).
 */
async function recordVerificationLog({
  ticket = null,
  theaterId,
  sessionId,
  result,
  statusCode,
  rejectionReason = null,
}) {
  return TicketVerificationLog.create({
    ticket: ticket ? ticket._id : null,
    ticketCode: ticket ? ticket.ticketCode : null,
    booking: ticket ? ticket.booking?._id || ticket.booking : null,
    bookingReference: ticket ? ticket.bookingReference : null,
    show: ticket ? ticket.show?._id || ticket.show : null,
    theater: theaterId,
    scannerSession: sessionId,
    seatId: ticket ? ticket.seatId : null,
    result,
    statusCode,
    rejectionReason,
    scannedAt: new Date(),
  });
}

/**
 * Core Ticket Verification Engine with atomic consumption.
 */
async function verifyTicket({ rawToken, selectedShowId = null, theater, session }) {
  const cleanToken = normalizeToken(rawToken);
  if (!cleanToken) {
    await recordVerificationLog({
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "invalid_qr",
      rejectionReason: "Empty or invalid QR payload",
    });
    return {
      httpStatus: HTTP_STATUS.BAD_REQUEST,
      success: false,
      status: "invalid_qr",
      message: "Invalid QR code",
    };
  }

  const qrTokenHash = ticketService.hashToken(cleanToken);
  const ticket = await Ticket.findOne({ qrTokenHash })
    .populate("booking", "bookingStatus paymentStatus bookingReference")
    .populate({
      path: "show",
      select: "showDate startTime endTime status isDeleted movie screen",
      populate: { path: "movie", select: "title poster" },
    })
    .populate("screen", "name screenType")
    .lean();

  // 1. Existence check
  if (!ticket) {
    await recordVerificationLog({
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "invalid_qr",
      rejectionReason: "Invalid QR code — ticket not found",
    });
    return {
      httpStatus: HTTP_STATUS.NOT_FOUND,
      success: false,
      status: "invalid_qr",
      message: "Invalid QR code. Ticket not found.",
    };
  }

  // 2. Theater ownership check
  if (ticket.theater.toString() !== theater._id.toString()) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "wrong_theater",
      rejectionReason: "Ticket belongs to a different theater",
    });
    return {
      httpStatus: HTTP_STATUS.FORBIDDEN,
      success: false,
      status: "wrong_theater",
      message: "Wrong theater — this ticket is not valid at this venue.",
    };
  }

  // 3. Cancellation check
  if (
    ticket.status === "cancelled" ||
    ticket.booking?.bookingStatus === "cancelled"
  ) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "cancelled",
      rejectionReason: "Booking or ticket has been cancelled",
    });
    return {
      httpStatus: HTTP_STATUS.BAD_REQUEST,
      success: false,
      status: "cancelled",
      message: "Booking cancelled — entry denied.",
    };
  }

  // 4. Booking & Payment confirmation check
  if (
    !ticket.booking ||
    ticket.booking.bookingStatus !== "confirmed" ||
    ticket.booking.paymentStatus !== "completed"
  ) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "payment_pending",
      rejectionReason: "Booking is not confirmed or payment is incomplete",
    });
    return {
      httpStatus: HTTP_STATUS.BAD_REQUEST,
      success: false,
      status: "payment_pending",
      message: "Payment pending or incomplete — entry denied.",
    };
  }

  // 5. Show / ticket expiration check
  const now = new Date();
  if (
    ticket.status === "expired" ||
    !ticket.show ||
    ticket.show.isDeleted ||
    ticket.show.status === "cancelled" ||
    isShowExpired(ticket.show, now)
  ) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "expired",
      rejectionReason: "Show has expired or was cancelled",
    });
    return {
      httpStatus: HTTP_STATUS.BAD_REQUEST,
      success: false,
      status: "expired",
      message: "Ticket expired or show is no longer active.",
    };
  }

  // 6. Optional selectedShowId check
  if (
    selectedShowId &&
    mongoose.Types.ObjectId.isValid(selectedShowId) &&
    ticket.show._id.toString() !== selectedShowId.toString()
  ) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "wrong_show",
      rejectionReason: "Ticket is for a different showtime",
    });
    return {
      httpStatus: HTTP_STATUS.BAD_REQUEST,
      success: false,
      status: "wrong_show",
      message: "Wrong show — this ticket belongs to a different showtime.",
    };
  }

  // 7. Already-used pre-check
  if (ticket.status === "used") {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "already_used",
      rejectionReason: "Ticket has already been scanned and used",
    });
    return {
      httpStatus: HTTP_STATUS.CONFLICT,
      success: false,
      status: "already_used",
      message: "This ticket has already been used.",
    };
  }

  // 8. Atomic conditional transition from "valid" to "used"
  const consumed = await Ticket.findOneAndUpdate(
    {
      _id: ticket._id,
      qrTokenHash,
      theater: theater._id,
      status: "valid",
    },
    {
      $set: {
        status: "used",
        verifiedAt: now,
        verifiedBySession: session._id,
      },
    },
    { new: true }
  );

  if (!consumed) {
    await recordVerificationLog({
      ticket,
      theaterId: theater._id,
      sessionId: session._id,
      result: "rejected",
      statusCode: "already_used",
      rejectionReason: "Concurrent scan — ticket already consumed",
    });
    return {
      httpStatus: HTTP_STATUS.CONFLICT,
      success: false,
      status: "already_used",
      message: "This ticket has already been used.",
    };
  }

  // 9. Record successful verification log
  await recordVerificationLog({
    ticket: consumed,
    theaterId: theater._id,
    sessionId: session._id,
    result: "valid",
    statusCode: "valid",
  });

  return {
    httpStatus: HTTP_STATUS.OK,
    success: true,
    status: "valid",
    message: "Ticket verified successfully",
    ticket: {
      ticketCode: consumed.ticketCode,
      movie: ticket.show?.movie?.title || "Movie",
      seat: consumed.seatId,
      screen: ticket.screen?.name || "Screen",
      showTime: formatTime12h(ticket.show?.startTime || ""),
      verifiedAt: consumed.verifiedAt,
    },
  };
}

/**
 * Scanner dashboard stats & recent logs for the authenticated device/theater.
 */
async function getScannerDashboardStats(theaterId, sessionId) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [todayVerifiedCount, todayRejectedCount, recentLogs] = await Promise.all([
    TicketVerificationLog.countDocuments({
      theater: theaterId,
      result: "valid",
      scannedAt: { $gte: startOfToday },
    }),
    TicketVerificationLog.countDocuments({
      theater: theaterId,
      result: "rejected",
      scannedAt: { $gte: startOfToday },
    }),
    TicketVerificationLog.find({
      theater: theaterId,
      scannerSession: sessionId,
    })
      .populate({
        path: "show",
        select: "startTime showDate movie",
        populate: { path: "movie", select: "title" },
      })
      .sort({ scannedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  return {
    todayVerifiedCount,
    todayRejectedCount,
    recentLogs,
  };
}

/**
 * Manager Verification History with search, date filter, result filter, and pagination.
 */
async function getVerificationHistory(managerId, filters = {}) {
  const {
    theaterId = "",
    search = "",
    result = "",
    dateFrom = "",
    dateTo = "",
    page = 1,
    limit = 15,
  } = filters;

  const theaters = await getManagerTheaters(managerId);
  const ownedTheaterIds = theaters.map((t) => t._id);

  if (ownedTheaterIds.length === 0) {
    return {
      theaters: [],
      logs: [],
      pagination: {
        currentPage: 1,
        totalPages: 1,
        totalLogs: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  }

  const query = {
    theater: { $in: ownedTheaterIds },
  };

  if (
    theaterId &&
    mongoose.Types.ObjectId.isValid(theaterId) &&
    ownedTheaterIds.some((id) => id.toString() === theaterId.toString())
  ) {
    query.theater = new mongoose.Types.ObjectId(theaterId);
  }

  if (result === "valid" || result === "rejected") {
    query.result = result;
  }

  if (dateFrom || dateTo) {
    query.scannedAt = {};
    if (dateFrom) query.scannedAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      query.scannedAt.$lte = end;
    }
  }

  const allLogs = await TicketVerificationLog.find(query)
    .populate("theater", "name")
    .populate("scannerSession", "deviceName")
    .populate({
      path: "show",
      select: "showDate startTime movie",
      populate: { path: "movie", select: "title" },
    })
    .sort({ scannedAt: -1 })
    .lean();

  const searchLower = String(search || "").trim().toLowerCase();
  const filteredLogs = searchLower
    ? allLogs.filter((log) => {
        const code = (log.ticketCode || "").toLowerCase();
        const ref = (log.bookingReference || "").toLowerCase();
        const movie = (log.show?.movie?.title || "").toLowerCase();
        const seat = (log.seatId || "").toLowerCase();
        const device = (log.scannerSession?.deviceName || "").toLowerCase();
        return (
          code.includes(searchLower) ||
          ref.includes(searchLower) ||
          movie.includes(searchLower) ||
          seat.includes(searchLower) ||
          device.includes(searchLower)
        );
      })
    : allLogs;

  const totalLogs = filteredLogs.length;
  const parsedLimit = Math.max(1, parseInt(limit, 10) || 15);
  const totalPages = Math.ceil(totalLogs / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const skip = (parsedPage - 1) * parsedLimit;
  const paginatedLogs = filteredLogs.slice(skip, skip + parsedLimit);

  return {
    theaters,
    logs: paginatedLogs,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      totalLogs,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

module.exports = {
  getManagerTheaters,
  verifyManagerTheater,
  getScannerAccessDashboard,
  createDeviceAuthorization,
  revokeScannerDevice,
  deleteScannerDevice,
  authorizeScannerDevice,
  validateScannerSession,
  logoutScannerSession,
  getTheaterShowsForScanner,
  verifyTicket,
  getScannerDashboardStats,
  getVerificationHistory,
  SESSION_TTL_MS,
};
