const mongoose = require("mongoose");

const ticketVerificationLogSchema = new mongoose.Schema(
  {
    ticket: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      default: null,
      index: true,
    },
    ticketCode: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },
    bookingReference: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
    },
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      default: null,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    scannerSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TheaterScannerSession",
      required: true,
      index: true,
    },
    seatId: {
      type: String,
      default: null,
      trim: true,
    },
    result: {
      type: String,
      enum: ["valid", "rejected"],
      required: true,
      index: true,
    },
    statusCode: {
      type: String,
      required: true,
      trim: true,
    },
    rejectionReason: {
      type: String,
      default: null,
      trim: true,
    },
    scannedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

ticketVerificationLogSchema.index({ theater: 1, scannedAt: -1 });
ticketVerificationLogSchema.index({ theater: 1, result: 1, scannedAt: -1 });

module.exports =
  mongoose.models.TicketVerificationLog ||
  mongoose.model("TicketVerificationLog", ticketVerificationLogSchema);
