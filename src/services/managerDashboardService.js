const mongoose = require("mongoose");
const Theater = require("../models/theater");
const Screen = require("../models/screen");
const Show = require("../models/show");
const ShowSeat = require("../models/showSeat");
const Booking = require("../models/booking");
const Manager = require("../models/manager");
const Refund = require("../models/refund");
const TicketVerificationLog = require("../models/ticketVerificationLog");

const IST_TZ = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstParts(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

function istDayStartUtc(year, month, day) {
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function istDayEndUtc(year, month, day) {
  return new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function resolveManagerRange({ period = "30d", startDate = "", endDate = "" } = {}) {
  const nowIst = getIstParts(new Date());
  let startUtc;
  let endUtc = istDayEndUtc(nowIst.year, nowIst.month, nowIst.day);

  if (period === "today") {
    startUtc = istDayStartUtc(nowIst.year, nowIst.month, nowIst.day);
  } else if (period === "7d") {
    const s = new Date(Date.UTC(nowIst.year, nowIst.month, nowIst.day - 6));
    startUtc = istDayStartUtc(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  } else if (period === "month") {
    startUtc = istDayStartUtc(nowIst.year, nowIst.month, 1);
  } else if (period === "custom" && startDate && endDate) {
    const sm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDate).trim());
    const em = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endDate).trim());
    if (!sm || !em) {
      const err = new Error("Both startDate and endDate are required for custom range.");
      err.statusCode = 400;
      throw err;
    }
    startUtc = istDayStartUtc(+sm[1], +sm[2] - 1, +sm[3]);
    endUtc = istDayEndUtc(+em[1], +em[2] - 1, +em[3]);
    if (endUtc < startUtc) {
      const err = new Error("End date cannot be earlier than start date.");
      err.statusCode = 400;
      throw err;
    }
  } else {
    const s = new Date(Date.UTC(nowIst.year, nowIst.month, nowIst.day - 29));
    startUtc = istDayStartUtc(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    period = "30d";
  }

  return { period, startUtc, endUtc };
}

function resolveTheaterBannerUrl(banner) {
  if (!banner || !String(banner).trim()) return null;
  const raw = String(banner).trim();
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/")) {
    return raw;
  }
  return `/uploads/${raw}`;
}

async function getManagerAuthorizedTheaters(managerId) {
  if (!managerId || !mongoose.Types.ObjectId.isValid(managerId)) return [];
  return Theater.find({
    managerId: new mongoose.Types.ObjectId(managerId),
    isDeleted: { $ne: true },
  })
    .select("name city address banner status isActive rejectionReason approvalNotificationPending")
    .lean();
}

/**
 * 1. Manager Summary Cards
 */
async function getManagerSummaryCards(managerId) {
  const theaters = await getManagerAuthorizedTheaters(managerId);
  const approvedTheaters = theaters.filter(
    (t) => t.status === "approved" && t.isActive !== false
  );
  const approvedIds = approvedTheaters.map((t) => t._id);

  if (approvedIds.length === 0) {
    return {
      totalTheaters: 0,
      totalScreens: 0,
      todaysShows: 0,
      ticketsToday: 0,
    };
  }

  const nowIst = getIstParts(new Date());
  const todayStart = istDayStartUtc(nowIst.year, nowIst.month, nowIst.day);
  const todayEnd = istDayEndUtc(nowIst.year, nowIst.month, nowIst.day);

  const [totalScreens, todaysShowDocs] = await Promise.all([
    Screen.countDocuments({ theater: { $in: approvedIds } }),
    Show.find({
      theater: { $in: approvedIds },
      isDeleted: { $ne: true },
      status: { $ne: "cancelled" },
      showDate: { $gte: todayStart, $lte: todayEnd },
    })
      .select("_id")
      .lean(),
  ]);

  const todaysShowIds = todaysShowDocs.map((s) => s._id);
  let ticketsToday = 0;
  if (todaysShowIds.length > 0) {
    const ticketAgg = await Booking.aggregate([
      {
        $match: {
          show: { $in: todaysShowIds },
          bookingStatus: "confirmed",
          paymentStatus: "completed",
        },
      },
      { $group: { _id: null, seats: { $sum: "$seatCount" } } },
    ]);
    ticketsToday = ticketAgg[0]?.seats || 0;
  }

  return {
    totalTheaters: approvedTheaters.length,
    totalScreens,
    todaysShows: todaysShowIds.length,
    ticketsToday,
  };
}

