
const mongoose = require('mongoose');

const offerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Offer title is required'],
      trim: true,
      maxlength: [100, 'Offer title cannot exceed 100 characters'],
    },

    description: {
      type: String,
      required: [true, 'Offer description is required'],
      trim: true,
      maxlength: [500, 'Offer description cannot exceed 500 characters'],
    },

    image: {
      type: String,
      default: null,
    },

    discountType: {
      type: String,
      enum: {
        values: ['percentage', 'fixed'],
        message: 'Discount type must be either percentage or fixed',
      },
      required: [true, 'Discount type is required'],
    },

    discountValue: {
      type: Number,
      required: [true, 'Discount value is required'],
      min: [0.01, 'Discount value must be greater than zero'],
    },

    maxDiscount: {
      type: Number,
      default: null,
      min: [0, 'Maximum discount cannot be negative'],
    },

    minBookingAmount: {
      type: Number,
      default: 0,
      min: [0, 'Minimum booking amount cannot be negative'],
    },

    applicableMovies: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Movie',
      },
    ],

    applicableTheaters: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Theater',
      },
    ],

    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },

    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },

    status: {
      type: String,
      enum: {
        values: ['active', 'inactive'],
        message: 'Status must be active or inactive',
      },
      default: 'inactive',
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: [true, 'Created by admin is required'],
    },
  },
  {
    timestamps: true,
  }
);

offerSchema.pre('validate', function () {
  if (this.startDate && this.expiryDate && this.expiryDate <= this.startDate) {
    this.invalidate(
      'expiryDate',
      'Expiry date must be later than the start date.'
    );
  }

  if (
    this.discountType === 'percentage' &&
    this.discountValue > 100
  ) {
    this.invalidate(
      'discountValue',
      'Percentage discount cannot exceed 100%.'
    );
  }

  if (this.discountType === 'fixed' && this.maxDiscount != null && this.maxDiscount > 0) {
    this.invalidate(
      'maxDiscount',
      'Maximum discount applies only to percentage discounts.'
    );
  }
});

offerSchema.index({
  status: 1,
  startDate: 1,
  expiryDate: 1,
});

module.exports = mongoose.models.Offer || mongoose.model('Offer', offerSchema);