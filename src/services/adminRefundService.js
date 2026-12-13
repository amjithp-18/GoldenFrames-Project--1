const crypto = require("crypto");
const mongoose = require("mongoose");
const razorpay = require("../config/razorpay");
const Refund = require("../models/refund");
const Booking = require("../models/booking");
const Show = require("../models/show");
const ShowSeat = require("../models/showSeat");
const Theater = require("../models/theater");
const User = require("../models/user");
const Wallet = require("../models/wallet");
const WalletTransaction = require("../models/walletTransaction");
const walletService = require("./walletService");
const financeService = require("./financeService");
const ticketService = require("./ticketService");
const couponService = require("./couponService");
const emailServices = require("./emailServices");

const VALID_REFUND_STATUSES = new Set([
  "pending",
  "approved",
  "processing",
  "completed",
  "rejected",
  "failed",
]);

function toPaise(rupees) {
  return Math.max(0, Math.round(Number(rupees || 0) * 100));
}

function toRupees(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function generateRefundReference() {
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `RFD-${ts}-${rand}`;
}

/**
 * Compute server-side eligible refund amount according to GoldenFrames policy:
 * Ticket cost refunded (totalAmount - convenienceFee), capped at original amount paid.
 */
function calculateEligibleRefundPaise(booking) {
  const originalAmountPaise = toPaise(booking.totalAmount);
  const convFeePaise = toPaise(booking.convenienceFee || 0);
  const refundAmountPaise = Math.max(0, Math.min(originalAmountPaise, originalAmountPaise - convFeePaise));
  const refundPercentage =
    originalAmountPaise > 0
      ? Number(((refundAmountPaise / originalAmountPaise) * 100).toFixed(2))
      : 0;
  return { originalAmountPaise, refundAmountPaise, refundPercentage };
}

/**
 * Create a Refund record idempotently for a cancelled booking.
 */
async function ensureRefundRecordForCancelledBooking(
  booking,
  { status = "completed", refundMethod = "wallet", cancellationReason = "" } = {}
) {
  const existing = await Refund.findOne({ booking: booking._id });
  if (existing) return existing;

  const { originalAmountPaise, refundAmountPaise, refundPercentage } =
    calculateEligibleRefundPaise(booking);
  const payMethod = (booking.paymentDetails && booking.paymentDetails.paymentMethod) || "wallet";
  const rzpPayId = booking.paymentDetails?.razorpay?.paymentId || null;
  const walletContrib =
    typeof booking.paymentDetails?.walletContributionPaise === "number"
      ? booking.paymentDetails.walletContributionPaise
      : payMethod === "wallet"
      ? originalAmountPaise
      : 0;
  const rzpContrib =
    typeof booking.paymentDetails?.razorpayContributionPaise === "number"
      ? booking.paymentDetails.razorpayContributionPaise
      : payMethod !== "wallet"
      ? Math.max(0, originalAmountPaise - walletContrib)
      : 0;
  const reasonText =
    String(cancellationReason || "").trim() ||
    booking.cancellationReason ||
    "User requested cancellation";

  const timeline = [];
  if (booking.createdAt) {
    timeline.push({ event: "Booking created", timestamp: booking.createdAt });
  }
  if (booking.paymentDetails && booking.paymentDetails.paidAt) {
    timeline.push({ event: "Payment completed", timestamp: booking.paymentDetails.paidAt });
  }
  const reqAt = booking.cancelledAt || booking.updatedAt || new Date();
  timeline.push({
    event: "Cancellation initiated",
    timestamp: reqAt,
    note: reasonText,
  });
  timeline.push({
    event: "Refund eligibility calculated",
    timestamp: reqAt,
    note: `Eligible: ₹${toRupees(refundAmountPaise).toFixed(2)}`,
  });
  if (status === "completed") {
    timeline.push({ event: "Refund completed", timestamp: reqAt });
  }

  try {
    return await Refund.create({
      refundReference: generateRefundReference(),
      booking: booking._id,
      bookingReference: booking.bookingReference,
      customer: booking.user,
      theater: booking.theater,
      show: booking.show,
      originalAmountPaise,
      refundAmountPaise,
      refundPercentage,
      originalPaymentMethod: payMethod,
      refundMethod,
      razorpayPaymentId: rzpPayId,
      walletContributionPaise: walletContrib,
      razorpayContributionPaise: rzpContrib,
      refundTransactionId: status === "completed" ? `REFUND-${booking._id.toString()}` : null,
      cancellationReason: reasonText,
      status,
      requestedAt: reqAt,
      completedAt: status === "completed" ? reqAt : null,
      timeline,
    });
  } catch (err) {
    if (err.code === 11000) {
      return Refund.findOne({ booking: booking._id });
    }
    throw err;
  }
}

/**
 * Sync any historical cancelled+refunded bookings that don't yet have a Refund record.
 */
async function syncHistoricalCancelledBookings() {
  const existingBookingIds = await Refund.distinct("booking");
  const missing = await Booking.find({
    bookingStatus: "cancelled",
    paymentStatus: "refunded",
    _id: { $nin: existingBookingIds },
  })
    .select(
      "bookingReference user theater show totalAmount convenienceFee paymentDetails cancellationReason cancelledAt createdAt updatedAt"
    )
    .lean();

  for (const b of missing) {
    await ensureRefundRecordForCancelledBooking(b, {
      status: "completed",
      refundMethod: "wallet",
    });
  }
}

/**
 * Build MongoDB query for Admin Refund Management filters.
 */
async function buildRefundQuery(filters = {}) {
  const {
    search = "",
    status = "",
    paymentMethod = "",
    theaterId = "",
    dateFrom = "",
    dateTo = "",
  } = filters;

  const query = {};

  if (status && VALID_REFUND_STATUSES.has(status)) {
    query.status = status;
  }

  if (paymentMethod && String(paymentMethod).trim()) {
    query.originalPaymentMethod = String(paymentMethod).trim().toLowerCase();
  }

  if (theaterId && mongoose.Types.ObjectId.isValid(theaterId)) {
    query.theater = new mongoose.Types.ObjectId(theaterId);
  }

  if (dateFrom || dateTo) {
    query.requestedAt = {};
    if (dateFrom) {
      const from = new Date(`${dateFrom}T00:00:00+05:30`);
      if (!Number.isNaN(from.getTime())) query.requestedAt.$gte = from;
    }
    if (dateTo) {
      const to = new Date(`${dateTo}T23:59:59.999+05:30`);
      if (!Number.isNaN(to.getTime())) query.requestedAt.$lte = to;
    }
    if (Object.keys(query.requestedAt).length === 0) delete query.requestedAt;
  }

  const trimmedSearch = String(search || "").trim();
  if (trimmedSearch) {
    const rx = new RegExp(escapeRegex(trimmedSearch), "i");
    const matchedUsers = await User.find({
      $or: [{ name: rx }, { email: rx }],
    })
      .select("_id")
      .lean();

    const orClauses = [{ refundReference: rx }, { bookingReference: rx }];
    if (matchedUsers.length > 0) {
      orClauses.push({ customer: { $in: matchedUsers.map((u) => u._id) } });
    }
    query.$or = orClauses;
  }

  return query;
}

/**
 * Admin: Fetch summary cards, paginated refund list, and filter options.
 */
async function getAdminRefundsData(filters = {}) {
  await syncHistoricalCancelledBookings();

  const { sortBy = "requestedAt", sortOrder = "desc", page = 1, limit = 15 } = filters;
  const query = await buildRefundQuery(filters);

  const sortField = sortBy === "refundAmount" ? "refundAmountPaise" : "requestedAt";
  const sortDir = sortOrder === "asc" ? 1 : -1;
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));

  const [totalCount, summaryAgg] = await Promise.all([
    Refund.countDocuments(query),
    Refund.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalRequests: { $sum: 1 },
          pendingCount: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          approvedCount: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          completedCount: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          rejectedCount: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
          totalRefundedPaise: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, "$refundAmountPaise", 0] },
          },
        },
      },
    ]),
  ]);

  const totalPages = Math.ceil(totalCount / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const [refunds, theaters] = await Promise.all([
    Refund.find(query)
      .populate("customer", "name email phone")
      .populate("theater", "name city")
      .populate({
        path: "show",
        select: "showDate startTime movie",
        populate: { path: "movie", select: "title poster" },
      })
      .populate("booking", "createdAt bookingReference")
      .sort({ [sortField]: sortDir, _id: -1 })
      .skip((parsedPage - 1) * parsedLimit)
      .limit(parsedLimit)
      .lean(),
    Theater.find({ isDeleted: { $ne: true } }).select("name city").sort({ name: 1 }).lean(),
  ]);

  const summary = summaryAgg[0] || {
    totalRequests: 0,
    pendingCount: 0,
    approvedCount: 0,
    completedCount: 0,
    rejectedCount: 0,
    totalRefundedPaise: 0,
  };

  return {
    summary,
    refunds,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total: totalCount,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
    options: { theaters },
  };
}