/**
 * 2. Best Performing Theaters (replaces Featured Shows)
 */
async function getBestPerformingTheaters(managerId, filters = {}) {
  const { period, startUtc, endUtc } = resolveManagerRange(filters);
  const theaters = await getManagerAuthorizedTheaters(managerId);
  const activeTheaters = theaters.filter((t) => t.status === "approved" && t.isActive !== false);
  const targetTheaters = activeTheaters.length > 0 ? activeTheaters : theaters.filter((t) => t.status !== "rejected");

  if (targetTheaters.length === 0) {
    return { period, theaters: [] };
  }

  const theaterIds = targetTheaters.map((t) => t._id);

  const [bookingStats, showsInRange] = await Promise.all([
    Booking.aggregate([
      {
        $match: {
          theater: { $in: theaterIds },
          bookingStatus: "confirmed",
          paymentStatus: "completed",
        },
      },
      {
        $addFields: {
          salesDate: { $ifNull: ["$paymentDetails.paidAt", "$createdAt"] },
          netPaise: {
            $max: [
              0,
              {
                $subtract: [
                  { $round: [{ $multiply: [{ $ifNull: ["$subtotal", 0] }, 100] }, 0] },
                  { $round: [{ $multiply: [{ $ifNull: ["$discount", 0] }, 100] }, 0] },
                ],
              },
            ],
          },
        },
      },
      { $match: { salesDate: { $gte: startUtc, $lte: endUtc } } },
      {
        $group: {
          _id: "$theater",
          netRevenuePaise: { $sum: "$netPaise" },
          ticketsSold: { $sum: "$seatCount" },
        },
      },
    ]),
    Show.find({
      theater: { $in: theaterIds },
      isDeleted: { $ne: true },
      showDate: { $gte: startUtc, $lte: endUtc },
    })
      .select("_id theater status")
      .lean(),
  ]);

  const showIds = showsInRange.map((s) => s._id);
  const showTheaterMap = new Map(showsInRange.map((s) => [String(s._id), String(s.theater)]));

  let seatAgg = [];
  if (showIds.length > 0) {
    seatAgg = await ShowSeat.aggregate([
      {
        $match: {
          show: { $in: showIds },
          status: { $in: ["available", "held", "booked"] },
        },
      },
      {
        $group: {
          _id: "$show",
          bookableSeats: { $sum: 1 },
          bookedSeats: { $sum: { $cond: [{ $eq: ["$status", "booked"] }, 1, 0] } },
        },
      },
    ]);
  }

  const bookingMap = new Map(bookingStats.map((b) => [String(b._id), b]));
  const occByTheater = new Map();
  for (const sa of seatAgg) {
    const tid = showTheaterMap.get(String(sa._id));
    if (!tid) continue;
    const prev = occByTheater.get(tid) || { bookable: 0, booked: 0 };
    prev.bookable += sa.bookableSeats;
    prev.booked += sa.bookedSeats;
    occByTheater.set(tid, prev);
  }

  const completedCountByTheater = new Map();
  for (const sh of showsInRange) {
    if (sh.status === "completed") {
      const tid = String(sh.theater);
      completedCountByTheater.set(tid, (completedCountByTheater.get(tid) || 0) + 1);
    }
  }

  const ranked = targetTheaters
    .map((t) => {
      const tid = String(t._id);
      const b = bookingMap.get(tid) || { netRevenuePaise: 0, ticketsSold: 0 };
      const occ = occByTheater.get(tid) || { bookable: 0, booked: 0 };
      const occupancyPct =
        occ.bookable > 0 ? Math.round((occ.booked / occ.bookable) * 100) : 0;

      return {
        theaterId: t._id,
        name: t.name,
        city: t.city,
        banner: resolveTheaterBannerUrl(t.banner),
        netRevenuePaise: b.netRevenuePaise,
        netRevenueRupees: Math.round(b.netRevenuePaise) / 100,
        ticketsSold: b.ticketsSold,
        totalBookableSeats: occ.bookable,
        occupancyPct,
        completedShows: completedCountByTheater.get(tid) || 0,
      };
    })
    .sort(
      (a, b) =>
        b.netRevenuePaise - a.netRevenuePaise ||
        b.occupancyPct - a.occupancyPct ||
        b.ticketsSold - a.ticketsSold
    )
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  return { period, theaters: ranked };
}

