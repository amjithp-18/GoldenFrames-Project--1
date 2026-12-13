const mongoose = require("mongoose");

const screenSchema = new mongoose.Schema({
  theater: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Theater",
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  screenType: {
    type: String,
    enum: ["2D", "3D", "IMAX"],
    default: "2D",
  },
  totalRows: {
    type: Number,
    required: true,
    min: 1,
    max: 26,
  },
  seatsPerRow: {
    type: Number,
    required: true,
    min: 1,
    max: 50,
  },
  totalSeats: {
    type: Number,
    required: true,
  },
  isDeleted: {
    type: Boolean,
    default: false,
    index: true,
  },
}, { 
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});


screenSchema.pre("validate", function (next) {
  if (this.totalRows != null && this.seatsPerRow != null) {
    this.totalSeats = Number(this.totalRows) * Number(this.seatsPerRow);
  }
});

// Index to ensure duplicate check efficiency
screenSchema.index({ theater: 1, name: 1, isDeleted: 1 });

module.exports = mongoose.model("Screen", screenSchema);
