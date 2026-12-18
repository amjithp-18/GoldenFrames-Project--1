const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Movie = require("../models/movies");
const Show = require("../models/show");
const Booking = require("../models/booking");
const Offer = require("../models/offer");
const cloudinaryService = require("./cloudinaryService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

/**
 * Validates MongoDB ObjectId format.
 */
function validateMovieId(movieId) {
  if (!movieId || !mongoose.Types.ObjectId.isValid(movieId)) {
    const err = new Error("Invalid movie identifier.");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }
}

/**
 * Helper to remove uploaded files on validation failure or permanent deletion.
 */
function removeLocalUploadFile(publicUrlPath) {
  if (!publicUrlPath || typeof publicUrlPath !== "string") return;
  if (!publicUrlPath.startsWith("/uploads/movies/")) return;

  const fileName = path.basename(publicUrlPath);
  const fullPath = path.join(__dirname, "../public/uploads/movies", fileName);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, (err) => {
      if (err) console.error("Failed to delete local movie file:", fullPath, err.message);
    });
  }
}

function cleanupUploadedFiles(files) {
  if (!files) return;
  const allFiles = [
    ...(Array.isArray(files.poster) ? files.poster : []),
    ...(Array.isArray(files.backdrop) ? files.backdrop : []),
  ];
  allFiles.forEach((f) => {
    if (f && f.path && fs.existsSync(f.path)) {
      fs.unlink(f.path, (err) => {
        if (err) console.error("Failed to remove temp upload:", f.path, err.message);
      });
    }
  });
}

function parseStringList(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch (_) {}
    }
    return trimmed.split(",").map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Fetch a movie by ID or throw 404.
 */
async function getMovieById(movieId) {
  validateMovieId(movieId);

  const movie = await Movie.findById(movieId);
  if (!movie) {
    const err = new Error(MESSAGES.MOVIE.NOT_FOUND || "Movie not found.");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }
  return movie;
}

/**
 * Soft-remove a movie from the catalog (sets isActive: false).
 * Preserves all existing shows, bookings, and references.
 */
async function removeMovie(movieId) {
  const movie = await getMovieById(movieId);

  if (movie.isActive === false) {
    return {
      movie,
      alreadyRemoved: true,
      message: "Movie is already removed from the catalog.",
    };
  }

  movie.isActive = false;
  await movie.save();

  return {
    movie,
    alreadyRemoved: false,
    message: MESSAGES.MOVIE.REMOVED_SUCCESS || "Movie removed from catalog.",
  };
}

/**
 * Restore a soft-removed movie back to active status (sets isActive: true).
 * Retains existing document, ObjectId, and tmdbId without creating duplicates.
 */
async function restoreMovie(movieId) {
  const movie = await getMovieById(movieId);

  if (movie.isActive === true) {
    return {
      movie,
      alreadyActive: true,
      message: "Movie is already active in the catalog.",
    };
  }

  movie.isActive = true;
  await movie.save();

  return {
    movie,
    alreadyActive: false,
    message: "Movie restored to active catalog.",
  };
}

/**
 * Inspect all collections that reference this Movie document.
 * Checks:
 *  - Shows (upcoming, completed, cancelled, soft-deleted)
 *  - Bookings (linked to any show for this movie)
 *  - Promotional Offers (applicableMovies referencing this movie)
 */
async function checkMovieDependencies(movieId) {
  validateMovieId(movieId);

  const shows = await Show.find({ movie: movieId }, "_id status isDeleted").lean();
  const showIds = shows.map((s) => s._id);

  const [bookingCount, offerCount] = await Promise.all([
    showIds.length > 0 ? Booking.countDocuments({ show: { $in: showIds } }) : Promise.resolve(0),
    Offer.countDocuments({ applicableMovies: movieId }),
  ]);

  const showCount = shows.length;
  const hasDependencies = showCount > 0 || bookingCount > 0 || offerCount > 0;

  const parts = [];
  if (showCount > 0) parts.push(`${showCount} show(s)`);
  if (bookingCount > 0) parts.push(`${bookingCount} booking(s)`);
  if (offerCount > 0) parts.push(`${offerCount} promotional offer(s)`);

  const message = hasDependencies
    ? `Cannot permanently delete this movie because it is linked to ${parts.join(", ")}. Historical show and booking records must remain preserved; keep the movie archived instead.`
    : null;

  return {
    hasDependencies,
    showCount,
    bookingCount,
    offerCount,
    message,
  };
}

/**
 * Permanently delete a movie only when no dependent records exist.
 */
