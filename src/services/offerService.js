const mongoose = require("mongoose");
const Offer = require("../models/offer");
const Movie = require("../models/movies");
const Theater = require("../models/theater");
const Admin = require("../models/admin");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");
const { validateScheduleDates } = require("../utils/dateValidation");
const cloudinaryService = require("./cloudinaryService");



function isValidObjectId(id) {
  return id && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Retrieve offers with statistical counters, search filter, status filter, and pagination.
 */
async function getOffers({ page = 1, limit = 10, search = "", status = "all" } = {}) {
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const pageLimit = Math.max(1, parseInt(limit, 10) || 10);
  const now = new Date();

  const [totalCount, activeCount, inactiveCount, expiredCount, upcomingCount] = await Promise.all([
    Offer.countDocuments(),
    Offer.countDocuments({ status: "active" }),
    Offer.countDocuments({ status: "inactive" }),
    Offer.countDocuments({ expiryDate: { $lt: now } }),
    Offer.countDocuments({ startDate: { $gt: now } }),
  ]);

  const stats = {
    total: totalCount,
    active: activeCount,
    inactive: inactiveCount,
    expired: expiredCount,
    upcoming: upcomingCount,
  };

  // 2. Build search and status filter query
  const query = {};

  if (search && search.trim().length > 0) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [{ title: searchRegex }, { description: searchRegex }];
  }

  if (status && status !== "all") {
    if (status === "active") {
      query.status = "active";
    } else if (status === "inactive") {
      query.status = "inactive";
    } else if (status === "expired") {
      query.expiryDate = { $lt: now };
    } else if (status === "upcoming") {
      query.startDate = { $gt: now };
    }
  }

  const totalFiltered = await Offer.countDocuments(query);
  const totalPages = Math.ceil(totalFiltered / pageLimit) || 1;
  const skip = (currentPage - 1) * pageLimit;

  const offers = await Offer.find(query)
    .populate("applicableMovies", "title poster")
    .populate("applicableTheaters", "name city")
    .populate("createdBy", "email")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(pageLimit)
    .lean();

  // Compute computed validity property for each offer
  const enrichedOffers = offers.map((offer) => {
    let validityStatus = "Active";
    let validityBadgeClass = "badge-success";

    if (new Date(offer.expiryDate) < now) {
      validityStatus = "Expired";
      validityBadgeClass = "badge-danger";
    } else if (new Date(offer.startDate) > now) {
      validityStatus = "Upcoming";
      validityBadgeClass = "badge-info";
    } else if (offer.status === "inactive") {
      validityStatus = "Inactive";
      validityBadgeClass = "badge-secondary";
    }

    return {
      ...offer,
      validityStatus,
      validityBadgeClass,
      isExpired: new Date(offer.expiryDate) < now,
      isUpcoming: new Date(offer.startDate) > now,
    };
  });

  return {
    offers: enrichedOffers,
    stats,
    pagination: {
      page: currentPage,
      limit: pageLimit,
      total: totalFiltered,
      pages: totalPages,
    },
    filter: {
      search,
      status,
    },
  };
}


//  * Retrieve a single offer by ID with populated relations.
 
