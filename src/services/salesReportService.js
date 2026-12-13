const mongoose = require("mongoose");
const Booking = require("../models/booking");
const Show = require("../models/show");
const Movie = require("../models/movies");
const Theater = require("../models/theater");
const User = require("../models/user");
const FinancialTransaction = require("../models/financialTransaction");

const IST_TZ = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function toPaise(rupees) {
  return Math.max(0, Math.round(Number(rupees || 0) * 100));
}

function toRupees(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Convert a UTC Date to IST wall-clock components using UTC getters on shifted timestamp.
 */
function getIstParts(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(), // 0=Sun..6=Sat
  };
}

function istDayStartUtc(year, month, day) {
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function istDayEndUtc(year, month, day) {
  return new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS);
}

function formatYmd(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDisplayDateIst(date) {
  return new Date(date).toLocaleDateString("en-IN", {
    timeZone: IST_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Resolve reporting date range in Asia/Kolkata timezone.
 */
function resolveDateRange({ period = "monthly", startDate = "", endDate = "" } = {}) {
  const validPeriods = new Set(["daily", "weekly", "monthly", "yearly", "custom"]);
  const activePeriod = validPeriods.has(period) ? period : "monthly";
  const nowIst = getIstParts(new Date());

  let rangeStartUtc;
  let rangeEndUtc;
  let startYmd;
  let endYmd;
  let periodLabel;

  if (activePeriod === "daily") {
    rangeStartUtc = istDayStartUtc(nowIst.year, nowIst.month, nowIst.day);
    rangeEndUtc = istDayEndUtc(nowIst.year, nowIst.month, nowIst.day);
    startYmd = formatYmd(nowIst.year, nowIst.month, nowIst.day);
    endYmd = startYmd;
    periodLabel = `Daily (${formatDisplayDateIst(rangeStartUtc)})`;
  } else if (activePeriod === "weekly") {
    // Calendar week: Monday to Sunday in IST
    const diffToMon = nowIst.dayOfWeek === 0 ? 6 : nowIst.dayOfWeek - 1;
    const monDate = new Date(Date.UTC(nowIst.year, nowIst.month, nowIst.day - diffToMon));
    const sunDate = new Date(Date.UTC(monDate.getUTCFullYear(), monDate.getUTCMonth(), monDate.getUTCDate() + 6));

    rangeStartUtc = istDayStartUtc(monDate.getUTCFullYear(), monDate.getUTCMonth(), monDate.getUTCDate());
    rangeEndUtc = istDayEndUtc(sunDate.getUTCFullYear(), sunDate.getUTCMonth(), sunDate.getUTCDate());
    startYmd = formatYmd(monDate.getUTCFullYear(), monDate.getUTCMonth(), monDate.getUTCDate());
    endYmd = formatYmd(sunDate.getUTCFullYear(), sunDate.getUTCMonth(), sunDate.getUTCDate());
    periodLabel = `Weekly (${formatDisplayDateIst(rangeStartUtc)} – ${formatDisplayDateIst(rangeEndUtc)})`;
  } else if (activePeriod === "monthly") {
    const lastDay = new Date(Date.UTC(nowIst.year, nowIst.month + 1, 0)).getUTCDate();
    rangeStartUtc = istDayStartUtc(nowIst.year, nowIst.month, 1);
    rangeEndUtc = istDayEndUtc(nowIst.year, nowIst.month, lastDay);
    startYmd = formatYmd(nowIst.year, nowIst.month, 1);
    endYmd = formatYmd(nowIst.year, nowIst.month, lastDay);
    const monthName = rangeStartUtc.toLocaleDateString("en-IN", {
      timeZone: IST_TZ,
      month: "long",
      year: "numeric",
    });
    periodLabel = `Monthly (${monthName})`;
  } else if (activePeriod === "yearly") {
    rangeStartUtc = istDayStartUtc(nowIst.year, 0, 1);
    rangeEndUtc = istDayEndUtc(nowIst.year, 11, 31);
    startYmd = formatYmd(nowIst.year, 0, 1);
    endYmd = formatYmd(nowIst.year, 11, 31);
    periodLabel = `Yearly (${nowIst.year})`;
  } else {
    // Custom date range
    const sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDate || "").trim());
    const eMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endDate || "").trim());
    if (!sMatch || !eMatch) {
      const err = new Error("Both Start Date and End Date are required for a custom date range.");
      err.statusCode = 400;
      throw err;
    }

    const sY = parseInt(sMatch[1], 10);
    const sM = parseInt(sMatch[2], 10) - 1;
    const sD = parseInt(sMatch[3], 10);
    const eY = parseInt(eMatch[1], 10);
    const eM = parseInt(eMatch[2], 10) - 1;
    const eD = parseInt(eMatch[3], 10);

    rangeStartUtc = istDayStartUtc(sY, sM, sD);
    rangeEndUtc = istDayEndUtc(eY, eM, eD);

    if (
      Number.isNaN(rangeStartUtc.getTime()) ||
      Number.isNaN(rangeEndUtc.getTime()) ||
      rangeEndUtc < rangeStartUtc
    ) {
      const err = new Error("End Date cannot be earlier than Start Date.");
      err.statusCode = 400;
      throw err;
    }

    startYmd = formatYmd(sY, sM, sD);
    endYmd = formatYmd(eY, eM, eD);
    periodLabel = `Custom (${formatDisplayDateIst(rangeStartUtc)} – ${formatDisplayDateIst(rangeEndUtc)})`;
  }

  const spanDays = Math.ceil((rangeEndUtc.getTime() - rangeStartUtc.getTime()) / (24 * 60 * 60 * 1000));
  const trendGranularity = activePeriod === "yearly" || (activePeriod === "custom" && spanDays > 62) ? "month" : "day";

  return {
    period: activePeriod,
    startDate: startYmd,
    endDate: endYmd,
    rangeStartUtc,
    rangeEndUtc,
    periodLabel,
    trendGranularity,
  };
}

