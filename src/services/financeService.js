const crypto = require("crypto");
const mongoose = require("mongoose");
const Booking = require("../models/booking");
const Show = require("../models/show");
const Theater = require("../models/theater");
const FinancialTransaction = require("../models/financialTransaction");
const TheaterSettlement = require("../models/theaterSettlement");
const SettlementItem = require("../models/settlementItem");
const { isShowExpired } = require("./seatSelectionService");
const HTTP_STATUS = require("../constants/statusCodes");

const PLATFORM_COMMISSION_RATE = 10; // Fixed 10% GoldenFrames commission

function toPaise(rupees) {
  return Math.max(0, Math.round(Number(rupees || 0) * 100));
}

function generateSettlementReference() {
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `STL-${ts}-${rand}`;
}

/**
 * Pure integer-paise commission calculation.
 * Commission = 10% of (subtotal - discount). Convenience fee is excluded.
 */
function calculateCommissionBreakdown(booking) {
  const subtotalPaise = toPaise(booking.subtotal);
  const discountPaise = Math.min(subtotalPaise, toPaise(booking.discount));
  const convenienceFeePaise = toPaise(booking.convenienceFee);

  const commissionBasePaise = Math.max(0, subtotalPaise - discountPaise);
  const platformCommissionPaise = Math.round(
    (commissionBasePaise * PLATFORM_COMMISSION_RATE) / 100
  );
  const theaterEarningsPaise = commissionBasePaise - platformCommissionPaise;
  const customerPaidPaise = commissionBasePaise + convenienceFeePaise;

  return {
    commissionRatePercent: PLATFORM_COMMISSION_RATE,
    subtotalPaise,
    discountPaise,
    convenienceFeePaise,
    commissionBasePaise,
    platformCommissionPaise,
    theaterEarningsPaise,
    customerPaidPaise,
  };
}

/**
 * Create a FinancialTransaction idempotently (ignores duplicate idempotencyKey E11000).
 */
async function createLedgerEntryIdempotent(doc) {
  const existing = await FinancialTransaction.findOne({
    idempotencyKey: doc.idempotencyKey,
  }).lean();
  if (existing) return existing;

  try {
    return await FinancialTransaction.create(doc);
  } catch (err) {
    if (err.code === 11000) {
      return await FinancialTransaction.findOne({
        idempotencyKey: doc.idempotencyKey,
      }).lean();
    }
    throw err;
  }
}

/**
 * Record verified booking payment, platform commission, and pending theater earnings.
 * Idempotent: safe across repeated Razorpay callbacks and webhooks.
 */
