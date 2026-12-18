
const mongoose = require("mongoose");

const movieSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    overview: {
      type: String,
      default: "",
    },

    poster: {
      type: String,
      default: "",
    },

    posterPublicId: {
      type: String,
      default: "",
    },

    backdrop: {
      type: String,
      default: "",
    },

    backdropPublicId: {
      type: String,
      default: "",
    },

    releaseDate: {
      type: Date,
      default: null,
    },

    // TMDB ID is optional for manually created movies
    tmdbId: {
      type: Number,
      default: null,
    },

    source: {
      type: String,
      enum: ["tmdb", "manual"],
      default: "tmdb",
    },

    rating: {
      type: Number,
      default: 0,
    },

    genres: {
      type: [String],
      default: [],
    },

    runtime: {
      type: Number,
      default: 0,
    },

    language: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },

    director: {
      type: String,
      default: "",
      trim: true,
    },

    cast: {
      type: [String],
      default: [],
    },

    certification: {
      type: String,
      default: "",
    },

    country: {
      type: String,
      default: "",
    },

    productionCompanies: {
      type: [String],
      default: [],
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },

    isTrending: {
      type: Boolean,
      default: false,
      index: true,
    },

    trailerUrl: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Only actual TMDB IDs must be unique.
// Multiple manually created movies can have tmdbId: null.
movieSchema.index(
  { tmdbId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      tmdbId: { $type: "number" },
    },
  }
);

module.exports =
  mongoose.models.Movie || mongoose.model("Movie", movieSchema);
