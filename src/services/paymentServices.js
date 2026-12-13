const mongoose = require("mongoose");
const crypto = require("crypto");
const razorpay = require("../config/razorpay");
const { getRazorpayKeyId, getRazorpayKeySecret } = require("../config/razorpay");
const Booking = require("../models/booking");
const Show = require("../models/show");
const ShowSeat = require("../models/showSeat");
const Offer = require("../models/offer");
const Wallet = require("../models/wallet");
const WalletTransaction = require("../models/walletTransaction");
const walletService = require("./walletService");
const ticketService = require("./ticketService");
const financeService = require("./financeService");
const couponService = require("./couponService");

/**
 * Normalizes user ID to handle different session/JWT formats.
 */
function normalizeUserId(userId) {
  if (!userId) return null;
  if (typeof userId === "object" && userId._id) return userId._id.toString();
  if (typeof userId === "object" && userId.id) return userId.id.toString();
  return userId.toString();
}



const createRazorpayOrder = async (bookingId, userId) => {
  const normUserId = normalizeUserId(userId);
  if (!normUserId) {
    const err = new Error("User authentication required");
    err.statusCode = 401;
    throw err;
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user: normUserId,
  });

  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    throw err;
  }

  if (
    booking.bookingStatus !== "pending" ||
    booking.paymentStatus !== "pending"
  ) {
    const err = new Error("This booking is not available for payment");
    err.statusCode = 400;
    throw err;
  }

  const showDoc = await Show.findById(booking.show).select("status").lean();
  if (!showDoc || showDoc.status !== "scheduled") {
    const err = new Error("Show is cancelled or pending cancellation. Payment cannot be initiated.");
    err.statusCode = 409;
    throw err;
  }

  if (!booking.holdExpiresAt || new Date(booking.holdExpiresAt) <= new Date()) {
    booking.bookingStatus = "expired";
    booking.paymentStatus = "failed";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "expired");
    const err = new Error("Seat hold has expired. Please select your seats again.");
    err.statusCode = 409;
    throw err;
  }

  const heldSeatsCount = await ShowSeat.countDocuments({
    show: booking.show,
    holdToken: booking.holdToken,
    status: "held",
  });

  if (heldSeatsCount !== booking.seatCount) {
    const err = new Error("Some selected seats are no longer held. Please restart seat selection.");
    err.statusCode = 409;
    throw err;
  }

  // 5. Calculate amount in smallest currency unit (paise)
  const amount = Math.round(booking.totalAmount * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    const err = new Error("Invalid booking amount");
    err.statusCode = 400;
    throw err;
  }

  const keyId = getRazorpayKeyId();

  // 5b. Reserve coupon campaign budget atomically before Razorpay order creation
  if (booking.coupon && booking.coupon.couponId) {
    await couponService.reserveCouponBudgetForBooking(booking, normUserId);
  }

  // 6. Reuse existing Razorpay order if already generated and unchanged
  if (booking.paymentDetails?.razorpay?.orderId) {
    return {
      keyId,
      orderId: booking.paymentDetails.razorpay.orderId,
      amount,
      currency: "INR",
      bookingReference: booking.bookingReference,
    };
  }

  // 7. Create a new Razorpay order
  let order;
  try {
    order = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: booking.bookingReference,
      notes: {
        bookingId: booking._id.toString(),
        bookingReference: booking.bookingReference,
        userId: normUserId,
      },
    });
  } catch (razorpayErr) {
    await couponService.releaseCouponReservationForBooking(booking._id, "failed");
    throw razorpayErr;
  }

  if (!booking.paymentDetails) {
    booking.paymentDetails = {};
  }
  if (!booking.paymentDetails.razorpay) {
    booking.paymentDetails.razorpay = {};
  }
  booking.paymentDetails.razorpay.orderId = order.id;

  await booking.save();

  // 9. Return payment details to frontend (NEVER expose key_secret)
  return {
    keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    bookingReference: booking.bookingReference,
  };
};


