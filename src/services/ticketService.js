const crypto = require("crypto");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Ticket = require("../models/ticket");
const Booking = require("../models/booking");

/**
 * Hash a raw token using SHA-256 hex digest.
 */
function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

/**
 * Generate a unique human-readable ticket code (not used for auth).
 */
function generateTicketCode() {
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TKT-${ts}-${rand}`;
}

/**
 * Generate cryptographically secure individual QR tickets for a confirmed booking.
 * Idempotent: safe for repeated callbacks, webhooks, or concurrent calls.
 */
async function generateTicketsForBooking(bookingOrId) {
  const booking =
    bookingOrId && bookingOrId._id && Array.isArray(bookingOrId.seats)
      ? bookingOrId
      : await Booking.findById(bookingOrId);

  if (!booking) {
    throw new Error("Booking not found for ticket generation");
  }

  if (
    booking.bookingStatus !== "confirmed" ||
    booking.paymentStatus !== "completed"
  ) {
    return [];
  }

  const existingTickets = await Ticket.find({ booking: booking._id }).lean();
  const existingSeatSet = new Set(existingTickets.map((t) => t.seatId));

  const createdTickets = [];

  for (const seat of booking.seats || []) {
    if (!seat || !seat.seatId || existingSeatSet.has(seat.seatId)) {
      continue;
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const qrTokenHash = hashToken(rawToken);
    const ticketCode = generateTicketCode();
    const qrPayload = `GF1:${rawToken}`;
    const qrCodeDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    });

    try {
      const ticket = await Ticket.create({
        booking: booking._id,
        bookingReference: booking.bookingReference,
        user: booking.user,
        show: booking.show?._id || booking.show,
        theater: booking.theater?._id || booking.theater,
        screen: booking.screen?._id || booking.screen,
        seatId: seat.seatId,
        seatCategory: seat.category || "standard",
        ticketCode,
        qrTokenHash,
        qrCodeDataUrl,
        status: "valid",
      });

      createdTickets.push(ticket);
    } catch (err) {
      // Handle concurrent duplicate creation gracefully (idempotency)
      if (err.code === 11000) {
        continue;
      }
      throw err;
    }
  }

  return Ticket.find({ booking: booking._id })
    .select("-qrTokenHash")
    .sort({ seatId: 1 })
    .lean();
}

/**
 * Retrieve all tickets for a booking owned by userId (never exposes qrTokenHash).
 */
async function getTicketsForBooking(bookingId, userId) {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    return [];
  }

  const query = { booking: bookingId };
  if (userId) {
    query.user = userId;
  }

  return Ticket.find(query).select("-qrTokenHash").sort({ seatId: 1 }).lean();
}

/**
 * Invalidate all valid tickets for a cancelled or expired booking.
 */
async function invalidateTicketsForBooking(bookingId, newStatus = "cancelled") {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    return { modifiedCount: 0 };
  }

  const allowedStatus = newStatus === "expired" ? "expired" : "cancelled";
  return Ticket.updateMany(
    { booking: bookingId, status: "valid" },
    { $set: { status: allowedStatus } }
  );
}

/**
 * Invalidate all valid tickets for a cancelled show.
 */
async function invalidateTicketsForShow(showId, newStatus = "cancelled") {
  if (!showId || !mongoose.Types.ObjectId.isValid(showId)) {
    return { modifiedCount: 0 };
  }

  const allowedStatus = newStatus === "expired" ? "expired" : "cancelled";
  return Ticket.updateMany(
    { show: showId, status: "valid" },
    { $set: { status: allowedStatus } }
  );
}

module.exports = {
  hashToken,
  generateTicketCode,
  generateTicketsForBooking,
  getTicketsForBooking,
  invalidateTicketsForBooking,
  invalidateTicketsForShow,
};
