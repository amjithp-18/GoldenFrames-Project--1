const mongoose = require("mongoose");

/**
 * Single booked seat snapshot.
 * Stores immutable pricing and seat coordinates at the time of reservation.
 */
const bookedSeatSnapshotSchema = new mongoose.Schema(
  {
    seatId: {
      type: String,
      required: true,
      trim: true,
    },
    seatNumber: {
      type: Number,
      default: null,
    },
    rowLabel: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      default: "standard",
      trim: true,
      lowercase: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

/**
 * Immutable Offer Snapshot Schema
 * Records the promotional offer applied to this booking at confirmation/reservation time.
 */
const offerSnapshotSchema = new mongoose.Schema(
  {
    offerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Offer",
      default: null,
    },
    title: {
      type: String,
      default: null,
      trim: true,
    },
    description: {
      type: String,
      default: null,
      trim: true,
    },
    discountType: {
      type: String,
      enum: ["percentage", "fixed", null],
      default: null,
    },
    discountValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    appliedDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false },
);

/**
 * Booking Schema
 * Single source of truth for customer movie ticket reservations, pricing snapshots, and lifecycle state.
 */
const bookingSchema = new mongoose.Schema(
  {
    bookingReference: {
      type: String,
      required: true,
      unique: true,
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
      index: true,
    },
    seats: {
      type: [bookedSeatSnapshotSchema],
      required: true,
      validate: [
        function (val) {
          return Array.isArray(val) && val.length > 0;
        },
        "A booking must include at least one seat.",
      ],
    },
    seatCount: {
      type: Number,
      required: true,
      min: 1,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    offer: {
      type: offerSnapshotSchema,
      default: null,
    },
    coupon: {
      couponId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Coupon",
        default: null,
      },
      code: {
        type: String,
        default: null,
        trim: true,
        uppercase: true,
      },
      name: {
        type: String,
        default: null,
        trim: true,
      },
      discountType: {
        type: String,
        enum: ["percentage", "fixed", null],
        default: null,
      },
      discountValue: {
        type: Number,
        default: 0,
        min: 0,
      },
      appliedDiscount: {
        type: Number,
        default: 0,
        min: 0,
      },
      appliedDiscountPaise: {
        type: Number,
        default: 0,
        min: 0,
      },
      fundingSource: {
        type: String,
        enum: ["goldenframes", "theater", "shared", null],
        default: null,
      },
    },
    convenienceFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    bookingStatus: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "expired"],
      default: "pending",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded"],
      default: "pending",
      index: true,
    },
    holdToken: {
      type: String,
      default: null,
      index: true,
    },
    holdExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    paymentDetails: {
      paymentMethod: {
        type: String,
        enum: [
          "wallet",
          "card",
          "upi",
          "netbanking",
          "cash",
          "simulated",
          null,
        ],
        default: null,
      },
      transactionId: {
        type: String,
        default: null,
      },
      paidAt: {
        type: Date,
        default: null,
      },
      razorpay: {
        orderId: {
          type: String,
          default: null,
        },
        paymentId: {
          type: String,
          default: null,
        },
      },
    },
    cancellationReason: {
      type: String,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    financialSnapshot: {
      commissionRatePercent: { type: Number, default: 10 },
      commissionBasePaise: { type: Number, default: 0 },
      platformCommissionPaise: { type: Number, default: 0 },
      theaterEarningsPaise: { type: Number, default: 0 },
      convenienceFeePaise: { type: Number, default: 0 },
      customerPaidPaise: { type: Number, default: 0 },
      recordedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Compound indexes for user history and show queries
bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ show: 1, bookingStatus: 1 });
bookingSchema.index({ holdToken: 1, bookingStatus: 1 });

module.exports =
  mongoose.models.Booking || mongoose.model("Booking", bookingSchema);