/**
 * Admin: Get full refund details including customer, booking, payment, and timeline.
 */
async function getRefundDetails(refundId) {
  if (!refundId || !mongoose.Types.ObjectId.isValid(refundId)) {
    const err = new Error("Invalid refund ID.");
    err.statusCode = 400;
    throw err;
  }

  const refund = await Refund.findById(refundId)
    .populate("customer", "name email phone")
    .populate("theater", "name city address")
    .populate({
      path: "show",
      select: "showDate startTime endTime movie",
      populate: { path: "movie", select: "title poster language" },
    })
    .populate({
      path: "booking",
      populate: { path: "screen", select: "name screenType" },
    })
    .lean();

  if (!refund) {
    const err = new Error("Refund record not found.");
    err.statusCode = 404;
    throw err;
  }

  return refund;
}

/**
 * Admin: Approve a pending refund.
 */
async function approveRefund(refundId, adminId, remarks = "") {
  if (!refundId || !mongoose.Types.ObjectId.isValid(refundId)) {
    const err = new Error("Invalid refund ID.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const updated = await Refund.findOneAndUpdate(
    { _id: refundId, status: "pending" },
    {
      $set: {
        status: "approved",
        reviewedBy: adminId || null,
        reviewedAt: now,
        adminRemarks: String(remarks || "").trim(),
      },
      $push: {
        timeline: {
          event: "Refund approved by Admin",
          timestamp: now,
          note: String(remarks || "").trim(),
        },
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const existing = await Refund.findById(refundId).select("status").lean();
    if (!existing) {
      const err = new Error("Refund record not found.");
      err.statusCode = 404;
      throw err;
    }
    const err = new Error(`Cannot approve refund with status '${existing.status}'.`);
    err.statusCode = 409;
    throw err;
  }

  return updated;
}

/**
 * Admin: Reject a pending or approved refund with a mandatory reason.
 */
async function rejectRefund(refundId, adminId, rejectionReason = "") {
  if (!refundId || !mongoose.Types.ObjectId.isValid(refundId)) {
    const err = new Error("Invalid refund ID.");
    err.statusCode = 400;
    throw err;
  }

  const reason = String(rejectionReason || "").trim();
  if (!reason) {
    const err = new Error("Rejection reason is required.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const updated = await Refund.findOneAndUpdate(
    { _id: refundId, status: { $in: ["pending", "approved"] } },
    {
      $set: {
        status: "rejected",
        rejectionReason: reason,
        reviewedBy: adminId || null,
        reviewedAt: now,
      },
      $push: {
        timeline: {
          event: "Refund rejected by Admin",
          timestamp: now,
          note: reason,
        },
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const existing = await Refund.findById(refundId).select("status").lean();
    if (!existing) {
      const err = new Error("Refund record not found.");
      err.statusCode = 404;
      throw err;
    }
    const err = new Error(`Cannot reject refund with status '${existing.status}'.`);
    err.statusCode = 409;
    throw err;
  }

  // Non-blocking customer notification
  User.findById(updated.customer).select("name email").lean().then((cust) => {
    if (cust && cust.email) {
      emailServices.sendRefundStatusNotification({
        to: cust.email,
        customerName: cust.name,
        bookingReference: updated.bookingReference,
        refundReference: updated.refundReference,
        refundAmountRupees: toRupees(updated.refundAmountPaise),
        status: "rejected",
        refundMethod: updated.refundMethod,
        reason,
      });
    }
  }).catch(() => {});

  return updated;
}

/**
 * Admin: Process an approved refund (Wallet or Razorpay) + update FinancialTransaction ledger.
 * Atomic & idempotent: prevents duplicate processing.
 */
async function processRefund(refundId, adminId) {
  if (!refundId || !mongoose.Types.ObjectId.isValid(refundId)) {
    const err = new Error("Invalid refund ID.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const locked = await Refund.findOneAndUpdate(
    { _id: refundId, status: { $in: ["approved", "failed"] } },
    {
      $set: { status: "processing", processedBy: adminId || null, failureReason: "" },
      $push: { timeline: { event: "Refund processing started", timestamp: now } },
    },
    { returnDocument: "after" }
  );

  if (!locked) {
    const existing = await Refund.findById(refundId).select("status").lean();
    if (!existing) {
      const err = new Error("Refund record not found.");
      err.statusCode = 404;
      throw err;
    }
    const err = new Error(`Only approved or failed refunds can be processed (current status: '${existing.status}').`);
    err.statusCode = 409;
    throw err;
  }

  const booking = await Booking.findById(locked.booking);
  if (!booking) {
    await Refund.updateOne(
      { _id: locked._id },
      {
        $set: { status: "failed", failureReason: "Original booking not found." },
        $push: { timeline: { event: "Refund failed", timestamp: new Date(), note: "Original booking missing" } },
      }
    );
    const err = new Error("Original booking not found.");
    err.statusCode = 404;
    throw err;
  }

  // Recalculate server-side eligible refund amount
  const { refundAmountPaise } = calculateEligibleRefundPaise(booking);
  const safeRefundPaise = Math.min(refundAmountPaise, locked.originalAmountPaise);
  const refundAmountRupees = toRupees(safeRefundPaise);

  let rzpRefundId = null;
  let refundTxnId = null;
  let awaitingGatewayWebhook = false;

  const creditWalletIdempotent = async (creditPaise) => {
    if (creditPaise <= 0) return null;
    const userWallet = await walletService.getOrCreateWallet(locked.customer);
    const idempotencyKey = `REFUND-${booking._id.toString()}`;
    const existingTxn = await WalletTransaction.findOne({ idempotencyKey });
    if (!existingTxn) {
      const creditedWallet = await Wallet.findOneAndUpdate(
        { _id: userWallet._id, isActive: true },
        { $inc: { balancePaise: creditPaise } },
        { returnDocument: "after" }
      );
      if (!creditedWallet) {
        throw new Error("Customer wallet is inactive or unavailable.");
      }
      await WalletTransaction.create({
        wallet: userWallet._id,
        user: locked.customer,
        type: "credit",
        source: "refund",
        amountPaise: creditPaise,
        balanceAfterPaise: creditedWallet.balancePaise,
        status: "completed",
        referenceId: booking._id,
        idempotencyKey,
        description: `Refund for cancelled booking ${booking.bookingReference}`,
      });
    }
    return idempotencyKey;
  };

  try {
    const hasCombined =
      (locked.walletContributionPaise || 0) > 0 &&
      (locked.razorpayContributionPaise || 0) > 0 &&
      Boolean(locked.razorpayPaymentId);

    if (hasCombined) {
      const walletPart = Math.min(locked.walletContributionPaise, safeRefundPaise);
      const rzpPart = Math.max(0, safeRefundPaise - walletPart);
      const walletKey = await creditWalletIdempotent(walletPart);
      if (rzpPart > 0) {
        const rzpRes = await razorpay.payments.refund(locked.razorpayPaymentId, {
          amount: rzpPart,
          notes: {
            refundReference: locked.refundReference,
            bookingReference: locked.bookingReference,
          },
        });
        rzpRefundId = rzpRes.id;
        refundTxnId = rzpRes.id || walletKey;
        if (rzpRes.status && ["pending", "created"].includes(String(rzpRes.status).toLowerCase())) {
          awaitingGatewayWebhook = true;
        }
      } else {
        refundTxnId = walletKey;
      }
    } else if (locked.refundMethod === "razorpay" && locked.razorpayPaymentId) {
      const rzpRes = await razorpay.payments.refund(locked.razorpayPaymentId, {
        amount: safeRefundPaise,
        notes: {
          refundReference: locked.refundReference,
          bookingReference: locked.bookingReference,
        },
      });
      rzpRefundId = rzpRes.id;
      refundTxnId = rzpRes.id;
      if (rzpRes.status && ["pending", "created"].includes(String(rzpRes.status).toLowerCase())) {
        awaitingGatewayWebhook = true;
      }
    } else if (safeRefundPaise > 0) {
      refundTxnId = await creditWalletIdempotent(safeRefundPaise);
    }
  } catch (gatewayErr) {
    await Refund.updateOne(
      { _id: locked._id },
      {
        $set: {
          status: "failed",
          failureReason: gatewayErr.message || "Refund gateway error",
        },
        $push: {
          timeline: {
            event: "Refund failed",
            timestamp: new Date(),
            note: gatewayErr.message || "Gateway error",
          },
        },
      }
    );
    const err = new Error(gatewayErr.message || "Refund processing failed.");
    err.statusCode = 502;
    throw err;
  }

  if (awaitingGatewayWebhook) {
    return Refund.findByIdAndUpdate(
      locked._id,
      {
        $set: {
          status: "processing",
          refundAmountPaise: safeRefundPaise,
          razorpayRefundId: rzpRefundId,
          refundTransactionId: refundTxnId,
        },
        $push: {
          timeline: {
            event: "Razorpay refund initiated",
            timestamp: new Date(),
            note: `Awaiting Razorpay webhook confirmation (Refund ID: ${rzpRefundId})`,
          },
        },
      },
      { returnDocument: "after" }
    );
  }

  // Update booking status & financial ledger
  if (booking.bookingStatus !== "cancelled" || booking.paymentStatus !== "refunded") {
    booking.bookingStatus = "cancelled";
    booking.paymentStatus = "refunded";
    if (!booking.cancelledAt) booking.cancelledAt = new Date();
    await booking.save();
  }

  await financeService.recordBookingRefundReversal({
    booking,
    refundAmountRupees,
    actor: { actorType: "admin", actorId: adminId },
  });

  const completedAt = new Date();
  const completed = await Refund.findByIdAndUpdate(
    locked._id,
    {
      $set: {
        status: "completed",
        refundAmountPaise: safeRefundPaise,
        razorpayRefundId: rzpRefundId,
        refundTransactionId: refundTxnId,
        completedAt,
      },
      $push: {
        timeline: {
          event: "Refund completed",
          timestamp: completedAt,
          note: `Refunded ₹${refundAmountRupees.toFixed(2)}`,
        },
      },
    },
    { returnDocument: "after" }
  );

  // Non-blocking customer notification
  User.findById(completed.customer).select("name email").lean().then((cust) => {
    if (cust && cust.email) {
      emailServices.sendRefundStatusNotification({
        to: cust.email,
        customerName: cust.name,
        bookingReference: completed.bookingReference,
        refundReference: completed.refundReference,
        refundAmountRupees,
        status: "completed",
        refundMethod: completed.refundMethod,
      });
    }
  }).catch(() => {});

  if (completed.show) {
    refreshShowCancellationBatchStatus(completed.show).catch(() => {});
  }

  return completed;
}

/**
 * Recompute and persist aggregated batchStatus on Show.cancellationRequest.
 */
async function refreshShowCancellationBatchStatus(showId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) return null;
  const showObjectId = new mongoose.Types.ObjectId(showId);
  const groups = await Refund.aggregate([
    { $match: { show: showObjectId } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const counts = { pending: 0, approved: 0, processing: 0, completed: 0, rejected: 0, failed: 0 };
  for (const g of groups) {
    if (g._id && Object.prototype.hasOwnProperty.call(counts, g._id)) {
      counts[g._id] = g.count;
    }
  }

  let batchStatus = "completed";
  if (counts.failed > 0 && (counts.completed > 0 || counts.processing > 0)) {
    batchStatus = "partially_completed";
  } else if (counts.failed > 0) {
    batchStatus = "failed";
  } else if (counts.processing > 0 || counts.approved > 0 || counts.pending > 0) {
    batchStatus = "processing";
  }

  await Show.updateOne(
    { _id: showObjectId, "cancellationRequest.status": "approved" },
    { $set: { "cancellationRequest.batchStatus": batchStatus } }
  );

  return { batchStatus, counts };
}

/**
 * Admin: Fetch show cancellation requests with movie, theater, screen, manager, and refund progress.
 */
async function getShowCancellationRequests() {
  const shows = await Show.find({
    isDeleted: { $ne: true },
    "cancellationRequest.status": { $in: ["pending", "approved", "rejected"] },
  })
    .populate("movie", "title poster")
    .populate("theater", "name city")
    .populate("screen", "name")
    .populate("manager", "name email")
    .sort({ "cancellationRequest.requestedAt": -1, updatedAt: -1 })
    .lean();

  if (shows.length === 0) return [];

  const showIds = shows.map((s) => s._id);
  const [bookingCounts, refundGroups] = await Promise.all([
    Booking.aggregate([
      { $match: { show: { $in: showIds }, bookingStatus: { $in: ["pending", "confirmed", "cancelled"] } } },
      { $group: { _id: { show: "$show", status: "$bookingStatus" }, count: { $sum: 1 } } },
    ]),
    Refund.aggregate([
      { $match: { show: { $in: showIds } } },
      { $group: { _id: { show: "$show", status: "$status" }, count: { $sum: 1 } } },
    ]),
  ]);

  const results = shows.map((s) => {
    const sid = s._id.toString();
    const bStats = { pending: 0, confirmed: 0, cancelled: 0 };
    for (const row of bookingCounts) {
      if (row._id.show.toString() === sid) {
        bStats[row._id.status] = row.count;
      }
    }
    const rStats = { pending: 0, approved: 0, processing: 0, completed: 0, rejected: 0, failed: 0 };
    let totalRefunds = 0;
    for (const row of refundGroups) {
      if (row._id.show.toString() === sid) {
        rStats[row._id.status] = row.count;
        totalRefunds += row.count;
      }
    }
    const liveAffectedCount =
      s.cancellationRequest?.status === "pending"
        ? bStats.pending + bStats.confirmed
        : bStats.cancelled || s.cancellationRequest?.affectedBookingsCount || 0;

    return {
      ...s,
      affectedBookingsCount: liveAffectedCount,
      refundStats: { ...rStats, total: totalRefunds },
    };
  });

  // Sort pending requests first
  results.sort((a, b) => {
    const ap = a.cancellationRequest?.status === "pending" ? 0 : 1;
    const bp = b.cancellationRequest?.status === "pending" ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return new Date(b.cancellationRequest?.requestedAt || 0) - new Date(a.cancellationRequest?.requestedAt || 0);
  });

  return results;
}

/**
 * Admin: Approve a show cancellation request once -> cancel show, release unpaid holds,
 * generate individual refund records for paid bookings, and automatically process them.
 */
async function approveShowCancellationRequest(showId, adminId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const err = new Error("Invalid show ID.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const lockedShow = await Show.findOneAndUpdate(
    {
      _id: showId,
      status: "cancellation_pending",
      "cancellationRequest.status": "pending",
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: now,
        "cancellationRequest.status": "approved",
        "cancellationRequest.reviewedBy": adminId || null,
        "cancellationRequest.reviewedAt": now,
        "cancellationRequest.batchStatus": "processing",
      },
    },
    { returnDocument: "after" }
  )
    .populate("movie", "title")
    .populate("theater", "name")
    .populate("screen", "name");

  if (!lockedShow) {
    const existing = await Show.findById(showId).select("status cancellationRequest").lean();
    if (!existing) {
      const err = new Error("Show not found.");
      err.statusCode = 404;
      throw err;
    }
    const err = new Error(
      `Show cancellation request is not pending (show status: '${existing.status}', request: '${existing.cancellationRequest?.status || "none"}').`
    );
    err.statusCode = 409;
    throw err;
  }

  const reason =
    lockedShow.cancellationRequest?.reason ||
    lockedShow.cancellationReason ||
    "Show cancelled by theater";

  await ticketService.invalidateTicketsForShow(lockedShow._id, "cancelled");

  await ShowSeat.updateMany(
    { show: lockedShow._id, status: { $in: ["held", "booked"] } },
    {
      $set: {
        status: "available",
        holdToken: null,
        holdExpiresAt: null,
        booking: null,
        customer: null,
      },
    }
  );

  const affectedBookings = await Booking.find({
    show: lockedShow._id,
    bookingStatus: { $in: ["pending", "confirmed"] },
  }).populate("user", "name email");

  let unpaidCancelled = 0;
  let refundsGenerated = 0;
  let refundsCompleted = 0;
  let refundsProcessing = 0;
  let refundsFailed = 0;

  for (const booking of affectedBookings) {
    if (booking.bookingStatus === "pending" || booking.paymentStatus !== "completed") {
      const updatedUnpaid = await Booking.findOneAndUpdate(
        { _id: booking._id, bookingStatus: { $in: ["pending", "confirmed"] } },
        {
          $set: {
            bookingStatus: "cancelled",
            paymentStatus: booking.paymentStatus === "pending" ? "failed" : booking.paymentStatus,
            holdToken: null,
            holdExpiresAt: null,
            cancelledAt: now,
            cancellationReason: reason,
          },
        },
        { returnDocument: "after" }
      );
      await couponService.releaseCouponReservationForBooking(booking._id, "cancelled");
      if (updatedUnpaid) unpaidCancelled++;

      if (updatedUnpaid && booking.user?.email) {
        emailServices.sendShowCancellationNotification({
          to: booking.user.email,
          customerName: booking.user.name,
          movieTitle: lockedShow.movie?.title,
          theaterName: lockedShow.theater?.name,
          screenName: lockedShow.screen?.name,
          showDate: lockedShow.showDate,
          startTime: lockedShow.startTime,
          bookingReference: booking.bookingReference,
          cancellationReason: reason,
        });
      }
      continue;
    }

    // Paid & confirmed booking -> cancel booking & create approved refund -> auto-process
    const updatedPaid = await Booking.findOneAndUpdate(
      { _id: booking._id, bookingStatus: "confirmed" },
      {
        $set: {
          bookingStatus: "cancelled",
          cancelledAt: now,
          cancellationReason: reason,
        },
      },
      { returnDocument: "after" }
    );

    const payMethod = booking.paymentDetails?.paymentMethod || "wallet";
    const rzpPayId = booking.paymentDetails?.razorpay?.paymentId || null;
    const refundMethod = payMethod === "wallet" ? "wallet" : rzpPayId ? "razorpay" : "wallet";

    const refundDoc = await ensureRefundRecordForCancelledBooking(updatedPaid || booking, {
      status: "approved",
      refundMethod,
      cancellationReason: reason,
    });
    refundsGenerated++;

    let finalRefundStatus = refundDoc.status;
    if (refundDoc.status === "approved") {
      try {
        const processed = await processRefund(refundDoc._id, adminId);
        finalRefundStatus = processed.status;
      } catch (_) {
        finalRefundStatus = "failed";
      }
    }

    if (finalRefundStatus === "completed") refundsCompleted++;
    else if (finalRefundStatus === "processing") refundsProcessing++;
    else if (finalRefundStatus === "failed") refundsFailed++;

    if (updatedPaid && booking.user?.email) {
      emailServices.sendShowCancellationNotification({
        to: booking.user.email,
        customerName: booking.user.name,
        movieTitle: lockedShow.movie?.title,
        theaterName: lockedShow.theater?.name,
        screenName: lockedShow.screen?.name,
        showDate: lockedShow.showDate,
        startTime: lockedShow.startTime,
        bookingReference: booking.bookingReference,
        cancellationReason: reason,
        refundReference: refundDoc.refundReference,
        refundAmountRupees: toRupees(refundDoc.refundAmountPaise),
        refundStatus: finalRefundStatus,
      });
    }
  }

  const batchResult = await refreshShowCancellationBatchStatus(lockedShow._id);

  return {
    show: lockedShow,
    batchStatus: batchResult?.batchStatus || "completed",
    stats: {
      totalAffectedBookings: affectedBookings.length,
      unpaidCancelled,
      refundsGenerated,
      refundsCompleted,
      refundsProcessing,
      refundsFailed,
    },
  };
}

/**
 * Admin: Reject a pending show cancellation request -> restore show to scheduled.
 */
async function rejectShowCancellationRequest(showId, adminId, rejectionReason = "") {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const err = new Error("Invalid show ID.");
    err.statusCode = 400;
    throw err;
  }

  const reason = String(rejectionReason || "").trim().slice(0, 300);
  if (!reason) {
    const err = new Error("Rejection reason is required.");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  const updated = await Show.findOneAndUpdate(
    {
      _id: showId,
      status: "cancellation_pending",
      "cancellationRequest.status": "pending",
    },
    {
      $set: {
        status: "scheduled",
        cancellationReason: "",
        "cancellationRequest.status": "rejected",
        "cancellationRequest.reviewedBy": adminId || null,
        "cancellationRequest.reviewedAt": now,
        "cancellationRequest.rejectionReason": reason,
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    const existing = await Show.findById(showId).select("status cancellationRequest").lean();
    if (!existing) {
      const err = new Error("Show not found.");
      err.statusCode = 404;
      throw err;
    }
    const err = new Error("Only pending show cancellation requests can be rejected.");
    err.statusCode = 409;
    throw err;
  }

  return updated;
}

/**
 * Admin: Retry ONLY failed refunds for a cancelled show.
 */
async function retryFailedShowRefunds(showId, adminId) {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    const err = new Error("Invalid show ID.");
    err.statusCode = 400;
    throw err;
  }

  const failedRefunds = await Refund.find({ show: showId, status: "failed" });
  if (failedRefunds.length === 0) {
    const batchResult = await refreshShowCancellationBatchStatus(showId);
    return { retried: 0, completed: 0, processing: 0, failed: 0, batchStatus: batchResult?.batchStatus || "completed" };
  }

  let completed = 0;
  let processing = 0;
  let failed = 0;

  for (const r of failedRefunds) {
    try {
      const res = await processRefund(r._id, adminId);
      if (res.status === "completed") completed++;
      else if (res.status === "processing") processing++;
    } catch (_) {
      failed++;
    }
  }

  const batchResult = await refreshShowCancellationBatchStatus(showId);
  return {
    retried: failedRefunds.length,
    completed,
    processing,
    failed,
    batchStatus: batchResult?.batchStatus || "partially_completed",
  };
}

/**
 * Handle Razorpay refund webhooks (refund.processed / refund.failed).
 */
async function handleRazorpayRefundWebhook(rawBody, signature) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (webhookSecret && signature) {
    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");
    const a = Buffer.from(expected, "utf-8");
    const b = Buffer.from(String(signature), "utf-8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      const err = new Error("Invalid webhook signature.");
      err.statusCode = 400;
      throw err;
    }
  }

  const payload =
    typeof rawBody === "string" || Buffer.isBuffer(rawBody)
      ? JSON.parse(rawBody.toString("utf8"))
      : rawBody;
  const event = payload?.event;
  const refundEntity = payload?.payload?.refund?.entity;
  if (!refundEntity?.id) return { received: true, event };

  const refundDoc = await Refund.findOne({ razorpayRefundId: refundEntity.id });
  if (!refundDoc) return { received: true, event, matched: false };

  if (event === "refund.processed" && refundDoc.status !== "completed") {
    const booking = await Booking.findById(refundDoc.booking);
    if (booking) {
      if (booking.bookingStatus !== "cancelled" || booking.paymentStatus !== "refunded") {
        booking.bookingStatus = "cancelled";
        booking.paymentStatus = "refunded";
        if (!booking.cancelledAt) booking.cancelledAt = new Date();
        await booking.save();
      }
      await financeService.recordBookingRefundReversal({
        booking,
        refundAmountRupees: toRupees(refundDoc.refundAmountPaise),
        actor: { actorType: "system", actorId: null },
      });
    }
    const completedAt = new Date();
    await Refund.updateOne(
      { _id: refundDoc._id, status: { $ne: "completed" } },
      {
        $set: { status: "completed", completedAt },
        $push: {
          timeline: {
            event: "Refund completed",
            timestamp: completedAt,
            note: `Confirmed via Razorpay webhook (${refundEntity.id})`,
          },
        },
      }
    );
    if (refundDoc.show) await refreshShowCancellationBatchStatus(refundDoc.show);
  } else if (event === "refund.failed" && refundDoc.status === "processing") {
    await Refund.updateOne(
      { _id: refundDoc._id, status: "processing" },
      {
        $set: {
          status: "failed",
          failureReason: refundEntity.error_description || "Razorpay refund failed",
        },
        $push: {
          timeline: {
            event: "Refund failed",
            timestamp: new Date(),
            note: refundEntity.error_description || "Gateway failure webhook",
          },
        },
      }
    );
    if (refundDoc.show) await refreshShowCancellationBatchStatus(refundDoc.show);
  }

  return { received: true, event, matched: true, refundId: refundDoc._id };
}

module.exports = {
  ensureRefundRecordForCancelledBooking,
  syncHistoricalCancelledBookings,
  getAdminRefundsData,
  getRefundDetails,
  approveRefund,
  rejectRefund,
  processRefund,
  handleRazorpayRefundWebhook,
  getShowCancellationRequests,
  approveShowCancellationRequest,
  rejectShowCancellationRequest,
  retryFailedShowRefunds,
  refreshShowCancellationBatchStatus,
  calculateEligibleRefundPaise,
};
