const mongoose = require("mongoose");

const ticketSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    bookingReference: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      required: true,
      index: true,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      required: true,
    },
    seatId: {
      type: String,
      required: true,
      trim: true,
    },
    seatCategory: {
      type: String,
      default: "standard",
      trim: true,
      lowercase: true,
    },
    ticketCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    qrTokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    qrCodeDataUrl: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["valid", "used", "cancelled", "expired"],
      default: "valid",
      index: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verifiedBySession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TheaterScannerSession",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate tickets for the same booking and seat
ticketSchema.index({ booking: 1, seatId: 1 }, { unique: true });
ticketSchema.index({ theater: 1, status: 1 });
ticketSchema.index({ show: 1, status: 1 });

module.exports =
  mongoose.models.Ticket || mongoose.model("Ticket", ticketSchema);