function formatShowtimeLabel(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return "—";
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!m) return timeStr.trim();
  let h = parseInt(m[1], 10);
  const mins = m[2];
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${mins} ${suffix}`;
}

/**
 * 3. Occupancy Overview
 * Formula: Occupancy Rate = (Booked Seats / Total Sellable Seats) × 100
 */
async function getManagerOccupancyOverview(managerId, filters = {}) {
  const { period, startUtc, endUtc } = resolveManagerRange(filters);
  const theaters = await getManagerAuthorizedTheaters(managerId);
  const theaterIds = theaters.map((t) => t._id);

  if (theaterIds.length === 0) {
    return {
      avgOccupancyPct: 0,
      peakShowtime: "—",
      busiestDay: "—",
      totalBookableSeats: 0,
      occupiedSeats: 0,
      showCount: 0,
    };
  }

  // Default 30d view includes last 30 days + upcoming scheduled shows so future bookings are reflected
  const effectiveEndUtc =
    !filters.period || period === "30d"
      ? new Date(endUtc.getTime() + 30 * 24 * 60 * 60 * 1000)
      : endUtc;

  const shows = await Show.find({
    theater: { $in: theaterIds },
    isDeleted: { $ne: true },
    status: { $ne: "cancelled" },
    showDate: { $gte: startUtc, $lte: effectiveEndUtc },
  })
    .select("_id showDate startTime screen")
    .populate("screen", "totalSeats")
    .lean();

  if (shows.length === 0) {
    return {
      avgOccupancyPct: 0,
      peakShowtime: "—",
      busiestDay: "—",
      totalBookableSeats: 0,
      occupiedSeats: 0,
      showCount: 0,
    };
  }

  const showIds = shows.map((s) => s._id);
  const [seatStats, bookingStats] = await Promise.all([
    ShowSeat.aggregate([
      {
        $match: {
          show: { $in: showIds },
          status: { $in: ["available", "held", "booked"] },
        },
      },
      {
        $group: {
          _id: "$show",
          bookable: { $sum: 1 },
          booked: { $sum: { $cond: [{ $eq: ["$status", "booked"] }, 1, 0] } },
        },
      },
    ]),
    Booking.aggregate([
      {
        $match: {
          show: { $in: showIds },
          bookingStatus: "confirmed",
          paymentStatus: "completed",
        },
      },
      {
        $group: {
          _id: "$show",
          bookedSeats: { $sum: "$seatCount" },
        },
      },
    ]),
  ]);

  const statByShow = new Map(seatStats.map((s) => [String(s._id), s]));
  const bookingByShow = new Map(bookingStats.map((b) => [String(b._id), b.bookedSeats || 0]));

  let totalBookable = 0;
  let totalBooked = 0;
  const byTime = new Map();
  const byDay = new Map();
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  for (const sh of shows) {
    const sid = String(sh._id);
    const inv = statByShow.get(sid);
    const fallbackSeats = Number(sh.screen?.totalSeats || 0);
    const bookableForShow = inv && inv.bookable > 0 ? inv.bookable : fallbackSeats;
    const bookedFromBookings = bookingByShow.get(sid) || 0;
    const bookedForShow =
      inv && inv.bookable > 0
        ? Math.max(inv.booked || 0, Math.min(bookableForShow, bookedFromBookings))
        : Math.min(bookableForShow, bookedFromBookings);

    totalBookable += bookableForShow;
    totalBooked += bookedForShow;

    if (sh.startTime && bookedForShow > 0) {
      const timeLabel = formatShowtimeLabel(sh.startTime);
      byTime.set(timeLabel, (byTime.get(timeLabel) || 0) + bookedForShow);
    }
    if (sh.showDate && bookedForShow > 0) {
      const shifted = new Date(new Date(sh.showDate).getTime() + IST_OFFSET_MS);
      const dayName = dayNames[shifted.getUTCDay()];
      byDay.set(dayName, (byDay.get(dayName) || 0) + bookedForShow);
    }
  }

  let peakShowtime = "—";
  let maxTimeBooked = 0;
  for (const [t, cnt] of byTime.entries()) {
    if (cnt > maxTimeBooked) {
      maxTimeBooked = cnt;
      peakShowtime = t;
    }
  }

  let busiestDay = "—";
  let maxDayBooked = 0;
  for (const [d, cnt] of byDay.entries()) {
    if (cnt > maxDayBooked) {
      maxDayBooked = cnt;
      busiestDay = d;
    }
  }

  const avgOccupancyPct =
    totalBookable > 0 && totalBooked > 0
      ? Math.min(100, Number(((totalBooked / totalBookable) * 100).toFixed(1)))
      : 0;

  return {
    avgOccupancyPct,
    peakShowtime,
    busiestDay,
    totalBookableSeats: totalBookable,
    occupiedSeats: totalBooked,
    showCount: shows.length,
  };
}

/**
 * 4. Live Show Schedule (filtered by today/upcoming/completed + screenId)
 */
async function getManagerShowSchedule(managerId, { filter = "today", screenId = "" } = {}) {
  const theaters = await getManagerAuthorizedTheaters(managerId);
  const theaterIds = theaters.map((t) => t._id);

  if (theaterIds.length === 0) {
    return { shows: [], screens: [] };
  }

  const screens = await Screen.find({ theater: { $in: theaterIds } })
    .populate("theater", "name")
    .select("name screenType theater")
    .sort({ name: 1 })
    .lean();

  const now = new Date();
  const nowIst = getIstParts(now);
  const todayStart = istDayStartUtc(nowIst.year, nowIst.month, nowIst.day);
  const todayEnd = istDayEndUtc(nowIst.year, nowIst.month, nowIst.day);

  const showQuery = {
    theater: { $in: theaterIds },
    isDeleted: { $ne: true },
  };

  if (screenId && screenId !== "all" && mongoose.Types.ObjectId.isValid(screenId)) {
    const allowedScreen = screens.some((s) => String(s._id) === String(screenId));
    if (allowedScreen) {
      showQuery.screen = new mongoose.Types.ObjectId(screenId);
    } else {
      return { shows: [], screens };
    }
  }

  if (filter === "today") {
    showQuery.showDate = { $gte: todayStart, $lte: todayEnd };
  } else if (filter === "upcoming") {
    showQuery.showDate = { $gte: todayStart };
    showQuery.status = "scheduled";
  } else if (filter === "completed") {
    showQuery.status = "completed";
  }

  const shows = await Show.find(showQuery)
    .populate("movie", "title poster")
    .populate("theater", "name")
    .populate("screen", "name screenType totalSeats")
    .sort({ showDate: 1, startTime: 1 })
    .limit(20)
    .lean();

  const showIds = shows.map((s) => s._id);
  let seatAgg = [];
  if (showIds.length > 0) {
    seatAgg = await ShowSeat.aggregate([
      {
        $match: {
          show: { $in: showIds },
          status: { $in: ["available", "held", "booked"] },
        },
      },
      {
        $group: {
          _id: "$show",
          bookable: { $sum: 1 },
          booked: { $sum: { $cond: [{ $eq: ["$status", "booked"] }, 1, 0] } },
          available: { $sum: { $cond: [{ $eq: ["$status", "available"] }, 1, 0] } },
        },
      },
    ]);
  }

  const seatMap = new Map(seatAgg.map((s) => [String(s._id), s]));

  const formattedShows = shows.map((sh) => {
    const st = seatMap.get(String(sh._id)) || {
      bookable: sh.screen?.totalSeats || 0,
      booked: 0,
      available: sh.screen?.totalSeats || 0,
    };
    const occupancyPct =
      st.bookable > 0 ? Math.round((st.booked / st.bookable) * 100) : 0;

    return {
      _id: sh._id,
      movieTitle: sh.movie ? sh.movie.title : "—",
      moviePoster: sh.movie ? sh.movie.poster : null,
      theaterName: sh.theater ? sh.theater.name : "—",
      screenName: sh.screen ? `${sh.screen.name}${sh.screen.screenType ? " (" + sh.screen.screenType + ")" : ""}` : "—",
      showDate: sh.showDate,
      startTime: sh.startTime,
      endTime: sh.endTime,
      bookedSeats: st.booked,
      availableSeats: st.available,
      bookableSeats: st.bookable,
      occupancyPct,
      status: occupancyPct === 100 && sh.status === "scheduled" ? "housefull" : sh.status,
    };
  });

  return { shows: formattedShows, screens };
}

/**
 * 5. Manager Recent Activity (restricted strictly to manager's theaters)
 */
async function getManagerRecentActivity(managerId, limit = 8) {
  const theaters = await getManagerAuthorizedTheaters(managerId);
  const theaterIds = theaters.map((t) => t._id);
  if (theaterIds.length === 0) return [];

  const [bookings, shows, refunds, verifications] = await Promise.all([
    Booking.find({ theater: { $in: theaterIds }, bookingStatus: "confirmed", paymentStatus: "completed" })
      .populate("user", "name")
      .populate("theater", "name")
      .select("bookingReference seatCount totalAmount user theater createdAt")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    Show.find({ theater: { $in: theaterIds }, isDeleted: { $ne: true } })
      .populate("movie", "title")
      .populate("theater", "name")
      .select("movie theater status updatedAt createdAt")
      .sort({ updatedAt: -1 })
      .limit(4)
      .lean(),
    Refund.find({ theater: { $in: theaterIds }, status: "completed" })
      .select("refundReference bookingReference refundAmountPaise completedAt createdAt")
      .sort({ completedAt: -1 })
      .limit(3)
      .lean(),
    TicketVerificationLog.find({ theater: { $in: theaterIds } })
      .select("ticketCode status createdAt")
      .sort({ createdAt: -1 })
      .limit(3)
      .lean(),
  ]);

  const events = [];
  bookings.forEach((b) =>
    events.push({
      initials: (b.user?.name || "BK").slice(0, 2).toUpperCase(),
      title: `${b.user ? b.user.name : "Customer"} booked ${b.seatCount} seat(s)`,
      subtitle: `${b.theater ? b.theater.name : "Theater"} • ${b.bookingReference}`,
      timestamp: b.createdAt,
    })
  );
  shows.forEach((sh) =>
    events.push({
      initials: "SH",
      title: `Show ${sh.status}: ${sh.movie ? sh.movie.title : "Movie"}`,
      subtitle: sh.theater ? sh.theater.name : "Theater",
      timestamp: sh.updatedAt || sh.createdAt,
    })
  );
  refunds.forEach((r) =>
    events.push({
      initials: "RF",
      title: `Refund ${r.refundReference} processed`,
      subtitle: `${r.bookingReference} • ₹${(Number(r.refundAmountPaise || 0) / 100).toFixed(2)}`,
      timestamp: r.completedAt || r.createdAt,
    })
  );
  verifications.forEach((v) =>
    events.push({
      initials: "QR",
      title: `Ticket scan (${v.status})`,
      subtitle: v.ticketCode || "Scanner verification",
      timestamp: v.createdAt,
    })
  );

  return events
    .filter((e) => e.timestamp)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, limit);
}

/**
 * 6. Manager Theater Verification / KYC Status
 * Strictly derived from non-deleted theaters owned by managerId.
 */
async function getManagerKycStatus(managerId, { consumeApprovalNotification = false } = {}) {
  const theaters = await getManagerAuthorizedTheaters(managerId);

  const total = theaters.length;
  const approvedTheaters = theaters.filter(
    (t) => t.status === "approved" && t.isActive !== false
  );
  const approvedCount = approvedTheaters.length;
  const newlyApproved = approvedTheaters.filter(
    (t) => t.approvalNotificationPending === true
  );
  const pendingCount = theaters.filter((t) => t.status === "pending").length;
  const rejectedTheaters = theaters.filter((t) => t.status === "rejected");
  const rejectedCount = rejectedTheaters.length;

  const verification = {
    total,
    approved: approvedCount,
    pending: pendingCount,
    rejected: rejectedCount,
    newlyApprovedCount: newlyApproved.length,
    showBanner: true,
    bannerState: "empty",
  };

  if (total === 0) {
    verification.bannerState = "empty";
    return {
      ...verification,
      kycStatus: "not_submitted",
      title: "Register Your First Theater",
      description: "You have not added any theaters yet. Register your first theater to start managing screens and shows.",
      badgeLabel: "NO THEATERS",
      actionLabel: "Add Theater",
      actionUrl: "/manager/theaters",
    };
  }

  // One-time approval notification when one or more theaters newly transition pending -> approved
  if (newlyApproved.length > 0) {
    if (consumeApprovalNotification) {
      const newlyApprovedIds = newlyApproved.map((t) => t._id);
      await Theater.updateMany(
        { _id: { $in: newlyApprovedIds }, approvalNotificationPending: true },
        { $set: { approvalNotificationPending: false } }
      );
    }

    const names = newlyApproved.map((t) => t.name).filter(Boolean);
    const description =
      newlyApproved.length === 1
        ? `${names[0] || "Your theater"} has been verified and approved by Admin.`
        : `${newlyApproved.length} theaters (${names.slice(0, 3).join(", ")}${names.length > 3 ? ", ..." : ""}) have been verified and approved by Admin.`;

    verification.bannerState = "approved";
    return {
      ...verification,
      showBanner: true,
      kycStatus: "approved",
      title: "Verification Approved",
      description,
      badgeLabel: "APPROVED",
      actionLabel: "View Theaters",
      actionUrl: "/manager/theaters",
    };
  }

  // Previously approved theaters with no pending/rejected items: do not show persistent approval banner
  if (approvedCount === total && pendingCount === 0 && rejectedCount === 0) {
    verification.bannerState = "none";
    verification.showBanner = false;
    return {
      ...verification,
      kycStatus: "approved",
      title: "",
      description: "",
      badgeLabel: "",
      actionLabel: "View Theaters",
      actionUrl: "/manager/theaters",
    };
  }

  if (rejectedCount > 0 && (approvedCount > 0 || pendingCount > 0)) {
    verification.bannerState = "mixed";
    return {
      ...verification,
      kycStatus: "mixed",
      title: "Theater Verification Overview",
      description: `Approved: ${approvedCount} · Pending: ${pendingCount} · Rejected: ${rejectedCount}`,
      badgeLabel: "MIXED STATUS",
      actionLabel: "View Theaters",
      actionUrl: "/manager/theaters",
    };
  }

  if (rejectedCount > 0) {
    verification.bannerState = "rejected";
    return {
      ...verification,
      kycStatus: "rejected",
      title: "Verification Required",
      description: `${rejectedCount} theater(s) rejected. Please review the rejection details and resubmit.`,
      badgeLabel: "REJECTED",
      actionLabel: "Review Theaters",
      actionUrl: "/manager/theaters",
    };
  }

  verification.bannerState = "pending";
  return {
    ...verification,
    kycStatus: "pending",
    title: "Verification In Progress",
    description: `${pendingCount} theater(s) pending verification.${approvedCount > 0 ? ` ${approvedCount} theater(s) already approved.` : ""}`,
    badgeLabel: "PENDING VERIFICATION",
    actionLabel: "View Theaters",
    actionUrl: "/manager/theaters",
  };
}

async function getFullManagerDashboardData(managerId, query = {}) {
  const [cards, bestTheaters, occupancy, schedule, recentActivity, kyc] =
    await Promise.all([
      getManagerSummaryCards(managerId),
      getBestPerformingTheaters(managerId, query),
      getManagerOccupancyOverview(managerId, query),
      getManagerShowSchedule(managerId, {
        filter: query.scheduleFilter || "today",
        screenId: query.screenId || "all",
      }),
      getManagerRecentActivity(managerId, 8),
      getManagerKycStatus(managerId, { consumeApprovalNotification: true }),
    ]);

  return {
    cards,
    bestTheaters,
    occupancy,
    schedule,
    recentActivity,
    kyc,
    verification: {
      total: kyc.total,
      approved: kyc.approved,
      pending: kyc.pending,
      rejected: kyc.rejected,
      bannerState: kyc.bannerState,
    },
  };
}

module.exports = {
  getManagerSummaryCards,
  getBestPerformingTheaters,
  getManagerOccupancyOverview,
  getManagerShowSchedule,
  getManagerRecentActivity,
  getManagerKycStatus,
  getFullManagerDashboardData,
};