/**
 * Build MongoDB match criteria for successful sales bookings & optional filters.
 */
async function buildSalesMatchFilters(filters = {}, dateRange) {
  const { search = "", movieId = "", theaterId = "", paymentMethod = "" } = filters;

  const baseConditions = [
    { bookingStatus: "confirmed" },
    { paymentStatus: "completed" },
    {
      $expr: {
        $and: [
          { $gte: [{ $ifNull: ["$paymentDetails.paidAt", "$createdAt"] }, dateRange.rangeStartUtc] },
          { $lte: [{ $ifNull: ["$paymentDetails.paidAt", "$createdAt"] }, dateRange.rangeEndUtc] },
        ],
      },
    },
  ];

  if (theaterId && mongoose.Types.ObjectId.isValid(theaterId)) {
    baseConditions.push({ theater: new mongoose.Types.ObjectId(theaterId) });
  }

  if (movieId && mongoose.Types.ObjectId.isValid(movieId)) {
    const shows = await Show.find({
      movie: new mongoose.Types.ObjectId(movieId),
      isDeleted: { $ne: true },
    })
      .select("_id")
      .lean();
    baseConditions.push({ show: { $in: shows.map((s) => s._id) } });
  }

  const validMethods = new Set(["wallet", "card", "upi", "netbanking", "cash", "simulated"]);
  if (paymentMethod && validMethods.has(paymentMethod)) {
    baseConditions.push({ "paymentDetails.paymentMethod": paymentMethod });
  }

  const trimmedSearch = String(search || "").trim();
  if (trimmedSearch) {
    const rx = new RegExp(escapeRegex(trimmedSearch), "i");
    const matchedUsers = await User.find({ name: rx }).select("_id").lean();
    const orClauses = [{ bookingReference: rx }];
    if (matchedUsers.length > 0) {
      orClauses.push({ user: { $in: matchedUsers.map((u) => u._id) } });
    }
    baseConditions.push({ $or: orClauses });
  }

  return { $and: baseConditions };
}

/**
 * Compute Sales Summary, Trend Series, Discount Analysis, and Detailed Records.
 * Used identically by Dashboard, PDF export, and Excel export.
 */
