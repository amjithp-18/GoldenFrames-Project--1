const mongoose = require("mongoose");

const couponUsageSchema = new mongoose.Schema(
  {
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      required: true,
      index: true,
    },
    couponCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
    },
    bookingReference: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    discountAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    fundingSource: {
      type: String,
      enum: ["goldenframes", "theater", "shared"],
      default: "goldenframes",
      required: true,
    },
    reservationStatus: {
      type: String,
      enum: ["reserved", "consumed", "released"],
      default: "reserved",
      index: true,
    },
    redemptionStatus: {
      type: String,
      enum: ["pending", "redeemed", "failed", "expired", "cancelled"],
      default: "pending",
      index: true,
    },
    reservedAt: {
      type: Date,
      default: Date.now,
    },
    redeemedAt: {
      type: Date,
      default: null,
    },
    releasedAt: {
      type: Date,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce at DB level that one customer can redeem a given coupon at most once
couponUsageSchema.index(
  { coupon: 1, customer: 1 },
  {
    unique: true,
    partialFilterExpression: { redemptionStatus: "redeemed" },
  }
);

couponUsageSchema.index({ coupon: 1, createdAt: -1 });

module.exports =
  mongoose.models.CouponUsage || mongoose.model("CouponUsage", couponUsageSchema);