async function permanentlyDeleteMovie(movieId) {
  const movie = await getMovieById(movieId);
  const deps = await checkMovieDependencies(movieId);

  if (deps.hasDependencies) {
    const err = new Error(deps.message);
    err.statusCode = HTTP_STATUS.CONFLICT;
    err.dependencies = deps;
    throw err;
  }

  // Re-verify right before deletion to guard against concurrent show creation
  const concurrentShow = await Show.exists({ movie: movieId });
  if (concurrentShow) {
    const err = new Error(
      "Cannot permanently delete this movie because a show was just linked to it."
    );
    err.statusCode = HTTP_STATUS.CONFLICT;
    throw err;
  }

  const deleted = await Movie.findOneAndDelete({ _id: movieId });
  if (!deleted) {
    const err = new Error(MESSAGES.MOVIE.NOT_FOUND || "Movie not found.");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  // Clean up Cloudinary & legacy local uploaded images if manual movie
  if (deleted.source === "manual") {
    await cloudinaryService.deleteAssets([
      { publicId: deleted.posterPublicId, resourceType: "image" },
      { publicId: deleted.backdropPublicId, resourceType: "image" },
    ]);
    removeLocalUploadFile(deleted.poster);
    removeLocalUploadFile(deleted.backdrop);
  }

  return {
    deletedMovie: deleted,
    message: "Movie permanently deleted.",
  };
}

/**
 * Create a manual movie with Cloudinary poster/backdrop uploads and rollback on DB error.
 */
async function createManualMovie(movieFields, files = {}) {
  const posterFile = files && Array.isArray(files.poster) ? files.poster[0] : null;
  const backdropFile = files && Array.isArray(files.backdrop) ? files.backdrop[0] : null;

  const newlyUploaded = [];
  let posterUrl = "";
  let posterPublicId = "";
  let backdropUrl = "";
  let backdropPublicId = "";

  try {
    if (posterFile && posterFile.buffer) {
      const posterUpload = await cloudinaryService.uploadBuffer(posterFile.buffer, {
        folder: "goldenframes/movies",
        publicId: `movie-poster-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
        resourceType: "image",
      });
      posterUrl = posterUpload.secure_url;
      posterPublicId = posterUpload.public_id;
      newlyUploaded.push({ publicId: posterPublicId, resourceType: "image" });
    }

    if (backdropFile && backdropFile.buffer) {
      const backdropUpload = await cloudinaryService.uploadBuffer(backdropFile.buffer, {
        folder: "goldenframes/movies",
        publicId: `movie-backdrop-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
        resourceType: "image",
      });
      backdropUrl = backdropUpload.secure_url;
      backdropPublicId = backdropUpload.public_id;
      newlyUploaded.push({ publicId: backdropPublicId, resourceType: "image" });
    }

    const newMovie = new Movie({
      ...movieFields,
      poster: posterUrl,
      posterPublicId,
      backdrop: backdropUrl,
      backdropPublicId,
    });

    await newMovie.save();
    return newMovie;
  } catch (err) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw err;
  }
}

/**
 * Update an existing manually created movie.
 * Strictly blocks editing TMDB-imported movies.
 */