async function getSalesReportData(filters = {}, { paginate = true } = {}) {
  const dateRange = resolveDateRange({
    period: filters.period || "monthly",
    startDate: filters.startDate || "",
    endDate: filters.endDate || "",
  });

  const matchQuery = await buildSalesMatchFilters(filters, dateRange);

  const sortBy = filters.sortBy || "date";
  const sortOrder = filters.sortOrder === "asc" ? 1 : -1;
  const sortFieldMap = {
    date: "salesDate",
    gross: "grossPaise",
    discount: "discountPaise",
    netSales: "netSalesPaise",
  };
  const sortSpec = { [sortFieldMap[sortBy] || "salesDate"]: sortOrder, _id: -1 };

  // Projection stages for integer-paise calculation using historical financialSnapshot where present
  const calcProjectStage = {
    $addFields: {
      salesDate: { $ifNull: ["$paymentDetails.paidAt", "$createdAt"] },
      grossPaise: { $round: [{ $multiply: [{ $ifNull: ["$subtotal", 0] }, 100] }, 0] },
      rawDiscountPaise: { $round: [{ $multiply: [{ $ifNull: ["$discount", 0] }, 100] }, 0] },
      convFeePaise: {
        $cond: [
          { $ne: [{ $ifNull: ["$financialSnapshot.recordedAt", null] }, null] },
          { $ifNull: ["$financialSnapshot.convenienceFeePaise", 0] },
          { $round: [{ $multiply: [{ $ifNull: ["$convenienceFee", 0] }, 100] }, 0] },
        ],
      },
      isCouponDiscount: { $ne: [{ $ifNull: ["$coupon.couponId", null] }, null] },
    },
  };

  const netProjectStage = {
    $addFields: {
      discountPaise: { $min: ["$grossPaise", "$rawDiscountPaise"] },
      netSalesPaise: {
        $max: [0, { $subtract: ["$grossPaise", { $min: ["$grossPaise", "$rawDiscountPaise"] }] }],
      },
    },
  };

  const paidProjectStage = {
    $addFields: {
      customerPaidPaise: {
        $cond: [
          { $gt: [{ $ifNull: ["$financialSnapshot.customerPaidPaise", 0] }, 0] },
          "$financialSnapshot.customerPaidPaise",
          { $add: ["$netSalesPaise", "$convFeePaise"] },
        ],
      },
    },
  };

  const trendFormat = dateRange.trendGranularity === "month" ? "%Y-%m" : "%Y-%m-%d";

  // 1. Summary, Discount Breakdown, Trend Series, and Refunds/Cancellations in parallel
  const [summaryAgg, trendAgg, refundAgg] = await Promise.all([
    Booking.aggregate([
      { $match: matchQuery },
      calcProjectStage,
      netProjectStage,
      paidProjectStage,
      {
        $group: {
          _id: null,
          totalSalesCount: { $sum: 1 },
          grossOrderPaise: { $sum: "$grossPaise" },
          totalDiscountsPaise: { $sum: "$discountPaise" },
          couponDiscountsPaise: {
            $sum: { $cond: ["$isCouponDiscount", "$discountPaise", 0] },
          },
          promotionalDiscountsPaise: {
            $sum: { $cond: ["$isCouponDiscount", 0, "$discountPaise"] },
          },
          netSalesPaise: { $sum: "$netSalesPaise" },
          convenienceFeesPaise: { $sum: "$convFeePaise" },
          totalCustomerCollectionsPaise: { $sum: "$customerPaidPaise" },
        },
      },
    ]),
    Booking.aggregate([
      { $match: matchQuery },
      calcProjectStage,
      netProjectStage,
      paidProjectStage,
      {
        $group: {
          _id: {
            $dateToString: { format: trendFormat, date: "$salesDate", timezone: IST_TZ },
          },
          orderCount: { $sum: 1 },
          netSalesPaise: { $sum: "$netSalesPaise" },
          grossOrderPaise: { $sum: "$grossPaise" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    FinancialTransaction.aggregate([
      {
        $match: {
          transactionType: "customer_refund",
          status: "completed",
          createdAt: { $gte: dateRange.rangeStartUtc, $lte: dateRange.rangeEndUtc },
        },
      },
      {
        $group: {
          _id: null,
          totalRefundsPaise: { $sum: "$amountPaise" },
          refundCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  const rawSum = summaryAgg[0] || {
    totalSalesCount: 0,
    grossOrderPaise: 0,
    totalDiscountsPaise: 0,
    couponDiscountsPaise: 0,
    promotionalDiscountsPaise: 0,
    netSalesPaise: 0,
    convenienceFeesPaise: 0,
    totalCustomerCollectionsPaise: 0,
  };

  const refundInfo = refundAgg[0] || { totalRefundsPaise: 0, refundCount: 0 };
  const averageOrderValuePaise =
    rawSum.totalSalesCount > 0 ? Math.round(rawSum.netSalesPaise / rawSum.totalSalesCount) : 0;
  const discountPercentOfGross =
    rawSum.grossOrderPaise > 0
      ? Number(((rawSum.totalDiscountsPaise / rawSum.grossOrderPaise) * 100).toFixed(2))
      : 0;

  const summary = {
    totalSalesCount: rawSum.totalSalesCount,
    grossOrderPaise: rawSum.grossOrderPaise,
    totalDiscountsPaise: rawSum.totalDiscountsPaise,
    couponDiscountsPaise: rawSum.couponDiscountsPaise,
    promotionalDiscountsPaise: rawSum.promotionalDiscountsPaise,
    netSalesPaise: rawSum.netSalesPaise,
    convenienceFeesPaise: rawSum.convenienceFeesPaise,
    totalCustomerCollectionsPaise: rawSum.totalCustomerCollectionsPaise,
    averageOrderValuePaise,
    discountPercentOfGross,
    totalRefundsPaise: refundInfo.totalRefundsPaise,
    refundCount: refundInfo.refundCount,
  };

  // 2. Detailed Records (paginated for UI, full set for PDF/Excel)
  const parsedLimit = Math.min(50, Math.max(1, parseInt(filters.limit, 10) || 15));
  const totalPages = Math.ceil(rawSum.totalSalesCount / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(filters.page, 10) || 1, totalPages));

  const listPipeline = [
    { $match: matchQuery },
    calcProjectStage,
    netProjectStage,
    paidProjectStage,
    { $sort: sortSpec },
  ];

  if (paginate) {
    listPipeline.push({ $skip: (parsedPage - 1) * parsedLimit }, { $limit: parsedLimit });
  }

  listPipeline.push(
    {
      $lookup: {
        from: "users",
        localField: "user",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1 } }],
        as: "userDoc",
      },
    },
    {
      $lookup: {
        from: "theaters",
        localField: "theater",
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, city: 1 } }],
        as: "theaterDoc",
      },
    },
    {
      $lookup: {
        from: "shows",
        localField: "show",
        foreignField: "_id",
        pipeline: [{ $project: { movie: 1, showDate: 1, startTime: 1 } }],
        as: "showDoc",
      },
    },
    {
      $lookup: {
        from: "movies",
        localField: "showDoc.movie",
        foreignField: "_id",
        pipeline: [{ $project: { title: 1 } }],
        as: "movieDoc",
      },
    },
    {
      $project: {
        bookingReference: 1,
        salesDate: 1,
        seatCount: 1,
        grossPaise: 1,
        discountPaise: 1,
        netSalesPaise: 1,
        convFeePaise: 1,
        customerPaidPaise: 1,
        bookingStatus: 1,
        paymentStatus: 1,
        paymentMethod: { $ifNull: ["$paymentDetails.paymentMethod", "—"] },
        couponCode: { $ifNull: ["$coupon.code", null] },
        couponDiscountType: { $ifNull: ["$coupon.discountType", null] },
        couponName: { $ifNull: ["$coupon.name", null] },
        offerTitle: { $ifNull: ["$offer.title", null] },
        customerName: { $ifNull: [{ $arrayElemAt: ["$userDoc.name", 0] }, "—"] },
        theaterName: { $ifNull: [{ $arrayElemAt: ["$theaterDoc.name", 0] }, "—"] },
        movieTitle: { $ifNull: [{ $arrayElemAt: ["$movieDoc.title", 0] }, "—"] },
      },
    }
  );

  const records = await Booking.aggregate(listPipeline);

  const trend = trendAgg.map((t) => ({
    label: t._id,
    orderCount: t.orderCount,
    netSalesRupees: toRupees(t.netSalesPaise),
    grossOrderRupees: toRupees(t.grossOrderPaise),
  }));

  return {
    dateRange,
    summary,
    trend,
    records,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total: rawSum.totalSalesCount,
      limit: parsedLimit,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Get dropdown filter options (Movies & Theaters) from DB.
 */
async function getSalesFilterOptions() {
  const [movies, theaters] = await Promise.all([
    Movie.find({ isDeleted: { $ne: true } }).select("title").sort({ title: 1 }).lean(),
    Theater.find({ isDeleted: { $ne: true } }).select("name city").sort({ name: 1 }).lean(),
  ]);
  return { movies, theaters };
}

module.exports = {
  resolveDateRange,
  getSalesReportData,
  getSalesFilterOptions,
  toRupees,
  IST_TZ,
};