async function recordBookingFinancials(bookingOrId, actor = {}) {
  const booking =
    bookingOrId && bookingOrId._id && bookingOrId.bookingReference
      ? bookingOrId
      : await Booking.findById(bookingOrId);

  if (!booking) {
    throw new Error("Booking not found for financial recording");
  }

  if (
    booking.bookingStatus !== "confirmed" ||
    booking.paymentStatus !== "completed"
  ) {
    return { skipped: true, reason: "Booking is not confirmed and paid" };
  }

  const theaterId = booking.theater?._id || booking.theater;
  const showId = booking.show?._id || booking.show;

  const [theater, show] = await Promise.all([
    Theater.findById(theaterId).select("managerId name").lean(),
    Show.findById(showId).select("status showDate startTime endTime").lean(),
  ]);

  const managerId = theater ? theater.managerId : null;
  const breakdown = calculateCommissionBreakdown(booking);

  // Persist immutable snapshot on Booking if not yet recorded
  if (!booking.financialSnapshot || !booking.financialSnapshot.recordedAt) {
    await Booking.updateOne(
      { _id: booking._id, "financialSnapshot.recordedAt": null },
      {
        $set: {
          financialSnapshot: {
            commissionRatePercent: breakdown.commissionRatePercent,
            commissionBasePaise: breakdown.commissionBasePaise,
            platformCommissionPaise: breakdown.platformCommissionPaise,
            theaterEarningsPaise: breakdown.theaterEarningsPaise,
            convenienceFeePaise: breakdown.convenienceFeePaise,
            customerPaidPaise: breakdown.customerPaidPaise,
            recordedAt: new Date(),
          },
        },
      }
    );
  }

  const paymentRef =
    booking.paymentDetails?.razorpay?.paymentId ||
    booking.paymentDetails?.transactionId ||
    booking.bookingReference;

  const isShowCompleted = show && show.status === "completed";
  const earningStatus = isShowCompleted
    ? "available_for_settlement"
    : "pending_show_completion";

  const baseMeta = {
    booking: booking._id,
    bookingReference: booking.bookingReference,
    paymentReference: paymentRef,
    show: showId,
    theater: theaterId,
    manager: managerId,
    commissionRatePercent: breakdown.commissionRatePercent,
    commissionBasePaise: breakdown.commissionBasePaise,
    referenceType: "booking",
    referenceId: booking._id,
    actorType: actor.actorType || "system",
    actorId: actor.actorId || booking.user || null,
  };

  const [collectionTx, commissionTx, theaterTx] = await Promise.all([
    createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "customer_collection",
      direction: "credit",
      amountPaise: breakdown.customerPaidPaise,
      status: "completed",
      idempotencyKey: `COL-${booking._id.toString()}`,
      description: `Customer payment collected for booking ${booking.bookingReference}`,
      metadata: {
        paymentMethod: booking.paymentDetails?.paymentMethod || "razorpay",
        convenienceFeePaise: breakdown.convenienceFeePaise,
      },
    }),
    createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "platform_commission",
      direction: "credit",
      amountPaise: breakdown.platformCommissionPaise,
      status: "completed",
      idempotencyKey: `COM-${booking._id.toString()}`,
      description: `GoldenFrames ${breakdown.commissionRatePercent}% commission for ${booking.bookingReference}`,
    }),
    createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "theater_earning",
      direction: "credit",
      amountPaise: breakdown.theaterEarningsPaise,
      status: earningStatus,
      idempotencyKey: `TH-${booking._id.toString()}`,
      description: `Theater earnings (90% of ticket net) for ${booking.bookingReference}`,
    }),
  ]);

  let couponExpenseTx = null;
  if (
    booking.coupon &&
    booking.coupon.couponId &&
    booking.coupon.fundingSource === "goldenframes"
  ) {
    const couponDiscountPaise =
      booking.coupon.appliedDiscountPaise ||
      toPaise(booking.coupon.appliedDiscount || 0);
    if (couponDiscountPaise > 0) {
      couponExpenseTx = await createLedgerEntryIdempotent({
        ...baseMeta,
        transactionType: "platform_discount_expense",
        direction: "debit",
        amountPaise: couponDiscountPaise,
        status: "completed",
        idempotencyKey: `COUPON-EXP-${booking._id.toString()}`,
        description: `GoldenFrames-funded coupon discount (${booking.coupon.code || "COUPON"}) for ${booking.bookingReference}`,
        metadata: {
          couponId: booking.coupon.couponId,
          couponCode: booking.coupon.code || null,
          fundingSource: booking.coupon.fundingSource,
        },
      });
    }
  }

  return {
    skipped: false,
    breakdown,
    transactions: { collectionTx, commissionTx, theaterTx, couponExpenseTx },
  };
}

/**
 * Transition pending theater earnings for a completed show to available_for_settlement.
 * Idempotent: skips cancelled or refunded bookings.
 */
async function releaseShowEarnings(showId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    return { releasedCount: 0 };
  }

  const eligibleBookings = await Booking.find({
    show: showId,
    bookingStatus: "confirmed",
    paymentStatus: "completed",
  })
    .select("_id")
    .lean();

  if (eligibleBookings.length === 0) {
    return { releasedCount: 0 };
  }

  const bookingIds = eligibleBookings.map((b) => b._id);

  const result = await FinancialTransaction.updateMany(
    {
      show: showId,
      booking: { $in: bookingIds },
      transactionType: "theater_earning",
      status: "pending_show_completion",
    },
    {
      $set: { status: "available_for_settlement" },
    }
  );

  return { releasedCount: result.modifiedCount || 0 };
}

/**
 * Mark past scheduled shows as completed and unlock their pending theater earnings.
 */
async function syncCompletedShowsAndReleaseEarnings() {
  const now = new Date();
  const scheduledShows = await Show.find({
    status: "scheduled",
    isDeleted: { $ne: true },
  })
    .select("_id showDate startTime endTime status isDeleted")
    .lean();

  let completedShowsCount = 0;
  let releasedEarningsCount = 0;

  for (const show of scheduledShows) {
    if (isShowExpired(show, now)) {
      const updated = await Show.findOneAndUpdate(
        { _id: show._id, status: "scheduled" },
        { $set: { status: "completed" } },
        { returnDocument: "after" }
      );
      if (updated) {
        completedShowsCount++;
        const rel = await releaseShowEarnings(show._id);
        releasedEarningsCount += rel.releasedCount;
      }
    }
  }

  // Also ensure any already-completed shows don't have leftover pending earnings
  const leftoverPendingShowIds = await FinancialTransaction.distinct("show", {
    transactionType: "theater_earning",
    status: "pending_show_completion",
  });

  if (leftoverPendingShowIds.length > 0) {
    const completedShows = await Show.find({
      _id: { $in: leftoverPendingShowIds },
      status: "completed",
    })
      .select("_id")
      .lean();

    for (const cs of completedShows) {
      const rel = await releaseShowEarnings(cs._id);
      releasedEarningsCount += rel.releasedCount;
    }
  }

  return { completedShowsCount, releasedEarningsCount };
}

