const mongoose = require("mongoose");

const showSeatSchema = new mongoose.Schema(
  {
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      required: true,
    },

    seatId: {
      type: String,
      required: true,
      trim: true,
    },

    status: {
      type: String,
      enum: ["available", "held", "booked"],
      default: "available",
      required: true,
    },

    holdToken: {
      type: String,
      default: null,
    },

    holdExpiresAt: {
      type: Date,
      default: null,
    },

    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },

    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

showSeatSchema.index({ show: 1, seatId: 1 }, { unique: true });
showSeatSchema.index({ show: 1, status: 1 });
showSeatSchema.index({ holdToken: 1 });
showSeatSchema.index({ holdExpiresAt: 1 });

module.exports = mongoose.models.ShowSeat || mongoose.model("ShowSeat", showSeatSchema);
