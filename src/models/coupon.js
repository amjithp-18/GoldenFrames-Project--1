const mongoose = require("mongoose");

const couponSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      required: true,
    },

    discountValue: {
      type: Number,
      required: true,
      min: 0.01,
    },

    maxDiscount: {
      type: Number,
      required: true,
      min: 0.01,
    },

    minBookingAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    allowStacking: {
      type: Boolean,
      required: true,
      default: false,
    },

    maxUsesPerCustomer: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      max: 1,
    },

    usageLimit: {
      type: Number,
      required: true,
      min: 1,
    },

    usageCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Campaign budget tracked in integer paise internally
    campaignBudgetPaise: {
      type: Number,
      required: true,
      min: 100,
    },

    reservedBudgetPaise: {
      type: Number,
      default: 0,
      min: 0,
    },

    spentBudgetPaise: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Eligibility
    movieScope: {
      type: String,
      enum: ["all", "selected"],
      default: "all",
    },

    applicableMovies: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie",
      },
    ],

    theaterScope: {
      type: String,
      enum: ["all", "selected"],
      default: "all",
    },

    applicableTheaters: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Theater",
      },
    ],

    firstTimeCustomerOnly: {
      type: Boolean,
      default: false,
    },

    // Validity
    startDate: {
      type: Date,
      required: true,
    },

    expiryDate: {
      type: Date,
      required: true,
    },

    // Funding source (extensible for future theater/shared funding)
    fundingSource: {
      type: String,
      enum: ["goldenframes", "theater", "shared"],
      default: "goldenframes",
      required: true,
    },

    platformFundingPercent: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

couponSchema.virtual("remainingBudgetPaise").get(function () {
  return Math.max(
    0,
    (this.campaignBudgetPaise || 0) -
      (this.reservedBudgetPaise || 0) -
      (this.spentBudgetPaise || 0)
  );
});

// Validate coupon configuration
couponSchema.pre("validate", function () {
  if (this.startDate && this.expiryDate && this.expiryDate <= this.startDate) {
    this.invalidate(
      "expiryDate",
      "Expiry date must be later than the start date."
    );
  }

  if (this.discountType === "percentage" && this.discountValue > 100) {
    this.invalidate(
      "discountValue",
      "Percentage discount cannot exceed 100%."
    );
  }

  if (this.maxUsesPerCustomer !== 1) {
    this.maxUsesPerCustomer = 1;
  }

  if (this.usageLimit != null && this.usageCount > this.usageLimit) {
    this.invalidate(
      "usageCount",
      "Usage count cannot exceed the total redemption limit."
    );
  }

  if (
    this.campaignBudgetPaise != null &&
    (this.reservedBudgetPaise || 0) + (this.spentBudgetPaise || 0) >
      this.campaignBudgetPaise
  ) {
    this.invalidate(
      "campaignBudgetPaise",
      "Campaign budget cannot be less than reserved plus spent budget."
    );
  }
});

couponSchema.index({ status: 1, startDate: 1, expiryDate: 1 });
couponSchema.index({ fundingSource: 1, status: 1 });

module.exports =
  mongoose.models.Coupon || mongoose.model("Coupon", couponSchema);