const verifyRazorpayPayment = async (
  { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature },
  userId
) => {
  if (!bookingId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    const err = new Error("Missing required payment verification parameters");
    err.statusCode = 400;
    throw err;
  }

  const normUserId = normalizeUserId(userId);
  if (!normUserId) {
    const err = new Error("User authentication required");
    err.statusCode = 401;
    throw err;
  }

  // 1. Verify Cryptographic Signature using timing-safe comparison
  const secret = getRazorpayKeySecret();
  if (!secret) {
    const err = new Error("Razorpay secret not configured on server");
    err.statusCode = 500;
    throw err;
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  const expectedBuffer = Buffer.from(expectedSignature, "utf-8");
  const providedBuffer = Buffer.from(razorpay_signature, "utf-8");

  const isValidSignature =
    expectedBuffer.length === providedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, providedBuffer);

  if (!isValidSignature) {
    const err = new Error("Invalid payment signature. Payment verification failed.");
    err.statusCode = 400;
    throw err;
  }

  // 2. Fetch booking
  const booking = await Booking.findOne({
    _id: bookingId,
    user: normUserId,
  });

  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    throw err;
  }

  // 3. Idempotency Check: if already confirmed with this payment, return success immediately
  if (
    booking.bookingStatus === "confirmed" &&
    booking.paymentStatus === "completed"
  ) {
    const tickets = await ticketService.generateTicketsForBooking(booking);
    await couponService.consumeCouponRedemptionForBooking(booking);
    await financeService.recordBookingFinancials(booking, { actorType: "user", actorId: normUserId });
    return {
      success: true,
      alreadyConfirmed: true,
      message: "Booking is already confirmed",
      booking,
      tickets,
    };
  }

  if (booking.bookingStatus !== "pending") {
    const err = new Error(`Cannot finalize booking with status '${booking.bookingStatus}'`);
    err.statusCode = 400;
    throw err;
  }

  if (
    booking.paymentDetails?.razorpay?.orderId &&
    booking.paymentDetails.razorpay.orderId !== razorpay_order_id
  ) {
    const err = new Error("Razorpay order ID mismatch");
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  if (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now) {
    booking.bookingStatus = "expired";
    booking.paymentStatus = "failed";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "expired");

    const err = new Error("Seat hold expired before payment was verified. Seats have been released.");
    err.statusCode = 409;
    throw err;
  }

  // 6. Revalidate promotional offer status if applied
  if (booking.offer && booking.offer.offerId) {
    const appliedOffer = await Offer.findById(booking.offer.offerId);
    if (
      !appliedOffer ||
      appliedOffer.status !== "active" ||
      (appliedOffer.expiryDate && new Date(appliedOffer.expiryDate) < now)
    ) {
      const err = new Error("The promotional offer applied to this booking has expired.");
      err.statusCode = 409;
      throw err;
    }
  }

  // 7. Atomic transition of ShowSeat records from "held" to "booked"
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
        customer: normUserId,
      },
    }
  );

  if (seatUpdateResult.matchedCount !== booking.seatCount) {
    booking.paymentStatus = "failed";
    booking.bookingStatus = "cancelled";
    booking.cancellationReason = "Seat hold was partially or fully lost during payment confirmation";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "failed");

    const err = new Error("Seat reservation could not be finalized. Your payment will be refunded.");
    err.statusCode = 409;
    throw err;
  }

  booking.bookingStatus = "confirmed";
  booking.paymentStatus = "completed";
  booking.holdToken = null;
  booking.holdExpiresAt = null;

  if (!booking.paymentDetails) {
    booking.paymentDetails = {};
  }
  booking.paymentDetails.paymentMethod = "card";
  booking.paymentDetails.transactionId = razorpay_payment_id;
  booking.paymentDetails.paidAt = now;
  booking.paymentDetails.razorpay = {
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
  };

  await booking.save();

  const tickets = await ticketService.generateTicketsForBooking(booking);
  await couponService.consumeCouponRedemptionForBooking(booking);
  await financeService.recordBookingFinancials(booking, { actorType: "user", actorId: normUserId });

  return {
    success: true,
    alreadyConfirmed: false,
    message: "Payment successfully verified and booking confirmed",
    booking,
    tickets,
  };
};

/**
 * Pays for an active pending booking using the user's GoldenFrames Wallet.
 * Atomically deducts wallet balance, converts held seats to booked, records
 * the wallet debit transaction, generates tickets, and logs financials.
 */