async function getOfferById(offerId) {
  if (!isValidObjectId(offerId)) {
    const err = new Error("Invalid offer identifier");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const offer = await Offer.findById(offerId)
    .populate("applicableMovies", "title poster language rating")
    .populate("applicableTheaters", "name city address")
    .populate("createdBy", "email")
    .lean();

  if (!offer) {
    const err = new Error(MESSAGES.OFFER.NOT_FOUND || "Offer not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  const now = new Date();
  let validityStatus = "Active";
  if (new Date(offer.expiryDate) < now) {
    validityStatus = "Expired";
  } else if (new Date(offer.startDate) > now) {
    validityStatus = "Upcoming";
  } else if (offer.status === "inactive") {
    validityStatus = "Inactive";
  }

  return {
    ...offer,
    validityStatus,
    isExpired: new Date(offer.expiryDate) < now,
    isUpcoming: new Date(offer.startDate) > now,
  };
}


//  * Fetch selectable active movies and approved theaters to populate selector inputs.
 
async function getSelectableMoviesAndTheaters() {
  const [movies, theaters] = await Promise.all([
    Movie.find({ isActive: { $ne: false } }, "title poster language rating").sort({ title: 1 }).lean(),
    Theater.find({ status: { $ne: "rejected" } }, "name city address").sort({ name: 1 }).lean(),
  ]);

  return { movies, theaters };
}


//  * Server-side validation and sanitization for offer input payload.
 
async function validateAndSanitizeOfferInput(data, options = {}) {
  const errors = [];

  const title = typeof data.title === "string" ? data.title.trim() : "";
  const description = typeof data.description === "string" ? data.description.trim() : "";
  const discountType = data.discountType;
  const discountValue = Number(data.discountValue);
  const minBookingAmount = data.minBookingAmount !== undefined && data.minBookingAmount !== ""
    ? Number(data.minBookingAmount)
    : 0;
  const maxDiscount = data.maxDiscount !== undefined && data.maxDiscount !== ""
    ? Number(data.maxDiscount)
    : null;
  const status = data.status === "active" ? "active" : "inactive";

  if (!title) {
    errors.push("Offer title is required.");
  } else if (title.length > 100) {
    errors.push("Offer title must not exceed 100 characters.");
  }

  if (!description) {
    errors.push("Offer description is required.");
  } else if (description.length > 500) {
    errors.push("Offer description must not exceed 500 characters.");
  }

  if (!["percentage", "fixed"].includes(discountType)) {
    errors.push("Discount type must be either 'percentage' or 'fixed'.");
  }

  if (isNaN(discountValue) || discountValue <= 0) {
    errors.push("Discount value must be a positive number.");
  } else if (discountType === "percentage" && discountValue > 100) {
    errors.push("Percentage discount value cannot exceed 100%.");
  }

  if (discountType === "percentage") {
    if (maxDiscount !== null && (isNaN(maxDiscount) || maxDiscount <= 0)) {
      errors.push("Maximum discount cap must be a valid positive amount.");
    }
  } else if (discountType === "fixed") {
    if (maxDiscount !== null && maxDiscount > 0) {
      errors.push("Maximum discount applies only to percentage discounts.");
    }
  }

  if (isNaN(minBookingAmount) || minBookingAmount < 0) {
    errors.push("Minimum booking amount must be a non-negative number.");
  }

  // Administrative status validation
  if (data.status && !["active", "inactive"].includes(data.status)) {
    errors.push("Administrative status must be either 'active' or 'inactive'.");
  }

  // Date parsing and validation
  const {
    startDate,
    expiryDate,
    startError,
    expiryError,
  } = validateScheduleDates({
    rawStartDate: data.startDate,
    rawExpiryDate: data.expiryDate,
    existingStartDate: options.existingStartDate || null,
    startRequiredMsg: "Start date is required.",
    startInvalidMsg: "Start date is invalid.",
    expiryRequiredMsg: "Expiry date is required.",
    expiryInvalidMsg: "Expiry date is invalid.",
    expiryOrderMsg: "Expiry date and time must be later than the start date and time.",
  });

  if (startError) {
    errors.push(startError);
  }
  if (expiryError) {
    errors.push(expiryError);
  }

  // Parse and validate movie restrictions
  let applicableMovies = [];
  if (data.movieScope === "selected") {
    if (data.applicableMovies) {
      const rawMovies = Array.isArray(data.applicableMovies)
        ? data.applicableMovies
        : [data.applicableMovies];
      applicableMovies = rawMovies.filter((id) => isValidObjectId(id));
    }
    if (applicableMovies.length === 0) {
      errors.push("Please select at least one movie when Specific Selected Movies is chosen.");
    } else {
      const existingMovies = await Movie.find({ _id: { $in: applicableMovies } }, "_id").lean();
      if (existingMovies.length !== applicableMovies.length) {
        errors.push("One or more selected movies do not exist.");
      }
    }
  } else {
    // When "all" movies is chosen, ensure any past selections are cleared
    applicableMovies = [];
  }

  // Parse and validate theater restrictions
  let applicableTheaters = [];
  if (data.theaterScope === "selected") {
    if (data.applicableTheaters) {
      const rawTheaters = Array.isArray(data.applicableTheaters)
        ? data.applicableTheaters
        : [data.applicableTheaters];
      applicableTheaters = rawTheaters.filter((id) => isValidObjectId(id));
    }
    if (applicableTheaters.length === 0) {
      errors.push("Please select at least one theater when Specific Selected Theaters is chosen.");
    } else {
      const existingTheaters = await Theater.find({ _id: { $in: applicableTheaters } }, "_id").lean();
      if (existingTheaters.length !== applicableTheaters.length) {
        errors.push("One or more selected theaters do not exist.");
      }
    }
  } else {
    // When "all" theaters is chosen, ensure any past selections are cleared
    applicableTheaters = [];
  }

  if (errors.length > 0) {
    const err = new Error(errors.join(" "));
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    err.validationErrors = errors;
    throw err;
  }

  return {
    title,
    description,
    discountType,
    discountValue,
    maxDiscount: discountType === "percentage" ? maxDiscount : null,
    minBookingAmount,
    applicableMovies,
    applicableTheaters,
    startDate,
    expiryDate,
    status,
  };
}

/**
 * Create a new offer with admin attribution.
 */
async function createOffer(data, adminId, file = null) {
  if (!isValidObjectId(adminId)) {
    const err = new Error(MESSAGES.COMMON.UNAUTHORIZED || "Admin authentication required");
    err.statusCode = HTTP_STATUS.UNAUTHORIZED;
    throw err;
  }

  const sanitized = await validateAndSanitizeOfferInput(data);

  let uploadedPublicId = null;
  if (file && file.buffer) {
    const uploadRes = await cloudinaryService.uploadBuffer(file.buffer, {
      folder: "goldenframes/offers",
      publicId: `offer-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
      resourceType: "image",
    });
    sanitized.image = uploadRes.secure_url;
    sanitized.imagePublicId = uploadRes.public_id;
    uploadedPublicId = uploadRes.public_id;
  } else if (data.image && typeof data.image === "string") {
    sanitized.image = data.image.trim();
  }

  sanitized.createdBy = adminId;

  try {
    const offer = await Offer.create(sanitized);
    return offer;
  } catch (err) {
    if (uploadedPublicId) {
      await cloudinaryService.deleteAsset(uploadedPublicId, { resourceType: "image" });
    }
    throw err;
  }
}

/**
 * Update an existing offer.
 */
async function updateOffer(offerId, data, file = null) {
  if (!isValidObjectId(offerId)) {
    const err = new Error("Invalid offer identifier");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const offer = await Offer.findById(offerId);
  if (!offer) {
    const err = new Error(MESSAGES.OFFER.NOT_FOUND || "Offer not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  const sanitized = await validateAndSanitizeOfferInput(data, {
    existingStartDate: offer.startDate,
  });

  const oldPublicId = offer.imagePublicId;
  let newlyUploadedPublicId = null;
  let shouldDeleteOld = false;

  if (file && file.buffer) {
    const uploadRes = await cloudinaryService.uploadBuffer(file.buffer, {
      folder: "goldenframes/offers",
      publicId: `offer-${offer._id}-${Date.now()}`,
      resourceType: "image",
    });
    sanitized.image = uploadRes.secure_url;
    sanitized.imagePublicId = uploadRes.public_id;
    newlyUploadedPublicId = uploadRes.public_id;
    shouldDeleteOld = Boolean(oldPublicId);
  } else if (data.removeImage === "true") {
    sanitized.image = null;
    sanitized.imagePublicId = null;
    shouldDeleteOld = Boolean(oldPublicId);
  }

  try {
    Object.assign(offer, sanitized);
    await offer.save();
  } catch (err) {
    if (newlyUploadedPublicId) {
      await cloudinaryService.deleteAsset(newlyUploadedPublicId, { resourceType: "image" });
    }
    throw err;
  }

  if (shouldDeleteOld && oldPublicId) {
    await cloudinaryService.deleteAsset(oldPublicId, { resourceType: "image" });
  }

  return offer;
}


async function toggleOfferStatus(offerId) {
  if (!isValidObjectId(offerId)) {
    const err = new Error("Invalid offer identifier");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const offer = await Offer.findById(offerId);
  if (!offer) {
    const err = new Error(MESSAGES.OFFER.NOT_FOUND || "Offer not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  offer.status = offer.status === "active" ? "inactive" : "active";
  await offer.save();

  return {
    id: offer._id,
    status: offer.status,
    title: offer.title,
  };
}

/**
 * Delete an offer.
 */
async function deleteOffer(offerId) {
  if (!isValidObjectId(offerId)) {
    const err = new Error("Invalid offer identifier");
    err.statusCode = HTTP_STATUS.BAD_REQUEST;
    throw err;
  }

  const result = await Offer.findByIdAndDelete(offerId);
  if (!result) {
    const err = new Error(MESSAGES.OFFER.NOT_FOUND || "Offer not found");
    err.statusCode = HTTP_STATUS.NOT_FOUND;
    throw err;
  }

  if (result.imagePublicId) {
    await cloudinaryService.deleteAsset(result.imagePublicId, { resourceType: "image" });
  }

  return true;
}


// offer eligebility 
 
async function getBestEligibleOffer({ show, theaterId, movieId, subtotal }) {
  const eligibleSubtotal = Number(subtotal) || 0;
  if (eligibleSubtotal <= 0) {
    return { offer: null, discount: 0 };
  }

  // Extract reference IDs
  const targetMovieId = (
    movieId ||
    (show?.movie?._id ? show.movie._id : show?.movie) ||
    ""
  ).toString();

  const targetTheaterId = (
    theaterId ||
    (show?.theater?._id ? show.theater._id : show?.theater) ||
    ""
  ).toString();

  const now = new Date();

  // Find all active offers whose time window is valid and minimum subtotal is satisfied
  const activeOffers = await Offer.find({
    status: "active",
    startDate: { $lte: now },
    expiryDate: { $gte: now },
    minBookingAmount: { $lte: eligibleSubtotal },
  })
    .sort({ createdAt: 1 })
    .lean();

  if (!activeOffers || activeOffers.length === 0) {
    return { offer: null, discount: 0 };
  }

  const candidateOffers = [];

  for (const offer of activeOffers) {
    // 1. Movie Restriction Check
    if (Array.isArray(offer.applicableMovies) && offer.applicableMovies.length > 0) {
      if (!targetMovieId) {
        continue; // Disqualified: offer requires specific movie, but no movie is associated
      }
      const hasMovie = offer.applicableMovies.some(
        (mId) => mId.toString() === targetMovieId
      );
      if (!hasMovie) {
        continue; // Disqualified: movie does not match
      }
    }

    // 2. Theater Restriction Check
    if (Array.isArray(offer.applicableTheaters) && offer.applicableTheaters.length > 0) {
      if (!targetTheaterId) {
        continue; // Disqualified: offer requires specific theater, but no theater is associated
      }
      const hasTheater = offer.applicableTheaters.some(
        (tId) => tId.toString() === targetTheaterId
      );
      if (!hasTheater) {
        continue; // Disqualified: theater does not match
      }
    }

    // 3. Discount Calculation
    let calculatedDiscount = 0;
    if (offer.discountType === "percentage") {
      calculatedDiscount = (eligibleSubtotal * offer.discountValue) / 100;
      if (offer.maxDiscount != null && offer.maxDiscount > 0) {
        calculatedDiscount = Math.min(calculatedDiscount, offer.maxDiscount);
      }
    } else if (offer.discountType === "fixed") {
      calculatedDiscount = Math.min(offer.discountValue, eligibleSubtotal);
    }

    // Bounded: discount must never exceed eligibleSubtotal and cannot be negative
    calculatedDiscount = Math.max(0, Math.min(calculatedDiscount, eligibleSubtotal));
    calculatedDiscount = Math.round(calculatedDiscount * 100) / 100;

    if (calculatedDiscount > 0) {
      candidateOffers.push({
        offer,
        discount: calculatedDiscount,
      });
    }
  }

  if (candidateOffers.length === 0) {
    return { offer: null, discount: 0 };
  }

  // 4. Deterministic Sort:

  candidateOffers.sort((a, b) => {
    if (b.discount !== a.discount) {
      return b.discount - a.discount;
    }
    const timeA = new Date(a.offer.createdAt).getTime();
    const timeB = new Date(b.offer.createdAt).getTime();
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return a.offer._id.toString().localeCompare(b.offer._id.toString());
  });

  const best = candidateOffers[0];

  return {
    offer: {
      offerId: best.offer._id,
      title: best.offer.title,
      description: best.offer.description,
      discountType: best.offer.discountType,
      discountValue: best.offer.discountValue,
      appliedDiscount: best.discount,
    },
    discount: best.discount,
  };
}


// * Retrieve active and currently valid promotional offers for customer-facing displays.

async function getActiveValidOffers(limit = 0) {
  const now = new Date();
  let query = Offer.find({
    status: "active",
    startDate: { $lte: now },
    expiryDate: { $gte: now },
  })
    .populate("applicableMovies", "title poster language rating")
    .populate("applicableTheaters", "name city address")
    .sort({ createdAt: -1 });

  if (limit > 0) {
    query = query.limit(limit);
  }

  const offers = await query.lean();

  return offers.map((offer) => {
    let discountDisplay = "";
    if (offer.discountType === "percentage") {
      discountDisplay = `${offer.discountValue}% OFF`;
      if (offer.maxDiscount && offer.maxDiscount > 0) {
        discountDisplay += ` (Up to ₹${offer.maxDiscount})`;
      }
    } else {
      discountDisplay = `₹${offer.discountValue} FLAT OFF`;
    }

    return {
      ...offer,
      discountDisplay,
      isExpired: false,
      isUpcoming: false,
    };
  });
}

module.exports = {
  getOffers,
  getOfferById,
  getSelectableMoviesAndTheaters,
  validateAndSanitizeOfferInput,
  createOffer,
  updateOffer,
  toggleOfferStatus,
  deleteOffer,
  getBestEligibleOffer,
  getActiveValidOffers,
};