/**
 * Record auditable refund & proportional commission/theater reversals when a booking is cancelled.
 * Handles pending earnings, available earnings, and already-settled earnings (negative adjustment).
 */
async function recordBookingRefundReversal({
  booking,
  refundAmountRupees,
  actor = {},
}) {
  if (!booking || !booking._id) return { skipped: true };

  const refundPaise = toPaise(refundAmountRupees);
  const theaterId = booking.theater?._id || booking.theater;
  const showId = booking.show?._id || booking.show;
  const theater = await Theater.findById(theaterId).select("managerId").lean();
  const managerId = theater ? theater.managerId : null;

  const breakdown = calculateCommissionBreakdown(booking);
  const originalEarning = await FinancialTransaction.findOne({
    booking: booking._id,
    transactionType: "theater_earning",
  });

  const baseMeta = {
    booking: booking._id,
    bookingReference: booking.bookingReference,
    paymentReference:
      booking.paymentDetails?.razorpay?.paymentId ||
      booking.paymentDetails?.transactionId ||
      booking.bookingReference,
    show: showId,
    theater: theaterId,
    manager: managerId,
    commissionRatePercent: breakdown.commissionRatePercent,
    commissionBasePaise: breakdown.commissionBasePaise,
    referenceType: "refund",
    referenceId: booking._id,
    actorType: actor.actorType || "user",
    actorId: actor.actorId || booking.user || null,
  };

  // 1. Customer refund ledger entry
  const refundTx = await createLedgerEntryIdempotent({
    ...baseMeta,
    transactionType: "customer_refund",
    direction: "debit",
    amountPaise: refundPaise,
    status: "completed",
    idempotencyKey: `REFCOL-${booking._id.toString()}`,
    description: `Refund issued for cancelled booking ${booking.bookingReference}`,
  });

  if (!originalEarning || refundPaise <= 0) {
    return { skipped: false, refundTx, theaterReversalTx: null, commissionReversalTx: null };
  }

  // Proportional reversal calculation
  const ratio =
    breakdown.commissionBasePaise > 0
      ? Math.min(1, refundPaise / breakdown.commissionBasePaise)
      : 0;
  const theaterReversalPaise = Math.round(originalEarning.amountPaise * ratio);
  const commissionReversalPaise = Math.min(
    breakdown.platformCommissionPaise,
    Math.max(0, refundPaise - theaterReversalPaise)
  );

  let theaterReversalTx = null;

  if (originalEarning.status === "settled") {
    // Case C: Already settled — NEVER erase completed settlement; create negative adjustment for future settlements
    theaterReversalTx = await createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "theater_adjustment",
      direction: "debit",
      amountPaise: theaterReversalPaise,
      status: "available_for_settlement",
      idempotencyKey: `ADJTH-${booking._id.toString()}`,
      description: `Post-settlement refund recovery adjustment for ${booking.bookingReference}`,
      metadata: {
        originalSettlementId: originalEarning.settlement,
        refundRatio: ratio,
      },
    });
  } else {
    // Case A / B: Pending or Available (not yet settled) — reverse directly
    await FinancialTransaction.updateOne(
      { _id: originalEarning._id, status: { $in: ["pending_show_completion", "available_for_settlement"] } },
      { $set: { status: "reversed" } }
    );

    theaterReversalTx = await createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "theater_earning_reversal",
      direction: "debit",
      amountPaise: theaterReversalPaise,
      status: "completed",
      idempotencyKey: `REVTH-${booking._id.toString()}`,
      description: `Theater earning reversed due to cancellation of ${booking.bookingReference}`,
      metadata: { refundRatio: ratio },
    });
  }

  let commissionReversalTx = null;
  if (commissionReversalPaise > 0) {
    commissionReversalTx = await createLedgerEntryIdempotent({
      ...baseMeta,
      transactionType: "commission_reversal",
      direction: "debit",
      amountPaise: commissionReversalPaise,
      status: "completed",
      idempotencyKey: `REVCOM-${booking._id.toString()}`,
      description: `Commission reversed for cancelled booking ${booking.bookingReference}`,
      metadata: { refundRatio: ratio },
    });
  }

  return {
    skipped: false,
    refundTx,
    theaterReversalTx,
    commissionReversalTx,
  };
}

/**
 * Resolve theater ObjectId filter from theaterId and/or managerId.
 * Returns null if neither filter is applied, or an array of matching ObjectIds.
 */
