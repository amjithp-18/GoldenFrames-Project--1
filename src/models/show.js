const mongoose = require("mongoose");

const showSchema = new mongoose.Schema(
  {
    movie: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Movie",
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
    seatLayout: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SeatLayout",
      default: null,
      index: true,
    },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      required: true,
      index: true,
    },
    showDate: {
      type: Date,
      required: true,
      index: true,
    },
    startTime: {
      type: String,
      required: true,
      trim: true,
    },
    endTime: {
      type: String,
      required: true,
      trim: true,
    },
    ticketPrice: {
      type: Number,
      required: true,
      min: 0,
      default: 150,
    },
    status: {
      type: String,
      enum: ["scheduled", "cancellation_pending", "cancelled", "completed"],
      default: "scheduled",
      index: true,
    },
    cancellationRequest: {
      status: {
        type: String,
        enum: ["none", "pending", "approved", "rejected"],
        default: "none",
        index: true,
      },
      reason: {
        type: String,
        default: "",
        trim: true,
      },
      requestedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Manager",
        default: null,
      },
      requestedAt: {
        type: Date,
        default: null,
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
      rejectionReason: {
        type: String,
        default: "",
        trim: true,
      },
      affectedBookingsCount: {
        type: Number,
        default: 0,
      },
      batchStatus: {
        type: String,
        enum: ["none", "processing", "completed", "partially_completed", "failed"],
        default: "none",
      },
    },
    cancellationReason: {
      type: String,
      default: "",
      trim: true,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Compound indexes for optimal show scheduling and conflict queries
showSchema.index({ screen: 1, showDate: 1, status: 1, isDeleted: 1 });
showSchema.index({ theater: 1, showDate: 1, isDeleted: 1 });
showSchema.index({ manager: 1, showDate: 1, isDeleted: 1 });

module.exports = mongoose.models.Show || mongoose.model("Show", showSchema);