const payBookingWithWallet = async (bookingId, userId) => {
  const normUserId = normalizeUserId(userId);
  if (!normUserId) {
    const err = new Error("User authentication required");
    err.statusCode = 401;
    throw err;
  }

  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const err = new Error("Invalid booking ID");
    err.statusCode = 400;
    throw err;
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user: normUserId,
  });

  if (!booking) {
    const err = new Error("Booking not found");
    err.statusCode = 404;
    throw err;
  }

  // Idempotency: already confirmed & paid
  if (
    booking.bookingStatus === "confirmed" &&
    booking.paymentStatus === "completed"
  ) {
    const tickets = await ticketService.generateTicketsForBooking(booking);
    await couponService.consumeCouponRedemptionForBooking(booking);
    await financeService.recordBookingFinancials(booking, {
      actorType: "user",
      actorId: normUserId,
    });
    return {
      success: true,
      alreadyConfirmed: true,
      message: "Booking is already confirmed",
      booking,
      tickets,
    };
  }

  if (
    booking.bookingStatus !== "pending" ||
    booking.paymentStatus !== "pending"
  ) {
    const err = new Error("This booking is not available for payment");
    err.statusCode = 400;
    throw err;
  }

  const showDoc = await Show.findById(booking.show).select("status").lean();
  if (!showDoc || showDoc.status !== "scheduled") {
    const err = new Error("Show is cancelled or pending cancellation. Payment cannot be initiated.");
    err.statusCode = 409;
    throw err;
  }

  const now = new Date();
  if (!booking.holdExpiresAt || new Date(booking.holdExpiresAt) <= now) {
    booking.bookingStatus = "expired";
    booking.paymentStatus = "failed";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "expired");
    const err = new Error("Seat hold has expired. Please select your seats again.");
    err.statusCode = 409;
    throw err;
  }

  const heldSeatsCount = await ShowSeat.countDocuments({
    show: booking.show,
    holdToken: booking.holdToken,
    status: "held",
  });

  if (heldSeatsCount !== booking.seatCount) {
    const err = new Error("Some selected seats are no longer held. Please restart seat selection.");
    err.statusCode = 409;
    throw err;
  }

  // Revalidate promotional offer status if applied
  if (booking.offer && booking.offer.offerId) {
    const appliedOffer = await Offer.findById(booking.offer.offerId);
    if (
      !appliedOffer ||
      appliedOffer.status !== "active" ||
      (appliedOffer.expiryDate && new Date(appliedOffer.expiryDate) < now)
    ) {
      const err = new Error("The promotional offer applied to this booking has expired.");
      err.statusCode = 409;
      throw err;
    }
  }

  const amountPaise = Math.round(Number(booking.totalAmount) * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    const err = new Error("Invalid booking amount");
    err.statusCode = 400;
    throw err;
  }

  const wallet = await walletService.getOrCreateWallet(normUserId);
  if (!wallet.isActive) {
    const err = new Error("Your GoldenFrames Wallet is currently inactive.");
    err.statusCode = 400;
    throw err;
  }

  // Reserve coupon campaign budget atomically before debiting wallet
  let reservedCoupon = false;
  if (booking.coupon && booking.coupon.couponId) {
    await couponService.reserveCouponBudgetForBooking(booking, normUserId);
    reservedCoupon = true;
  }

  // Atomic conditional debit: only succeeds if balancePaise >= amountPaise
  const updatedWallet = await Wallet.findOneAndUpdate(
    {
      _id: wallet._id,
      user: normUserId,
      isActive: true,
      balancePaise: { $gte: amountPaise },
    },
    { $inc: { balancePaise: -amountPaise } },
    { returnDocument: "after" }
  );

  if (!updatedWallet) {
    if (reservedCoupon) {
      await couponService.releaseCouponReservationForBooking(booking._id, "failed");
    }
    const err = new Error(
      "Insufficient GoldenFrames Wallet balance. Please top up your wallet or pay via Razorpay."
    );
    err.statusCode = 400;
    throw err;
  }

  // Atomic transition of ShowSeat records from "held" to "booked"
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
        customer: normUserId,
      },
    }
  );

  if (seatUpdateResult.matchedCount !== booking.seatCount) {
    // Compensating rollback: restore deducted wallet balance immediately
    await Wallet.findOneAndUpdate(
      { _id: wallet._id },
      { $inc: { balancePaise: amountPaise } }
    );

    booking.paymentStatus = "failed";
    booking.bookingStatus = "cancelled";
    booking.cancellationReason =
      "Seat hold was partially or fully lost during wallet payment confirmation";
    await booking.save();
    await couponService.releaseCouponReservationForBooking(booking._id, "failed");

    const err = new Error(
      "Seat reservation could not be finalized. Your wallet balance has been restored."
    );
    err.statusCode = 409;
    throw err;
  }

  const debitIdempotencyKey = `booking_wallet_debit_${booking._id}`;
  let walletTxn = await WalletTransaction.findOne({
    idempotencyKey: debitIdempotencyKey,
  });

  if (!walletTxn) {
    walletTxn = await WalletTransaction.create({
      wallet: updatedWallet._id,
      user: normUserId,
      type: "debit",
      source: "booking",
      amountPaise,
      balanceAfterPaise: updatedWallet.balancePaise,
      status: "completed",
      referenceId: booking._id,
      idempotencyKey: debitIdempotencyKey,
      description: `Ticket Booking #${booking.bookingReference}`,
    });
  }

  booking.bookingStatus = "confirmed";
  booking.paymentStatus = "completed";
  booking.holdToken = null;
  booking.holdExpiresAt = null;

  if (!booking.paymentDetails) {
    booking.paymentDetails = {};
  }
  booking.paymentDetails.paymentMethod = "wallet";
  booking.paymentDetails.transactionId = walletTxn._id.toString();
  booking.paymentDetails.paidAt = now;

  await booking.save();

  const tickets = await ticketService.generateTicketsForBooking(booking);
  await couponService.consumeCouponRedemptionForBooking(booking);
  await financeService.recordBookingFinancials(booking, {
    actorType: "user",
    actorId: normUserId,
  });

  return {
    success: true,
    alreadyConfirmed: false,
    message: "Wallet payment successful and booking confirmed",
    booking,
    tickets,
    walletBalancePaise: updatedWallet.balancePaise,
    walletBalanceRupees: updatedWallet.balancePaise / 100,
  };
};

module.exports = {
  createRazorpayOrder,
  verifyRazorpayPayment,
  payBookingWithWallet,
};