async function resolveTheaterIdsForFilters(filters = {}) {
  const { theaterId = "", managerId = "" } = filters;
  const hasTheater = Boolean(theaterId && mongoose.Types.ObjectId.isValid(theaterId));
  const hasManager = Boolean(managerId && mongoose.Types.ObjectId.isValid(managerId));

  if (!hasTheater && !hasManager) return null;

  const query = { isDeleted: { $ne: true } };
  if (hasTheater) query._id = new mongoose.Types.ObjectId(theaterId);
  if (hasManager) query.managerId = new mongoose.Types.ObjectId(managerId);

  const theaters = await Theater.find(query).select("_id").lean();
  return theaters.map((t) => t._id);
}

/**
 * Admin: Get platform-wide financial overview aggregated directly from the ledger.
 */
async function getAdminFinanceOverview(filters = {}) {
  await syncCompletedShowsAndReleaseEarnings();

  const match = {};
  const resolvedTheaterIds = await resolveTheaterIdsForFilters(filters);
  if (resolvedTheaterIds !== null) {
    match.theater =
      resolvedTheaterIds.length === 1
        ? resolvedTheaterIds[0]
        : { $in: resolvedTheaterIds };
  }
  if (filters.dateFrom || filters.dateTo) {
    match.createdAt = {};
    if (filters.dateFrom) match.createdAt.$gte = new Date(filters.dateFrom);
    if (filters.dateTo) {
      const end = new Date(filters.dateTo);
      end.setHours(23, 59, 59, 999);
      match.createdAt.$lte = end;
    }
  }

  const rows = await FinancialTransaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: { type: "$transactionType", status: "$status" },
        totalPaise: { $sum: "$amountPaise" },
      },
    },
  ]);

  let totalCollectionsPaise = 0;
  let totalCommissionPaise = 0;
  let commissionReversedPaise = 0;
  let pendingEarningsPaise = 0;
  let availableEarningsPaise = 0;
  let pendingAdjustmentsPaise = 0;
  let totalSettledPaise = 0;
  let totalRefundsPaise = 0;

  for (const r of rows) {
    const { type, status } = r._id;
    const amt = r.totalPaise || 0;

    if (type === "customer_collection" && status === "completed") {
      totalCollectionsPaise += amt;
    } else if (type === "platform_commission" && status === "completed") {
      totalCommissionPaise += amt;
    } else if (type === "commission_reversal" && status === "completed") {
      commissionReversedPaise += amt;
    } else if (type === "theater_earning" && status === "pending_show_completion") {
      pendingEarningsPaise += amt;
    } else if (type === "theater_earning" && status === "available_for_settlement") {
      availableEarningsPaise += amt;
    } else if (type === "theater_adjustment" && status === "available_for_settlement") {
      pendingAdjustmentsPaise += amt;
    } else if (type === "theater_settlement" && status === "completed") {
      totalSettledPaise += amt;
    } else if (type === "customer_refund" && status === "completed") {
      totalRefundsPaise += amt;
    }
  }

  const netCommissionPaise = Math.max(0, totalCommissionPaise - commissionReversedPaise);
  const netAvailablePaise = Math.max(0, availableEarningsPaise - pendingAdjustmentsPaise);

  return {
    totalCollectionsPaise,
    totalCommissionPaise: netCommissionPaise,
    pendingEarningsPaise,
    availableForSettlementPaise: netAvailablePaise,
    totalSettledPaise,
    totalRefundsPaise,
  };
}

/**
 * Admin: Theater-wise financial breakdown with search, filters, sorting, and pagination.
 */
