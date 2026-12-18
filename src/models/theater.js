const mongoose = require("mongoose");

const theaterSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },

    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      required: true,
    },

    address: {
      type: String,
      required: true,
    },

    city: {
      type: String,
      required: true,
    },
    district: {
      type: String,
      default: "",
    },
    state: {
      type: String,
      required: true,
    },
    country: {
      type: String,
      default: "India",
    },
    pincode: {
      type: String,
      required: true,
    },

    // GeoJSON Point location for 2dsphere spatial queries ($near, nearby theaters)
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      // Coordinates order MUST be [longitude, latitude]
      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },

    phone: String,
    email: String,

    screens: {
      type: Number,
      default: 0,
    },

    description: String,

    facilities: {
      type: [String],
      default: [],
    },

    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },

    rejectionReason: {
      type: String,
      default: "",
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    resubmittedAt: {
      type: Date,
      default: null,
    },

    approvedAt: {
      type: Date,
      default: null,
    },

    approvalNotificationPending: {
      type: Boolean,
      default: false,
    },

    banner: String,
    bannerPublicId: {
      type: String,
      default: "",
    },
    license: String,
    licensePublicId: {
      type: String,
      default: "",
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    blockReason: {
      type: String,
      default: "",
      trim: true,
    },

    blockedAt: {
      type: Date,
      default: null,
    },

    blockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    unblockedAt: {
      type: Date,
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
  },
);

// 2dsphere Geospatial Index
theaterSchema.index({ location: "2dsphere" });

// Alias virtual for manager
theaterSchema.virtual("manager").get(function () {
  return this.managerId;
});

module.exports = mongoose.model("Theater", theaterSchema);
