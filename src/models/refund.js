const mongoose = require("mongoose");

const refundTimelineEventSchema = new mongoose.Schema(
  {
    event: { type: String, required: true, trim: true },
    timestamp: { type: Date, required: true },
    note: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const refundSchema = new mongoose.Schema(
  {
    refundReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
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
      index: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      required: true,
    },
    originalAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    refundAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    refundPercentage: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },
    originalPaymentMethod: {
      type: String,
      default: "unknown",
      trim: true,
      lowercase: true,
    },
    refundMethod: {
      type: String,
      enum: ["wallet", "razorpay", "original_method"],
      default: "wallet",
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    razorpayRefundId: {
      type: String,
      default: null,
    },
    walletContributionPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    razorpayContributionPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    refundTransactionId: {
      type: String,
      default: null,
    },
    cancellationReason: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "processing", "completed", "rejected", "failed"],
      default: "pending",
      index: true,
    },
    adminRemarks: {
      type: String,
      default: "",
      trim: true,
    },
    rejectionReason: {
      type: String,
      default: "",
      trim: true,
    },
    failureReason: {
      type: String,
      default: "",
      trim: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    timeline: {
      type: [refundTimelineEventSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

refundSchema.index({ status: 1, requestedAt: -1 });

module.exports =
  mongoose.models.Refund || mongoose.model("Refund", refundSchema);