async function getAdminTheaterEarnings(filters = {}) {
  await syncCompletedShowsAndReleaseEarnings();

  const {
    search = "",
    managerId = "",
    theaterId = "",
    dateFrom = "",
    dateTo = "",
    sort = "available_desc",
    page = 1,
    limit = 10,
  } = filters;

  const theaterQuery = { isDeleted: { $ne: true } };
  if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
    theaterQuery.managerId = new mongoose.Types.ObjectId(managerId);
  }
  if (theaterId && mongoose.Types.ObjectId.isValid(theaterId)) {
    theaterQuery._id = new mongoose.Types.ObjectId(theaterId);
  }

  const theaters = await Theater.find(theaterQuery)
    .populate("managerId", "name email")
    .select("name city managerId status isActive")
    .lean();

  const bookingMatch = {
    bookingStatus: { $in: ["confirmed", "cancelled"] },
    paymentStatus: { $in: ["completed", "refunded"] },
  };
  if (dateFrom || dateTo) {
    bookingMatch.createdAt = {};
    if (dateFrom) bookingMatch.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      bookingMatch.createdAt.$lte = end;
    }
  }

  const bookingAgg = await Booking.aggregate([
    { $match: bookingMatch },
    {
      $group: {
        _id: "$theater",
        totalBookings: { $sum: 1 },
        grossTicketRevenuePaise: {
          $sum: { $round: [{ $multiply: ["$subtotal", 100] }, 0] },
        },
        totalDiscountsPaise: {
          $sum: { $round: [{ $multiply: [{ $ifNull: ["$discount", 0] }, 0] }, 0] },
        },
      },
    },
  ]);

  const txMatch = {};
  if (dateFrom || dateTo) {
    txMatch.createdAt = bookingMatch.createdAt;
  }

  const txAgg = await FinancialTransaction.aggregate([
    { $match: txMatch },
    {
      $group: {
        _id: { theater: "$theater", type: "$transactionType", status: "$status" },
        totalPaise: { $sum: "$amountPaise" },
      },
    },
  ]);

  const bookingMap = new Map(bookingAgg.map((b) => [String(b._id), b]));
  const txMap = new Map();
  for (const row of txAgg) {
    const tid = String(row._id.theater);
    if (!txMap.has(tid)) txMap.set(tid, []);
    txMap.get(tid).push(row);
  }

  let rows = theaters.map((t) => {
    const tid = String(t._id);
    const bStats = bookingMap.get(tid) || {
      totalBookings: 0,
      grossTicketRevenuePaise: 0,
      totalDiscountsPaise: 0,
    };
    const txs = txMap.get(tid) || [];

    let commissionPaise = 0;
    let commissionRevPaise = 0;
    let theaterEarningsPaise = 0;
    let theaterRevPaise = 0;
    let pendingPaise = 0;
    let availablePaise = 0;
    let adjustmentPaise = 0;
    let settledPaise = 0;

    for (const tx of txs) {
      const { type, status } = tx._id;
      const amt = tx.totalPaise || 0;
      if (type === "platform_commission" && status === "completed") commissionPaise += amt;
      else if (type === "commission_reversal" && status === "completed") commissionRevPaise += amt;
      else if (type === "theater_earning") {
        if (status !== "reversed" && status !== "cancelled") theaterEarningsPaise += amt;
        if (status === "pending_show_completion") pendingPaise += amt;
        else if (status === "available_for_settlement") availablePaise += amt;
      } else if (type === "theater_earning_reversal" && status === "completed") {
        theaterRevPaise += amt;
      } else if (type === "theater_adjustment" && status === "available_for_settlement") {
        adjustmentPaise += amt;
      } else if (type === "theater_settlement" && status === "completed") {
        settledPaise += amt;
      }
    }

    const commissionBasePaise = Math.max(
      0,
      bStats.grossTicketRevenuePaise - bStats.totalDiscountsPaise
    );
    const netAvailablePaise = Math.max(0, availablePaise - adjustmentPaise);

    return {
      theaterId: t._id,
      theaterName: t.name,
      city: t.city,
      managerName: t.managerId ? t.managerId.name : "Unassigned",
      managerEmail: t.managerId ? t.managerId.email : "",
      totalBookings: bStats.totalBookings,
      grossTicketRevenuePaise: bStats.grossTicketRevenuePaise,
      discountsPaise: bStats.totalDiscountsPaise,
      commissionBasePaise,
      platformCommissionPaise: Math.max(0, commissionPaise - commissionRevPaise),
      theaterEarningsPaise: Math.max(0, theaterEarningsPaise - theaterRevPaise),
      pendingSettlementPaise: pendingPaise,
      availableForSettlementPaise: netAvailablePaise,
      alreadySettledPaise: settledPaise,
    };
  });

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.theaterName.toLowerCase().includes(q) ||
        r.managerName.toLowerCase().includes(q) ||
        (r.city || "").toLowerCase().includes(q)
    );
  }

  if (sort === "name_asc") {
    rows.sort((a, b) => a.theaterName.localeCompare(b.theaterName));
  } else if (sort === "earnings_desc") {
    rows.sort((a, b) => b.theaterEarningsPaise - a.theaterEarningsPaise);
  } else if (sort === "settled_desc") {
    rows.sort((a, b) => b.alreadySettledPaise - a.alreadySettledPaise);
  } else {
    rows.sort((a, b) => b.availableForSettlementPaise - a.availableForSettlementPaise);
  }

  const total = rows.length;
  const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
  const totalPages = Math.ceil(total / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));
  const paginated = rows.slice((parsedPage - 1) * parsedLimit, parsedPage * parsedLimit);

  return {
    theaters: paginated,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Admin: Preview eligible earnings and bookings before confirming a simulated settlement.
 */
async function getTheaterSettlementPreview(theaterId) {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    const err = new Error("Invalid theater ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  await syncCompletedShowsAndReleaseEarnings();

  const theater = await Theater.findById(theaterId)
    .populate("managerId", "name email")
    .select("name city managerId")
    .lean();

  if (!theater) {
    const err = new Error("Theater not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  const eligibleTransactions = await FinancialTransaction.find({
    theater: theater._id,
    transactionType: { $in: ["theater_earning", "theater_adjustment"] },
    status: "available_for_settlement",
  })
    .populate({
      path: "booking",
      select: "bookingReference subtotal discount totalAmount createdAt",
      populate: {
        path: "show",
        select: "showDate startTime movie",
        populate: { path: "movie", select: "title" },
      },
    })
    .sort({ createdAt: 1 })
    .lean();

  let grossEarningsPaise = 0;
  let adjustmentsDeductedPaise = 0;

  for (const tx of eligibleTransactions) {
    if (tx.transactionType === "theater_earning") grossEarningsPaise += tx.amountPaise;
    else if (tx.transactionType === "theater_adjustment") adjustmentsDeductedPaise += tx.amountPaise;
  }

  const netPayablePaise = Math.max(0, grossEarningsPaise - adjustmentsDeductedPaise);

  return {
    theater,
    eligibleTransactions,
    bookingCount: eligibleTransactions.filter((t) => t.transactionType === "theater_earning").length,
    grossEarningsPaise,
    adjustmentsDeductedPaise,
    netPayablePaise,
  };
}

/**
 * Admin: Process simulated theater settlement atomically and idempotently.
 */
async function processSimulatedSettlement({
  theaterId,
  adminId,
  idempotencyKey = null,
}) {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    const err = new Error("Invalid theater ID");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  if (idempotencyKey) {
    const existingSettlement = await TheaterSettlement.findOne({ idempotencyKey }).lean();
    if (existingSettlement) {
      return {
        success: true,
        alreadyProcessed: true,
        message: `Settlement ${existingSettlement.settlementReference} already processed`,
        settlement: existingSettlement,
      };
    }
  }

  const preview = await getTheaterSettlementPreview(theaterId);
  if (preview.eligibleTransactions.length === 0 || preview.netPayablePaise <= 0) {
    const err = new Error(
      "No available completed-show earnings eligible for settlement for this theater."
    );
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const settlementRef = generateSettlementReference();
  const finalIdempotencyKey =
    idempotencyKey || `STL-${theaterId}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

  const dates = preview.eligibleTransactions.map((t) => new Date(t.createdAt).getTime());
  const periodStart = new Date(Math.min(...dates));
  const periodEnd = new Date(Math.max(...dates));

  const settlement = await TheaterSettlement.create({
    settlementReference: settlementRef,
    theater: preview.theater._id,
    manager: preview.theater.managerId?._id || preview.theater.managerId,
    totalAmountPaise: preview.netPayablePaise,
    grossEarningsPaise: preview.grossEarningsPaise,
    adjustmentsDeductedPaise: preview.adjustmentsDeductedPaise,
    status: "completed",
    settlementMethod: "simulated",
    isSimulated: true,
    bookingCount: preview.bookingCount,
    periodStart,
    periodEnd,
    processedByAdmin: adminId || null,
    processedAt: new Date(),
    idempotencyKey: finalIdempotencyKey,
    description: `Simulated settlement for ${preview.theater.name} (${preview.bookingCount} bookings)`,
  });

  let actualGrossPaise = 0;
  let actualAdjPaise = 0;
  let settledBookingCount = 0;

  for (const tx of preview.eligibleTransactions) {
    // Atomic claim: prevents two concurrent admin clicks from settling the same earning twice
    const claimed = await FinancialTransaction.findOneAndUpdate(
      {
        _id: tx._id,
        theater: preview.theater._id,
        status: "available_for_settlement",
      },
      {
        $set: {
          status: "settled",
          settlement: settlement._id,
        },
      },
      { returnDocument: "after" }
    );

    if (!claimed) continue;

    try {
      await SettlementItem.create({
        settlement: settlement._id,
        financialTransaction: claimed._id,
        booking: claimed.booking || null,
        theater: preview.theater._id,
        itemType:
          claimed.transactionType === "theater_adjustment"
            ? "adjustment_recovery"
            : "earning",
        amountPaise:
          claimed.transactionType === "theater_adjustment"
            ? -claimed.amountPaise
            : claimed.amountPaise,
        status: "completed",
      });

      if (claimed.transactionType === "theater_earning") {
        actualGrossPaise += claimed.amountPaise;
        settledBookingCount++;
      } else {
        actualAdjPaise += claimed.amountPaise;
      }
    } catch (err) {
      if (err.code === 11000) continue;
      throw err;
    }
  }

  const actualNetPaise = Math.max(0, actualGrossPaise - actualAdjPaise);
  if (actualNetPaise <= 0) {
    await TheaterSettlement.deleteOne({ _id: settlement._id });
    const err = new Error("Earnings were already settled by a concurrent request.");
    err.statusCode = HTTP_STATUS.CONFLICT;
    throw err;
  }

  if (
    actualNetPaise !== settlement.totalAmountPaise ||
    settledBookingCount !== settlement.bookingCount
  ) {
    settlement.totalAmountPaise = actualNetPaise;
    settlement.grossEarningsPaise = actualGrossPaise;
    settlement.adjustmentsDeductedPaise = actualAdjPaise;
    settlement.bookingCount = settledBookingCount;
    await settlement.save();
  }

  await createLedgerEntryIdempotent({
    theater: preview.theater._id,
    manager: settlement.manager,
    transactionType: "theater_settlement",
    direction: "debit",
    amountPaise: actualNetPaise,
    status: "completed",
    settlement: settlement._id,
    referenceType: "settlement",
    referenceId: settlement._id,
    idempotencyKey: `STLTX-${settlement._id.toString()}`,
    description: `Simulated settlement ${settlement.settlementReference} processed`,
    actorType: "admin",
    actorId: adminId || null,
  });

  return {
    success: true,
    alreadyProcessed: false,
    message: `Simulated settlement ${settlement.settlementReference} (₹${(actualNetPaise / 100).toFixed(2)}) processed successfully.`,
    settlement,
  };
}

/**
 * Admin: Settlement history & reports.
 */
async function getAdminSettlementHistory(filters = {}) {
  const { managerId = "", theaterId = "", page = 1, limit = 15 } = filters;
  const query = {};
  if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
    query.manager = new mongoose.Types.ObjectId(managerId);
  }
  if (theaterId && mongoose.Types.ObjectId.isValid(theaterId)) {
    query.theater = new mongoose.Types.ObjectId(theaterId);
  }

  const total = await TheaterSettlement.countDocuments(query);
  const parsedLimit = Math.max(1, parseInt(limit, 10) || 15);
  const totalPages = Math.ceil(total / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const settlements = await TheaterSettlement.find(query)
    .populate("theater", "name city")
    .populate("manager", "name email")
    .sort({ processedAt: -1 })
    .skip((parsedPage - 1) * parsedLimit)
    .limit(parsedLimit)
    .lean();

  return {
    settlements,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Admin: Financial ledger & daily/monthly reconciliation reports.
 */
async function getAdminFinancialReports(filters = {}) {
  await syncCompletedShowsAndReleaseEarnings();

  const match = {};
  const resolvedTheaterIds = await resolveTheaterIdsForFilters(filters);
  if (resolvedTheaterIds !== null) {
    match.theater =
      resolvedTheaterIds.length === 1
        ? resolvedTheaterIds[0]
        : { $in: resolvedTheaterIds };
  }
  if (filters.dateFrom || filters.dateTo) {
    match.createdAt = {};
    if (filters.dateFrom) match.createdAt.$gte = new Date(filters.dateFrom);
    if (filters.dateTo) {
      const end = new Date(filters.dateTo);
      end.setHours(23, 59, 59, 999);
      match.createdAt.$lte = end;
    }
  }

  const [dailyCollections, monthlyCollections, recentTransactions] = await Promise.all([
    FinancialTransaction.aggregate([
      {
        $match: {
          ...match,
          transactionType: { $in: ["customer_collection", "platform_commission", "customer_refund"] },
          status: "completed",
        },
      },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Kolkata" } },
            type: "$transactionType",
          },
          totalPaise: { $sum: "$amountPaise" },
        },
      },
      { $sort: { "_id.day": -1 } },
      { $limit: 45 },
    ]),
    FinancialTransaction.aggregate([
      {
        $match: {
          ...match,
          transactionType: { $in: ["customer_collection", "platform_commission", "customer_refund"] },
          status: "completed",
        },
      },
      {
        $group: {
          _id: {
            month: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Kolkata" } },
            type: "$transactionType",
          },
          totalPaise: { $sum: "$amountPaise" },
        },
      },
      { $sort: { "_id.month": -1 } },
      { $limit: 24 },
    ]),
    FinancialTransaction.find(match)
      .populate("theater", "name")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  ]);

  return {
    dailyCollections,
    monthlyCollections,
    recentTransactions,
  };
}

/**
 * Theater Manager: Earnings overview, booking earnings history, and settlement history
 * strictly scoped to theaters owned by managerId.
 */
async function getManagerEarningsDashboard(managerId, filters = {}) {
  await syncCompletedShowsAndReleaseEarnings();

  const theaters = await Theater.find({
    managerId,
    isDeleted: { $ne: true },
  })
    .select("name city status isActive")
    .sort({ createdAt: -1 })
    .lean();

  const ownedTheaterIds = theaters.map((t) => t._id);
  const { theaterId = "", page = 1, limit = 10 } = filters;

  let activeTheaterIds = ownedTheaterIds;
  let selectedTheater = null;
  if (
    theaterId &&
    mongoose.Types.ObjectId.isValid(theaterId) &&
    ownedTheaterIds.some((id) => id.toString() === theaterId.toString())
  ) {
    selectedTheater = theaters.find((t) => t._id.toString() === theaterId.toString());
    activeTheaterIds = [selectedTheater._id];
  }

  if (activeTheaterIds.length === 0) {
    return {
      theaters,
      selectedTheater: null,
      overview: {
        totalTicketRevenuePaise: 0,
        totalDiscountsPaise: 0,
        platformCommissionPaise: 0,
        totalTheaterEarningsPaise: 0,
        pendingShowCompletionPaise: 0,
        availableForSettlementPaise: 0,
        totalSettledPaise: 0,
        refundDeductionsPaise: 0,
      },
      earningsHistory: [],
      settlementHistory: [],
      pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
    };
  }

  const [bookingStats, txAgg, earningDocsTotal, settlementHistory] = await Promise.all([
    Booking.aggregate([
      {
        $match: {
          theater: { $in: activeTheaterIds },
          bookingStatus: { $in: ["confirmed", "cancelled"] },
          paymentStatus: { $in: ["completed", "refunded"] },
        },
      },
      {
        $group: {
          _id: null,
          totalTicketRevenuePaise: { $sum: { $round: [{ $multiply: ["$subtotal", 100] }, 0] } },
          totalDiscountsPaise: { $sum: { $round: [{ $multiply: [{ $ifNull: ["$discount", 0] }, 0] }, 0] } },
        },
      },
    ]),
    FinancialTransaction.aggregate([
      { $match: { theater: { $in: activeTheaterIds } } },
      {
        $group: {
          _id: { type: "$transactionType", status: "$status" },
          totalPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    FinancialTransaction.countDocuments({
      theater: { $in: activeTheaterIds },
      transactionType: "theater_earning",
    }),
    TheaterSettlement.find({ theater: { $in: activeTheaterIds } })
      .populate("theater", "name city")
      .sort({ processedAt: -1 })
      .limit(25)
      .lean(),
  ]);

  let commissionPaise = 0;
  let commissionRevPaise = 0;
  let totalEarningsPaise = 0;
  let pendingPaise = 0;
  let availablePaise = 0;
  let adjustmentPaise = 0;
  let settledPaise = 0;
  let refundDeductionsPaise = 0;

  for (const r of txAgg) {
    const { type, status } = r._id;
    const amt = r.totalPaise || 0;
    if (type === "platform_commission" && status === "completed") commissionPaise += amt;
    else if (type === "commission_reversal" && status === "completed") commissionRevPaise += amt;
    else if (type === "theater_earning") {
      if (status !== "reversed" && status !== "cancelled") totalEarningsPaise += amt;
      if (status === "pending_show_completion") pendingPaise += amt;
      else if (status === "available_for_settlement") availablePaise += amt;
    } else if (type === "theater_earning_reversal" && status === "completed") {
      refundDeductionsPaise += amt;
    } else if (type === "theater_adjustment" && status === "available_for_settlement") {
      adjustmentPaise += amt;
      refundDeductionsPaise += amt;
    } else if (type === "theater_settlement" && status === "completed") {
      settledPaise += amt;
    }
  }

  const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
  const totalPages = Math.ceil(earningDocsTotal / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const earningsHistory = await FinancialTransaction.find({
    theater: { $in: activeTheaterIds },
    transactionType: "theater_earning",
  })
    .populate("theater", "name")
    .populate({
      path: "booking",
      select: "bookingReference subtotal discount totalAmount financialSnapshot",
    })
    .populate({
      path: "show",
      select: "showDate startTime movie",
      populate: { path: "movie", select: "title" },
    })
    .sort({ createdAt: -1 })
    .skip((parsedPage - 1) * parsedLimit)
    .limit(parsedLimit)
    .lean();

  const bStat = bookingStats[0] || { totalTicketRevenuePaise: 0, totalDiscountsPaise: 0 };

  return {
    theaters,
    selectedTheater,
    overview: {
      totalTicketRevenuePaise: bStat.totalTicketRevenuePaise,
      totalDiscountsPaise: bStat.totalDiscountsPaise,
      platformCommissionPaise: Math.max(0, commissionPaise - commissionRevPaise),
      totalTheaterEarningsPaise: totalEarningsPaise,
      pendingShowCompletionPaise: pendingPaise,
      availableForSettlementPaise: Math.max(0, availablePaise - adjustmentPaise),
      totalSettledPaise: settledPaise,
      refundDeductionsPaise,
    },
    earningsHistory,
    settlementHistory,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total: earningDocsTotal,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

module.exports = {
  PLATFORM_COMMISSION_RATE,
  toPaise,
  calculateCommissionBreakdown,
  recordBookingFinancials,
  releaseShowEarnings,
  syncCompletedShowsAndReleaseEarnings,
  recordBookingRefundReversal,
  getAdminFinanceOverview,
  getAdminTheaterEarnings,
  getTheaterSettlementPreview,
  processSimulatedSettlement,
  getAdminSettlementHistory,
  getAdminFinancialReports,
  getManagerEarningsDashboard,
};