async function updateManualMovie(movieId, data, files = {}) {
  let movie;
  try {
    movie = await getMovieById(movieId);
  } catch (err) {
    cleanupUploadedFiles(files);
    throw err;
  }

  if (movie.source !== "manual") {
    cleanupUploadedFiles(files);
    const err = new Error("TMDB-imported movies cannot be edited through the manual edit form.");
    err.statusCode = HTTP_STATUS.FORBIDDEN;
    throw err;
  }

  const {
    title,
    overview,
    releaseDate,
    runtime,
    language,
    certification,
    country,
    director,
    genres,
    cast,
    productionCompanies,
    trailerUrl,
    isActive,
    isFeatured,
    isTrending,
    removeBackdrop,
  } = data;

  const posterFile = files && Array.isArray(files.poster) ? files.poster[0] : null;
  const backdropFile = files && Array.isArray(files.backdrop) ? files.backdrop[0] : null;

  const errors = [];

  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanOverview = typeof overview === "string" ? overview.trim() : "";
  const cleanLanguage = typeof language === "string" ? language.trim() : "";
  const cleanCertification = typeof certification === "string" ? certification.trim() : "";
  const cleanCountry = typeof country === "string" ? country.trim() : "";
  const cleanDirector = typeof director === "string" ? director.trim() : "";
  const cleanTrailerUrl = typeof trailerUrl === "string" ? trailerUrl.trim() : "";

  if (!cleanTitle) {
    errors.push({ field: "title", message: "Movie title is required." });
  }
  if (!cleanOverview) {
    errors.push({ field: "overview", message: "Movie overview is required." });
  }

  let parsedReleaseDate = null;
  if (!releaseDate) {
    errors.push({ field: "releaseDate", message: "Release date is required." });
  } else {
    parsedReleaseDate = new Date(releaseDate);
    if (isNaN(parsedReleaseDate.getTime())) {
      errors.push({ field: "releaseDate", message: "Please provide a valid release date." });
    }
  }

  const parsedRuntime = Number(runtime);
  if (!runtime || isNaN(parsedRuntime) || parsedRuntime <= 0) {
    errors.push({ field: "runtime", message: "Runtime must be a positive number in minutes." });
  }

  if (!cleanLanguage) {
    errors.push({ field: "language", message: "Language is required." });
  }

  if (!posterFile && !movie.poster) {
    errors.push({ field: "poster", message: "Movie poster image is required." });
  }

  if (cleanTrailerUrl) {
    try {
      const urlObj = new URL(cleanTrailerUrl);
      if (!["http:", "https:"].includes(urlObj.protocol)) {
        errors.push({ field: "trailerUrl", message: "Trailer URL must start with http:// or https://." });
      }
    } catch (_) {
      errors.push({ field: "trailerUrl", message: "Please enter a valid trailer URL." });
    }
  }

  if (errors.length > 0) {
    cleanupUploadedFiles(files);
    const err = new Error(errors[0].message);
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    err.errors = errors;
    throw err;
  }

  const newlyUploaded = [];
  const oldToDelete = [];
  const oldLocalToRemove = [];

  try {
    if (posterFile && posterFile.buffer) {
      const posterUpload = await cloudinaryService.uploadBuffer(posterFile.buffer, {
        folder: "goldenframes/movies",
        publicId: `movie-poster-${movie._id}-${Date.now()}`,
        resourceType: "image",
      });
      newlyUploaded.push({ publicId: posterUpload.public_id, resourceType: "image" });
      if (movie.posterPublicId) {
        oldToDelete.push({ publicId: movie.posterPublicId, resourceType: "image" });
      } else if (movie.poster) {
        oldLocalToRemove.push(movie.poster);
      }
      movie.poster = posterUpload.secure_url;
      movie.posterPublicId = posterUpload.public_id;
    }

    if (backdropFile && backdropFile.buffer) {
      const backdropUpload = await cloudinaryService.uploadBuffer(backdropFile.buffer, {
        folder: "goldenframes/movies",
        publicId: `movie-backdrop-${movie._id}-${Date.now()}`,
        resourceType: "image",
      });
      newlyUploaded.push({ publicId: backdropUpload.public_id, resourceType: "image" });
      if (movie.backdropPublicId) {
        oldToDelete.push({ publicId: movie.backdropPublicId, resourceType: "image" });
      } else if (movie.backdrop) {
        oldLocalToRemove.push(movie.backdrop);
      }
      movie.backdrop = backdropUpload.secure_url;
      movie.backdropPublicId = backdropUpload.public_id;
    } else if (removeBackdrop === "true") {
      if (movie.backdropPublicId) {
        oldToDelete.push({ publicId: movie.backdropPublicId, resourceType: "image" });
      } else if (movie.backdrop) {
        oldLocalToRemove.push(movie.backdrop);
      }
      movie.backdrop = "";
      movie.backdropPublicId = "";
    }

    movie.title = cleanTitle;
    movie.overview = cleanOverview;
    movie.releaseDate = parsedReleaseDate;
    movie.runtime = Math.round(parsedRuntime);
    movie.language = cleanLanguage;
    movie.certification = cleanCertification;
    movie.country = cleanCountry;
    movie.director = cleanDirector;
    movie.genres = parseStringList(genres);
    movie.cast = parseStringList(cast);
    movie.productionCompanies = parseStringList(productionCompanies);
    movie.trailerUrl = cleanTrailerUrl;
    movie.isActive = isActive === "true" || isActive === true || isActive === "on";
    movie.isFeatured = isFeatured === "true" || isFeatured === true || isFeatured === "on";
    movie.isTrending = isTrending === "true" || isTrending === true || isTrending === "on";

    await movie.save();
  } catch (saveOrUploadErr) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw saveOrUploadErr;
  }

  await cloudinaryService.deleteAssets(oldToDelete);
  oldLocalToRemove.forEach(removeLocalUploadFile);

  return {
    movie,
    message: "Movie updated successfully.",
  };
}

/**
 * Fetch the latest active movies for the homepage hero banner using FIFO rotation.
 * - Filters strictly on { isActive: true }
 * - Sorts by createdAt descending (newest first)
 * - Caps at max 5 movies regardless of source ("tmdb" or "manual")
 */
async function getHeroBannerMovies(limit = 5) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 5, 1), 5);

  return await Movie.find({ isActive: true })
    .select(
      "_id title poster backdrop rating genres runtime releaseDate overview trailerUrl isFeatured isTrending isActive source createdAt"
    )
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();
}

module.exports = {
  validateMovieId,
  getMovieById,
  removeMovie,
  restoreMovie,
  checkMovieDependencies,
  permanentlyDeleteMovie,
  createManualMovie,
  updateManualMovie,
  getHeroBannerMovies,
};

