const Booking = require("../models/booking");
const User = require("../models/user");
const Movie = require("../models/movies");
const Manager = require("../models/manager");
const Theater = require("../models/theater");
const Refund = require("../models/refund");
const Coupon = require("../models/coupon");
const CouponUsage = require("../models/couponUsage");
const Offer = require("../models/offer");

const IST_TZ = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function toPaise(rupees) {
  return Math.max(0, Math.round(Number(rupees || 0) * 100));
}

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

function resolveAdminRange({ range = "30d", startDate = "", endDate = "" } = {}) {
  const nowIst = getIstParts(new Date());
  let startUtc;
  let endUtc = istDayEndUtc(nowIst.year, nowIst.month, nowIst.day);
  let granularity = "day";

  if (range === "7d") {
    const s = new Date(Date.UTC(nowIst.year, nowIst.month, nowIst.day - 6));
    startUtc = istDayStartUtc(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  } else if (range === "12m") {
    const s = new Date(Date.UTC(nowIst.year, nowIst.month - 11, 1));
    startUtc = istDayStartUtc(s.getUTCFullYear(), s.getUTCMonth(), 1);
    granularity = "month";
  } else if (range === "custom" && startDate && endDate) {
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
    const spanDays = Math.ceil((endUtc - startUtc) / (24 * 60 * 60 * 1000));
    granularity = spanDays > 62 ? "month" : "day";
  } else {
    const s = new Date(Date.UTC(nowIst.year, nowIst.month, nowIst.day - 29));
    startUtc = istDayStartUtc(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    range = "30d";
  }

  return { range, startUtc, endUtc, granularity };
}

/**
 * 1. Admin Summary Cards
 */
async function getAdminSummaryCards() {
  const now = new Date();
  const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const d60 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    usersCurr30,
    usersPrev30,
    totalMovies,
    activeMovies,
    totalManagers,
    approvedManagers,
    pendingManagers,
    pendingTheaters,
    revenueAgg,
    refundAgg,
  ] = await Promise.all([
    User.countDocuments({ role: "user" }),
    User.countDocuments({ role: "user", createdAt: { $gte: d30 } }),
    User.countDocuments({ role: "user", createdAt: { $gte: d60, $lt: d30 } }),
    Movie.countDocuments({ isDeleted: { $ne: true } }),
    Movie.countDocuments({ isDeleted: { $ne: true }, isActive: { $ne: false } }),
    Manager.countDocuments({}),
    Manager.countDocuments({ isVerified: true }),
    Manager.countDocuments({ isVerified: false }),
    Theater.countDocuments({ status: "pending", isDeleted: { $ne: true } }),
    Booking.aggregate([
      { $match: { paymentStatus: { $in: ["completed", "refunded"] } } },
      {
        $group: {
          _id: null,
          totalPaidPaise: {
            $sum: {
              $cond: [
                { $gt: [{ $ifNull: ["$financialSnapshot.customerPaidPaise", 0] }, 0] },
                "$financialSnapshot.customerPaidPaise",
                { $round: [{ $multiply: [{ $ifNull: ["$totalAmount", 0] }, 100] }, 0] },
              ],
            },
          },
          totalBookings: { $sum: 1 },
        },
      },
    ]),
    Refund.aggregate([
      { $match: { status: "completed" } },
      { $group: { _id: null, totalRefundedPaise: { $sum: "$refundAmountPaise" } } },
    ]),
  ]);

  const grossCollectionsPaise = revenueAgg[0]?.totalPaidPaise || 0;
  const totalRefundedPaise = refundAgg[0]?.totalRefundedPaise || 0;
  const netCollectionsPaise = Math.max(0, grossCollectionsPaise - totalRefundedPaise);

  const userGrowthPct =
    usersPrev30 > 0
      ? Number((((usersCurr30 - usersPrev30) / usersPrev30) * 100).toFixed(1))
      : null;

  return {
    totalUsers,
    usersCurr30,
    userGrowthPct,
    totalMovies,
    activeMovies,
    totalManagers,
    approvedManagers,
    pendingManagers,
    pendingTheaters,
    totalRevenuePaise: netCollectionsPaise,
    grossCollectionsPaise,
    totalRefundedPaise,
  };
}

/**
 * 2. Revenue & Bookings Overview Chart
 */
async function getAdminRevenueOverview(filters = {}) {
  const { range, startUtc, endUtc, granularity } = resolveAdminRange(filters);
  const fmt = granularity === "month" ? "%Y-%m" : "%Y-%m-%d";

  const rows = await Booking.aggregate([
    {
      $match: {
        bookingStatus: "confirmed",
        paymentStatus: "completed",
      },
    },
    {
      $addFields: {
        salesDate: { $ifNull: ["$paymentDetails.paidAt", "$createdAt"] },
        netSalesPaise: {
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
    {
      $match: {
        salesDate: { $gte: startUtc, $lte: endUtc },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: fmt, date: "$salesDate", timezone: IST_TZ } },
        revenuePaise: { $sum: "$netSalesPaise" },
        bookingsCount: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const periodLabel =
    range === "7d"
      ? "Last 7 Days"
      : range === "12m"
      ? "Last 12 Months"
      : range === "custom"
      ? `${filters.startDate} to ${filters.endDate}`
      : "Last 30 Days";

  return {
    range,
    periodLabel,
    granularity,
    series: rows.map((r) => ({
      label: r._id,
      revenueRupees: Math.round(r.revenuePaise) / 100,
      bookingsCount: r.bookingsCount,
    })),
  };
}

/**
 * 3. User Growth & Customer Activity Classification
 */
async function getAdminUserGrowth() {
  const [totalUsers, customerBookingCounts] = await Promise.all([
    User.countDocuments({ role: "user" }),
    Booking.aggregate([
      { $match: { bookingStatus: "confirmed", paymentStatus: "completed" } },
      { $group: { _id: "$user", count: { $sum: 1 } } },
    ]),
  ]);

  let oneTimeCustomers = 0;
  let returningCustomers = 0;
  for (const row of customerBookingCounts) {
    if (row.count === 1) oneTimeCustomers++;
    else if (row.count >= 2) returningCustomers++;
  }

  return {
    totalUsers,
    directRegistrations: totalUsers,
    referralRegistrations: null, // Referral tracking not present in User schema
    oneTimeCustomers,
    returningCustomers,
  };
}

/**
 * 4. Recent Activity Feed (Real DB events, newest first)
 */
async function getAdminRecentActivity(limit = 10) {
  const [users, managers, theaters, movies, bookings, refunds, coupons] = await Promise.all([
    User.find({ role: "user" }).select("name email createdAt").sort({ createdAt: -1 }).limit(4).lean(),
    Manager.find({}).select("name email createdAt").sort({ createdAt: -1 }).limit(3).lean(),
    Theater.find({ isDeleted: { $ne: true } })
      .select("name city status approvedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(4)
      .lean(),
    Movie.find({ isDeleted: { $ne: true } }).select("title createdAt").sort({ createdAt: -1 }).limit(3).lean(),
    Booking.find({ bookingStatus: "confirmed", paymentStatus: "completed" })
      .select("bookingReference totalAmount createdAt")
      .sort({ createdAt: -1 })
      .limit(4)
      .lean(),
    Refund.find({ status: "completed" })
      .select("refundReference bookingReference refundAmountPaise completedAt createdAt")
      .sort({ completedAt: -1, createdAt: -1 })
      .limit(3)
      .lean(),
    Coupon.find({}).select("code name createdAt").sort({ createdAt: -1 }).limit(3).lean(),
  ]);

  const events = [];

  users.forEach((u) =>
    events.push({
      title: "New Customer Registered",
      description: `${u.name} (${u.email}) joined GoldenFrames.`,
      timestamp: u.createdAt,
      icon: "fa-user-plus",
      color: "green",
    })
  );
  managers.forEach((m) =>
    events.push({
      title: "New Theater Manager",
      description: `${m.name} registered as a theater manager.`,
      timestamp: m.createdAt,
      icon: "fa-user-tie",
      color: "amber",
    })
  );
  theaters.forEach((t) =>
    events.push({
      title: t.status === "approved" ? "Theater Approved" : "Theater Submitted",
      description: `${t.name} (${t.city}) — ${t.status}.`,
      timestamp: t.approvedAt || t.createdAt,
      icon: "fa-building",
      color: "blue",
    })
  );
  movies.forEach((mv) =>
    events.push({
      title: "Movie Added",
      description: `${mv.title} added to catalog.`,
      timestamp: mv.createdAt,
      icon: "fa-film",
      color: "blue",
    })
  );
  bookings.forEach((b) =>
    events.push({
      title: "Booking Completed",
      description: `Ref ${b.bookingReference} — ₹${Number(b.totalAmount || 0).toLocaleString("en-IN")}.`,
      timestamp: b.createdAt,
      icon: "fa-ticket",
      color: "green",
    })
  );
  refunds.forEach((r) =>
    events.push({
      title: "Refund Processed",
      description: `${r.refundReference} for ${r.bookingReference} (₹${(Number(r.refundAmountPaise || 0) / 100).toFixed(2)}).`,
      timestamp: r.completedAt || r.createdAt,
      icon: "fa-rotate-left",
      color: "red",
    })
  );
  coupons.forEach((c) =>
    events.push({
      title: "Coupon Created",
      description: `${c.name} (${c.code}) created.`,
      timestamp: c.createdAt,
      icon: "fa-tag",
      color: "amber",
    })
  );

  return events
    .filter((e) => e.timestamp)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, limit);
}

/**
 * 5. Active Promotions (Coupons & Offers currently active)
 */
async function getAdminActivePromotions(limit = 6) {
  const now = new Date();
  const [coupons, offers] = await Promise.all([
    Coupon.find({
      status: "active",
      startDate: { $lte: now },
      expiryDate: { $gt: now },
    })
      .select("name code description discountType discountValue startDate expiryDate usageCount usageLimit")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    Offer.find({
      status: "active",
      expiryDate: { $gt: now },
    })
      .select("title description discountType discountValue startDate expiryDate")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
  ]);

  const couponIds = coupons.map((c) => c._id);
  const usageCounts = couponIds.length
    ? await CouponUsage.aggregate([
        { $match: { coupon: { $in: couponIds }, redemptionStatus: "redeemed" } },
        { $group: { _id: "$coupon", count: { $sum: 1 } } },
      ])
    : [];
  const usageMap = new Map(usageCounts.map((u) => [String(u._id), u.count]));

  const items = [
    ...coupons.map((c) => ({
      type: "coupon",
      name: c.name,
      code: c.code,
      description:
        c.discountType === "percentage"
          ? `${c.discountValue}% OFF`
          : `₹${c.discountValue} OFF`,
      expiryDate: c.expiryDate,
      redemptionCount: usageMap.get(String(c._id)) ?? c.usageCount ?? 0,
      status: "Active",
    })),
    ...offers.map((o) => ({
      type: "offer",
      name: o.title,
      code: "AUTO-OFFER",
      description:
        o.discountType === "percentage"
          ? `${o.discountValue}% OFF`
          : `₹${o.discountValue} OFF`,
      expiryDate: o.expiryDate,
      redemptionCount: null,
      status: "Active",
    })),
  ];

  return items.slice(0, limit);
}

async function getFullAdminDashboardData(filters = {}) {
  const [cards, revenueOverview, userGrowth, recentActivity, activePromotions] =
    await Promise.all([
      getAdminSummaryCards(),
      getAdminRevenueOverview(filters),
      getAdminUserGrowth(),
      getAdminRecentActivity(8),
      getAdminActivePromotions(5),
    ]);

  return {
    cards,
    revenueOverview,
    userGrowth,
    recentActivity,
    activePromotions,
  };
}

module.exports = {
  getAdminSummaryCards,
  getAdminRevenueOverview,
  getAdminUserGrowth,
  getAdminRecentActivity,
  getAdminActivePromotions,
  getFullAdminDashboardData,
};
