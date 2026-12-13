const mongoose = require("mongoose");
const Coupon = require("../models/coupon");
const CouponUsage = require("../models/couponUsage");
const Booking = require("../models/booking");
const Movie = require("../models/movies");
const Theater = require("../models/theater");
const Show = require("../models/show");
const { validateScheduleDates } = require("../utils/dateValidation");

function toPaise(rupees) {
  return Math.max(0, Math.round(Number(rupees || 0) * 100));
}

function toRupees(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeIdArray(val) {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : [val];
  return arr
    .map((v) => String(v).trim())
    .filter((v) => mongoose.Types.ObjectId.isValid(v))
    .map((v) => new mongoose.Types.ObjectId(v));
}

/**
 * Parse and validate Admin Coupon form payload.
 */
function parseAndValidateCouponPayload(payload = {}, options = {}) {
  const errors = [];
  const fieldErrors = {};
  const addError = (field, msg) => {
    errors.push(msg);
    if (!fieldErrors[field]) fieldErrors[field] = msg;
  };

  const name = String(payload.name || "").trim();
  const code = String(payload.code || "").trim().toUpperCase();
  const description = String(payload.description || "").trim();
  const discountType = String(payload.discountType || "").trim();

  const rawDiscountVal = String(payload.discountValue ?? "").trim();
  const discountValue = rawDiscountVal === "" ? NaN : Number(rawDiscountVal);

  const rawMaxDiscount = String(payload.maxDiscount ?? "").trim();
  const maxDiscount = rawMaxDiscount === "" ? NaN : Number(rawMaxDiscount);

  const rawMinBooking = String(payload.minBookingAmount ?? "").trim();
  const minBookingAmount = rawMinBooking === "" ? NaN : Number(rawMinBooking);

  // Stacking is disabled for MVP
  const allowStacking = false;

  // Max uses per customer is fixed at 1
  const rawMaxUses = payload.maxUsesPerCustomer;
  if (rawMaxUses !== undefined && rawMaxUses !== "" && Number(rawMaxUses) !== 1) {
    addError("maxUsesPerCustomer", "Maximum uses per customer is fixed at 1.");
  }

  const rawUsageLimit = String(payload.usageLimit ?? "").trim();
  const isWholeNumber = /^\d+$/.test(rawUsageLimit);
  const usageLimit = isWholeNumber ? parseInt(rawUsageLimit, 10) : NaN;

  const rawBudget = String(payload.campaignBudget ?? "").trim();
  const campaignBudgetRupees = rawBudget === "" ? NaN : Number(rawBudget);

  const movieScope = payload.movieScope === "selected" ? "selected" : "all";
  const theaterScope = payload.theaterScope === "selected" ? "selected" : "all";
  const applicableMovies =
    movieScope === "selected" ? normalizeIdArray(payload.applicableMovies) : [];
  const applicableTheaters =
    theaterScope === "selected" ? normalizeIdArray(payload.applicableTheaters) : [];
  const firstTimeCustomerOnly =
    payload.firstTimeCustomerOnly === true ||
    payload.firstTimeCustomerOnly === "true" ||
    payload.firstTimeCustomerOnly === "on";
  const {
    startDate,
    expiryDate,
    startError,
    expiryError,
  } = validateScheduleDates({
    rawStartDate: payload.startDate,
    rawExpiryDate: payload.expiryDate,
    existingStartDate: options.existingStartDate || null,
    startRequiredMsg: "Valid start date and time are required.",
    startInvalidMsg: "Valid start date and time are required.",
    expiryRequiredMsg: "Valid end date and time are required.",
    expiryInvalidMsg: "Valid end date and time are required.",
    expiryOrderMsg: "End date and time must be later than start date and time.",
  });
  const status = payload.status === "inactive" ? "inactive" : "active";

  // GoldenFrames-funded coupon (default internal policy)
  const fundingSource = "goldenframes";
  const platformFundingPercent = 100;

  if (!name || name.length < 3 || name.length > 50) {
    addError("name", "Coupon name must be between 3 and 50 characters.");
  }
  if (!code || !/^[A-Z0-9]{4,15}$/.test(code)) {
    addError("code", "Coupon code must be 4–15 alphanumeric characters (letters and numbers only).");
  }
  if (!description || description.length < 10 || description.length > 250) {
    addError("description", "Description must be between 10 and 250 characters.");
  }
  if (!["percentage", "fixed"].includes(discountType)) {
    addError("discountType", "Discount type must be Percentage or Fixed Amount.");
  }
  if (
    !Number.isFinite(discountValue) ||
    discountValue <= 0 ||
    !/^\d+(\.\d{1,2})?$/.test(rawDiscountVal)
  ) {
    addError("discountValue", "Enter a valid positive discount value (up to 2 decimals).");
  } else if (discountType === "percentage" && discountValue > 100) {
    addError("discountValue", "Percentage discount cannot exceed 100%.");
  }

  if (
    !Number.isFinite(maxDiscount) ||
    maxDiscount <= 0 ||
    !/^\d+(\.\d{1,2})?$/.test(rawMaxDiscount)
  ) {
    addError("maxDiscount", "Maximum discount amount must be greater than 0.");
  } else if (discountType === "fixed" && Number.isFinite(discountValue) && discountValue > maxDiscount) {
    addError("maxDiscount", "Maximum discount amount cannot be less than the fixed discount value.");
  }

  if (
    !Number.isFinite(minBookingAmount) ||
    minBookingAmount < 0 ||
    minBookingAmount > 100000 ||
    !/^\d+(\.\d{1,2})?$/.test(rawMinBooking)
  ) {
    addError("minBookingAmount", "Minimum booking amount must be between ₹0 and ₹1,00,000.");
  }

  if (!isWholeNumber || !Number.isInteger(usageLimit) || usageLimit < 1) {
    addError("usageLimit", "Total redemption limit must be a whole number of at least 1.");
  }

  if (
    !Number.isFinite(campaignBudgetRupees) ||
    campaignBudgetRupees <= 0 ||
    !/^\d+(\.\d{1,2})?$/.test(rawBudget)
  ) {
    addError("campaignBudget", "Total campaign budget must be a valid amount greater than 0.");
  } else if (Number.isFinite(maxDiscount) && maxDiscount > campaignBudgetRupees) {
    addError("maxDiscount", "Maximum discount amount cannot exceed the total campaign budget.");
  }

  if (movieScope === "selected" && applicableMovies.length === 0) {
    addError("applicableMovies", "Please select at least one movie.");
  }
  if (theaterScope === "selected" && applicableTheaters.length === 0) {
    addError("applicableTheaters", "Please select at least one theater.");
  }
  if (startError) {
    addError("startDate", startError);
  }
  if (expiryError) {
    addError("expiryDate", expiryError);
  }

  if (errors.length > 0) {
    const err = new Error(errors.join(" "));
    err.statusCode = 400;
    err.validationErrors = errors;
    err.fieldErrors = fieldErrors;
    throw err;
  }

  return {
    name,
    code,
    description,
    discountType,
    discountValue,
    maxDiscount,
    minBookingAmount,
    allowStacking,
    maxUsesPerCustomer: 1, // Fixed at 1
    usageLimit,
    campaignBudgetPaise: toPaise(campaignBudgetRupees),
    movieScope,
    applicableMovies,
    theaterScope,
    applicableTheaters,
    firstTimeCustomerOnly,
    startDate,
    expiryDate,
    fundingSource,
    platformFundingPercent,
    status,
  };
}

/**
 * Get active movies and theaters for Admin Coupon form.
 */
async function getSelectableMoviesAndTheaters() {
  const [movies, theaters] = await Promise.all([
    Movie.find({ isDeleted: { $ne: true } })
      .select("title language")
      .sort({ title: 1 })
      .lean(),
    Theater.find({ isDeleted: { $ne: true } })
      .select("name city")
      .sort({ name: 1 })
      .lean(),
  ]);
  return { movies, theaters };
}

/**
 * Admin: List coupons with summary metrics, search, status filter, sort, and pagination.
 */
async function getAdminCoupons(filters = {}) {
  const {
    search = "",
    status = "all",
    sort = "newest",
    page = 1,
    limit = 10,
  } = filters;

  const now = new Date();
  const query = {};

  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), "i");
    query.$or = [{ code: rx }, { name: rx }, { description: rx }];
  }

  if (status === "active") {
    query.status = "active";
    query.startDate = { $lte: now };
    query.expiryDate = { $gt: now };
  } else if (status === "inactive") {
    query.status = "inactive";
  } else if (status === "expired") {
    query.expiryDate = { $lte: now };
  } else if (status === "upcoming") {
    query.status = "active";
    query.startDate = { $gt: now };
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    budget_desc: { campaignBudgetPaise: -1 },
    usage_desc: { usageCount: -1 },
    expiry_asc: { expiryDate: 1 },
  };
  const sortSpec = sortMap[sort] || sortMap.newest;
  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));

  const [totalCount, allSummaryAgg] = await Promise.all([
    Coupon.countDocuments(query),
    Coupon.aggregate([
      {
        $group: {
          _id: null,
          totalCoupons: { $sum: 1 },
          activeCoupons: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "active"] },
                    { $lte: ["$startDate", now] },
                    { $gt: ["$expiryDate", now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          expiredCoupons: {
            $sum: { $cond: [{ $lte: ["$expiryDate", now] }, 1, 0] },
          },
          totalRedemptions: { $sum: { $ifNull: ["$usageCount", 0] } },
          totalPromotionalBudgetPaise: {
            $sum: { $ifNull: ["$campaignBudgetPaise", 0] },
          },
        },
      },
    ]),
  ]);

  const totalPages = Math.ceil(totalCount / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const rawCoupons = await Coupon.find(query)
    .sort(sortSpec)
    .skip((parsedPage - 1) * parsedLimit)
    .limit(parsedLimit)
    .lean();

  const couponIds = rawCoupons.map((c) => c._id);
  const usedInUsage = couponIds.length
    ? await CouponUsage.distinct("coupon", { coupon: { $in: couponIds } })
    : [];
  const usedInBookings = couponIds.length
    ? await Booking.distinct("coupon.couponId", {
        "coupon.couponId": { $in: couponIds },
      })
    : [];
  const referencedSet = new Set([
    ...usedInUsage.map(String),
    ...usedInBookings.map(String),
  ]);

  const coupons = rawCoupons.map((c) => {
    const remainingBudgetPaise = Math.max(
      0,
      (c.campaignBudgetPaise || 0) -
        (c.reservedBudgetPaise || 0) -
        (c.spentBudgetPaise || 0)
    );
    const isExpired = new Date(c.expiryDate) <= now;
    const isUpcoming = new Date(c.startDate) > now;
    let computedStatus = "Inactive";
    if (isExpired) {
      computedStatus = "Expired";
    } else if (c.status === "active") {
      computedStatus = isUpcoming ? "Upcoming" : "Active";
    }

    return {
      ...c,
      remainingBudgetPaise,
      isExpired,
      isUpcoming,
      computedStatus,
      canDelete: !referencedSet.has(String(c._id)),
    };
  });

  const stats = allSummaryAgg[0] || {
    totalCoupons: 0,
    activeCoupons: 0,
    expiredCoupons: 0,
    totalRedemptions: 0,
    totalPromotionalBudgetPaise: 0,
  };

  return {
    coupons,
    stats,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total: totalCount,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Admin: Create a new coupon.
 */
async function createCoupon(payload, adminId) {
  const data = parseAndValidateCouponPayload(payload);

  const existing = await Coupon.findOne({ code: data.code }).lean();
  if (existing) {
    const err = new Error(`Coupon code '${data.code}' already exists.`);
    err.statusCode = 409;
    err.fieldErrors = { code: `Coupon code '${data.code}' already exists.` };
    throw err;
  }

  return Coupon.create({
    ...data,
    createdBy: adminId,
  });
}

/**
 * Admin: Get coupon details + reference check.
 */
async function getCouponDetails(couponId) {
  if (!couponId || !mongoose.Types.ObjectId.isValid(couponId)) {
    const err = new Error("Invalid coupon ID");
    err.statusCode = 400;
    throw err;
  }

  const coupon = await Coupon.findById(couponId)
    .populate("applicableMovies", "title")
    .populate("applicableTheaters", "name city")
    .populate("createdBy", "name email")
    .lean();

  if (!coupon) {
    const err = new Error("Coupon not found");
    err.statusCode = 404;
    throw err;
  }

  const [hasUsage, hasBookings] = await Promise.all([
    CouponUsage.exists({ coupon: coupon._id }),
    Booking.exists({ "coupon.couponId": coupon._id }),
  ]);

  const remainingBudgetPaise = Math.max(
    0,
    (coupon.campaignBudgetPaise || 0) -
      (coupon.reservedBudgetPaise || 0) -
      (coupon.spentBudgetPaise || 0)
  );

  return {
    ...coupon,
    remainingBudgetPaise,
    canDelete: !hasUsage && !hasBookings,
  };
}

/**
 * Admin: Update an existing coupon.
 */
async function updateCoupon(couponId, payload, adminId) {
  if (!couponId || !mongoose.Types.ObjectId.isValid(couponId)) {
    const err = new Error("Invalid coupon ID");
    err.statusCode = 400;
    throw err;
  }

  const coupon = await Coupon.findById(couponId);
  if (!coupon) {
    const err = new Error("Coupon not found");
    err.statusCode = 404;
    throw err;
  }

  const data = parseAndValidateCouponPayload(payload, {
    existingStartDate: coupon.startDate,
  });

  if (data.code !== coupon.code) {
    const duplicate = await Coupon.findOne({
      code: data.code,
      _id: { $ne: coupon._id },
    }).lean();
    if (duplicate) {
      const err = new Error(`Coupon code '${data.code}' is already in use.`);
      err.statusCode = 409;
      err.fieldErrors = { code: `Coupon code '${data.code}' is already in use.` };
      throw err;
    }
  }

  if (data.usageLimit < coupon.usageCount) {
    const err = new Error(
      `Total redemption limit (${data.usageLimit}) cannot be less than already used count (${coupon.usageCount}).`
    );
    err.statusCode = 400;
    err.fieldErrors = { usageLimit: err.message };
    throw err;
  }

  const committedPaise =
    (coupon.reservedBudgetPaise || 0) + (coupon.spentBudgetPaise || 0);
  if (data.campaignBudgetPaise < committedPaise) {
    const err = new Error(
      `Campaign budget cannot be less than already reserved + spent budget (₹${toRupees(committedPaise).toFixed(2)}).`
    );
    err.statusCode = 400;
    err.fieldErrors = { campaignBudget: err.message };
    throw err;
  }

  Object.assign(coupon, data, { updatedBy: adminId });
  await coupon.save();
  return coupon;
}

/**
 * Admin: Activate or deactivate coupon.
 */
async function toggleCouponStatus(couponId, adminId) {
  if (!couponId || !mongoose.Types.ObjectId.isValid(couponId)) {
    const err = new Error("Invalid coupon ID");
    err.statusCode = 400;
    throw err;
  }

  const coupon = await Coupon.findById(couponId);
  if (!coupon) {
    const err = new Error("Coupon not found");
    err.statusCode = 404;
    throw err;
  }

  coupon.status = coupon.status === "active" ? "inactive" : "active";
  coupon.updatedBy = adminId;
  await coupon.save();
  return coupon;
}

/**
 * Admin: Delete coupon only when unreferenced by bookings or usage records.
 */
async function deleteCoupon(couponId) {
  if (!couponId || !mongoose.Types.ObjectId.isValid(couponId)) {
    const err = new Error("Invalid coupon ID");
    err.statusCode = 400;
    throw err;
  }

  const [hasUsage, hasBookings] = await Promise.all([
    CouponUsage.exists({ coupon: couponId }),
    Booking.exists({ "coupon.couponId": couponId }),
  ]);

  if (hasUsage || hasBookings) {
    const err = new Error(
      "Cannot delete this coupon because it is referenced by historical bookings or usage records. Deactivate it instead."
    );
    err.statusCode = 409;
    throw err;
  }

  const deleted = await Coupon.findByIdAndDelete(couponId);
  if (!deleted) {
    const err = new Error("Coupon not found");
    err.statusCode = 404;
    throw err;
  }
  return deleted;
}

/**
 * Admin: Get paginated usage history for a coupon.
 */
async function getCouponUsageHistory(couponId, { page = 1, limit = 15 } = {}) {
  if (!couponId || !mongoose.Types.ObjectId.isValid(couponId)) {
    const err = new Error("Invalid coupon ID");
    err.statusCode = 400;
    throw err;
  }

  const parsedLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));
  const total = await CouponUsage.countDocuments({ coupon: couponId });
  const totalPages = Math.ceil(total / parsedLimit) || 1;
  const parsedPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

  const usages = await CouponUsage.find({ coupon: couponId })
    .populate("customer", "name email phone")
    .populate("booking", "bookingReference totalAmount bookingStatus paymentStatus")
    .sort({ createdAt: -1 })
    .skip((parsedPage - 1) * parsedLimit)
    .limit(parsedLimit)
    .lean();

  return {
    usages,
    pagination: {
      currentPage: parsedPage,
      totalPages,
      total,
      hasNextPage: parsedPage < totalPages,
      hasPrevPage: parsedPage > 1,
    },
  };
}

/**
 * Backend 10-step coupon validation and discount calculation.
 * Never trusts frontend-supplied amounts or eligibility flags.
 */
async function validateAndCalculateCoupon({ code, booking, userId }) {
  const normCode = String(code || "").trim().toUpperCase();
  if (!normCode) {
    const err = new Error("Please enter a coupon code.");
    err.statusCode = 400;
    throw err;
  }

  // 1. Exists and active
  const coupon = await Coupon.findOne({ code: normCode }).lean();
  if (!coupon) {
    const err = new Error("Invalid coupon code.");
    err.statusCode = 404;
    throw err;
  }
  if (coupon.status !== "active") {
    const err = new Error("This coupon is currently inactive.");
    err.statusCode = 400;
    throw err;
  }

  // 2. Validity period
  const now = new Date();
  if (new Date(coupon.startDate) > now) {
    const err = new Error("This coupon is not active yet.");
    err.statusCode = 400;
    throw err;
  }
  if (new Date(coupon.expiryDate) <= now) {
    const err = new Error("This coupon has expired.");
    err.statusCode = 400;
    throw err;
  }

  // 10. Reject stacking with other coupons or offers
  if (booking.coupon && booking.coupon.couponId) {
    const err = new Error("Only one coupon can be applied per booking.");
    err.statusCode = 400;
    throw err;
  }
  if (!coupon.allowStacking && booking.offer && booking.offer.offerId && booking.discount > 0) {
    const err = new Error(
      "This coupon cannot be combined with an active promotional offer."
    );
    err.statusCode = 400;
    throw err;
  }

  // 3. Minimum booking amount
  const subtotalRupees = Number(booking.subtotal || 0);
  if (subtotalRupees < Number(coupon.minBookingAmount || 0)) {
    const err = new Error(
      `Minimum booking amount of ₹${Number(coupon.minBookingAmount).toFixed(2)} is required to use this coupon.`
    );
    err.statusCode = 400;
    throw err;
  }

  // 4 & 5. Backend discount calculation (integer paise) + max discount cap
  const subtotalPaise = toPaise(subtotalRupees);
  const maxDiscountPaise = toPaise(coupon.maxDiscount);
  let rawDiscountPaise = 0;
  if (coupon.discountType === "percentage") {
    rawDiscountPaise = Math.round((subtotalPaise * Number(coupon.discountValue)) / 100);
  } else {
    rawDiscountPaise = toPaise(coupon.discountValue);
  }
  const discountPaise = Math.max(
    0,
    Math.min(rawDiscountPaise, maxDiscountPaise, subtotalPaise)
  );
  if (discountPaise <= 0) {
    const err = new Error("Coupon discount is not applicable to this booking.");
    err.statusCode = 400;
    throw err;
  }

  // 6. One-use-per-customer enforcement
  const alreadyRedeemed = await CouponUsage.exists({
    coupon: coupon._id,
    customer: userId,
    redemptionStatus: "redeemed",
  });
  if (alreadyRedeemed) {
    const err = new Error(
      "You have already used this coupon. Each customer can only use it once."
    );
    err.statusCode = 400;
    throw err;
  }

  // 7. Total redemption availability
  if ((coupon.usageCount || 0) >= coupon.usageLimit) {
    const err = new Error("This coupon has reached its total redemption limit.");
    err.statusCode = 400;
    throw err;
  }

  // 8. Remaining campaign budget check
  const remainingBudgetPaise = Math.max(
    0,
    (coupon.campaignBudgetPaise || 0) -
      (coupon.reservedBudgetPaise || 0) -
      (coupon.spentBudgetPaise || 0)
  );
  if (remainingBudgetPaise < discountPaise) {
    const err = new Error(
      "This coupon's promotional budget has been exhausted."
    );
    err.statusCode = 400;
    throw err;
  }

  // 9. Movie, theater, and optional first-time customer eligibility
  const showDoc = await Show.findById(booking.show).select("movie").lean();
  const movieId = showDoc && showDoc.movie ? String(showDoc.movie) : null;
  const theaterId = booking.theater ? String(booking.theater) : null;

  if (coupon.movieScope === "selected") {
    const allowedMovies = new Set((coupon.applicableMovies || []).map(String));
    if (!movieId || !allowedMovies.has(movieId)) {
      const err = new Error("This coupon is not valid for the selected movie.");
      err.statusCode = 400;
      throw err;
    }
  }

  if (coupon.theaterScope === "selected") {
    const allowedTheaters = new Set((coupon.applicableTheaters || []).map(String));
    if (!theaterId || !allowedTheaters.has(theaterId)) {
      const err = new Error("This coupon is not valid for the selected theater.");
      err.statusCode = 400;
      throw err;
    }
  }

  if (coupon.firstTimeCustomerOnly) {
    const hasCompletedBooking = await Booking.exists({
      user: userId,
      _id: { $ne: booking._id },
      bookingStatus: "confirmed",
      paymentStatus: "completed",
    });
    if (hasCompletedBooking) {
      const err = new Error("This coupon is valid only for first-time customers.");
      err.statusCode = 400;
      throw err;
    }
  }

  return {
    coupon,
    discountPaise,
    discountRupees: toRupees(discountPaise),
  };
}

/**
 * Apply a coupon to a pending booking before payment.
 */
async function applyCouponToBooking({ code, bookingId, userId }) {
  const booking = await Booking.findOne({ _id: bookingId, user: userId });
  if (!booking) {
    const err = new Error("Booking not found.");
    err.statusCode = 404;
    throw err;
  }
  if (booking.bookingStatus !== "pending" || booking.paymentStatus !== "pending") {
    const err = new Error("Coupons can only be applied to pending bookings.");
    err.statusCode = 400;
    throw err;
  }
  if (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= new Date()) {
    const err = new Error("Your seat hold has expired. Please select seats again.");
    err.statusCode = 409;
    throw err;
  }

  const { coupon, discountPaise, discountRupees } = await validateAndCalculateCoupon({
    code,
    booking,
    userId,
  });

  booking.discount = discountRupees;
  booking.totalAmount = Math.max(
    0,
    Number(booking.subtotal || 0) - discountRupees + Number(booking.convenienceFee || 0)
  );
  booking.coupon = {
    couponId: coupon._id,
    code: coupon.code,
    name: coupon.name,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    appliedDiscount: discountRupees,
    appliedDiscountPaise: discountPaise,
    fundingSource: coupon.fundingSource || "goldenframes",
  };

  // Clear stale Razorpay orderId if totalAmount changed
  if (booking.paymentDetails && booking.paymentDetails.razorpay) {
    booking.paymentDetails.razorpay.orderId = null;
  }

  await booking.save();
  return booking;
}

/**
 * Remove applied coupon from a pending booking.
 */
async function removeCouponFromBooking({ bookingId, userId }) {
  const booking = await Booking.findOne({ _id: bookingId, user: userId });
  if (!booking) {
    const err = new Error("Booking not found.");
    err.statusCode = 404;
    throw err;
  }
  if (booking.bookingStatus !== "pending" || booking.paymentStatus !== "pending") {
    const err = new Error("Coupons can only be removed from pending bookings.");
    err.statusCode = 400;
    throw err;
  }

  await releaseCouponReservationForBooking(booking._id, "cancelled");

  booking.coupon = {
    couponId: null,
    code: null,
    name: null,
    discountType: null,
    discountValue: 0,
    appliedDiscount: 0,
    appliedDiscountPaise: 0,
    fundingSource: null,
  };
  booking.discount = 0;
  booking.totalAmount = Math.max(
    0,
    Number(booking.subtotal || 0) + Number(booking.convenienceFee || 0)
  );

  if (booking.paymentDetails && booking.paymentDetails.razorpay) {
    booking.paymentDetails.razorpay.orderId = null;
  }

  await booking.save();
  return booking;
}

/**
 * Reserve campaign budget atomically during payment initiation.
 * Idempotent: safe if called multiple times for the same booking.
 */
async function reserveCouponBudgetForBooking(bookingOrId, userId) {
  const booking =
    bookingOrId && bookingOrId._id
      ? bookingOrId
      : await Booking.findById(bookingOrId);

  if (!booking || !booking.coupon || !booking.coupon.couponId) {
    return { skipped: true };
  }

  const existingUsage = await CouponUsage.findOne({ booking: booking._id });
  if (existingUsage) {
    if (existingUsage.reservationStatus === "reserved" || existingUsage.reservationStatus === "consumed") {
      return { alreadyReserved: true, usage: existingUsage };
    }
    // If previously released, remove stale record before re-reserving
    await CouponUsage.deleteOne({ _id: existingUsage._id, reservationStatus: "released" });
  }

  const couponId = booking.coupon.couponId;
  const discountPaise =
    booking.coupon.appliedDiscountPaise || toPaise(booking.coupon.appliedDiscount || booking.discount);
  const now = new Date();

  const alreadyRedeemed = await CouponUsage.exists({
    coupon: couponId,
    customer: userId || booking.user,
    redemptionStatus: "redeemed",
  });
  if (alreadyRedeemed) {
    const err = new Error("You have already redeemed this coupon.");
    err.statusCode = 409;
    throw err;
  }

  // Atomic budget & limit check + reservation
  const reservedCoupon = await Coupon.findOneAndUpdate(
    {
      _id: couponId,
      status: "active",
      startDate: { $lte: now },
      expiryDate: { $gt: now },
      $expr: {
        $and: [
          { $lt: ["$usageCount", "$usageLimit"] },
          {
            $lte: [
              { $add: ["$reservedBudgetPaise", "$spentBudgetPaise", discountPaise] },
              "$campaignBudgetPaise",
            ],
          },
        ],
      },
    },
    { $inc: { reservedBudgetPaise: discountPaise } },
    { new: true }
  );

  if (!reservedCoupon) {
    const err = new Error(
      "Coupon budget or redemption limit is no longer available."
    );
    err.statusCode = 409;
    throw err;
  }

  try {
    const usage = await CouponUsage.create({
      coupon: couponId,
      couponCode: booking.coupon.code,
      customer: userId || booking.user,
      booking: booking._id,
      bookingReference: booking.bookingReference,
      discountAmountPaise: discountPaise,
      fundingSource: booking.coupon.fundingSource || "goldenframes",
      reservationStatus: "reserved",
      redemptionStatus: "pending",
      reservedAt: now,
      idempotencyKey: `CU-${booking._id}`,
    });
    return { reserved: true, usage };
  } catch (err) {
    // Rollback reservation on creation failure
    await Coupon.updateOne(
      { _id: couponId, reservedBudgetPaise: { $gte: discountPaise } },
      { $inc: { reservedBudgetPaise: -discountPaise } }
    );
    if (err.code === 11000) {
      const existing = await CouponUsage.findOne({ booking: booking._id });
      if (existing) return { alreadyReserved: true, usage: existing };
    }
    throw err;
  }
}

/**
 * Convert reserved budget to spent budget and record redemption after payment verification.
 * Idempotent across duplicate Razorpay callbacks/webhooks.
 */
async function consumeCouponRedemptionForBooking(bookingOrId) {
  const booking =
    bookingOrId && bookingOrId._id
      ? bookingOrId
      : await Booking.findById(bookingOrId);

  if (!booking || !booking.coupon || !booking.coupon.couponId) {
    return { skipped: true };
  }

  const now = new Date();

  // Ensure reservation exists (handles direct wallet/simulated payments)
  let usage = await CouponUsage.findOne({ booking: booking._id });
  if (!usage) {
    await reserveCouponBudgetForBooking(booking, booking.user);
    usage = await CouponUsage.findOne({ booking: booking._id });
  }

  if (!usage) {
    return { skipped: true };
  }

  if (usage.reservationStatus === "consumed" && usage.redemptionStatus === "redeemed") {
    return { alreadyConsumed: true, usage };
  }

  // Atomic transition from reserved -> consumed
  const updatedUsage = await CouponUsage.findOneAndUpdate(
    {
      _id: usage._id,
      reservationStatus: "reserved",
    },
    {
      $set: {
        reservationStatus: "consumed",
        redemptionStatus: "redeemed",
        redeemedAt: now,
      },
    },
    { new: true }
  );

  if (!updatedUsage) {
    return { alreadyConsumed: true };
  }

  const discountPaise = updatedUsage.discountAmountPaise;
  await Coupon.updateOne(
    { _id: updatedUsage.coupon },
    {
      $inc: {
        reservedBudgetPaise: -discountPaise,
        spentBudgetPaise: discountPaise,
        usageCount: 1,
      },
    }
  );

  return { consumed: true, usage: updatedUsage };
}

/**
 * Release reserved budget when payment fails, hold expires, or pending booking is cancelled.
 * Idempotent: only decrements reservedBudgetPaise if transitioning from 'reserved' -> 'released'.
 */
async function releaseCouponReservationForBooking(bookingId, redemptionStatus = "failed") {
  if (!bookingId) return { skipped: true };

  const validStatus = ["failed", "expired", "cancelled"].includes(redemptionStatus)
    ? redemptionStatus
    : "failed";

  const releasedUsage = await CouponUsage.findOneAndUpdate(
    {
      booking: bookingId,
      reservationStatus: "reserved",
    },
    {
      $set: {
        reservationStatus: "released",
        redemptionStatus: validStatus,
        releasedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!releasedUsage) {
    return { skipped: true };
  }

  await Coupon.updateOne(
    {
      _id: releasedUsage.coupon,
      reservedBudgetPaise: { $gte: releasedUsage.discountAmountPaise },
    },
    {
      $inc: {
        reservedBudgetPaise: -releasedUsage.discountAmountPaise,
      },
    }
  );

  return { released: true, usage: releasedUsage };
}

/**
 * List coupons eligible for a specific pending booking owned by userId.
 * Returns sanitized public coupon objects with estimated discount in rupees.
 */
async function getAvailableCouponsForBooking({ bookingId, userId }) {
  if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
    const err = new Error("Invalid booking ID.");
    err.statusCode = 400;
    throw err;
  }

  const booking = await Booking.findOne({ _id: bookingId, user: userId }).lean();
  if (!booking) {
    const err = new Error("Booking not found.");
    err.statusCode = 404;
    throw err;
  }
  if (booking.bookingStatus !== "pending" || booking.paymentStatus !== "pending") {
    const err = new Error("Coupons are only available for pending bookings.");
    err.statusCode = 400;
    throw err;
  }
  const now = new Date();
  if (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= now) {
    const err = new Error("Your seat hold has expired.");
    err.statusCode = 409;
    throw err;
  }

  const [activeCoupons, showDoc, redeemedUsageDocs, hasPriorBooking] = await Promise.all([
    Coupon.find({
      status: "active",
      startDate: { $lte: now },
      expiryDate: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean(),
    Show.findById(booking.show).select("movie").lean(),
    CouponUsage.find({
      customer: userId,
      redemptionStatus: "redeemed",
    })
      .select("coupon")
      .lean(),
    Booking.exists({
      user: userId,
      _id: { $ne: booking._id },
      bookingStatus: "confirmed",
      paymentStatus: "completed",
    }),
  ]);

  const movieId = showDoc && showDoc.movie ? String(showDoc.movie) : null;
  const theaterId = booking.theater ? String(booking.theater) : null;
  const redeemedSet = new Set(redeemedUsageDocs.map((u) => String(u.coupon)));
  const subtotalRupees = Number(booking.subtotal || 0);
  const subtotalPaise = toPaise(subtotalRupees);
  const hasActiveOffer =
    Boolean(booking.offer && booking.offer.offerId && booking.discount > 0 && !(booking.coupon && booking.coupon.couponId));
  const appliedCouponId = booking.coupon && booking.coupon.couponId ? String(booking.coupon.couponId) : null;

  const eligibleCoupons = [];

  for (const c of activeCoupons) {
    // 1. Total redemption limit
    if ((c.usageCount || 0) >= c.usageLimit) continue;

    // 2. Customer already redeemed
    if (redeemedSet.has(String(c._id))) continue;

    // 3. Anti-stacking with active offer
    if (!c.allowStacking && hasActiveOffer) continue;

    // 4. Movie & Theater eligibility
    if (c.movieScope === "selected") {
      const allowedMovies = new Set((c.applicableMovies || []).map(String));
      if (!movieId || !allowedMovies.has(movieId)) continue;
    }
    if (c.theaterScope === "selected") {
      const allowedTheaters = new Set((c.applicableTheaters || []).map(String));
      if (!theaterId || !allowedTheaters.has(theaterId)) continue;
    }

    // 5. First-time customer restriction
    if (c.firstTimeCustomerOnly && hasPriorBooking) continue;

    // 6. Minimum booking amount
    if (subtotalRupees < Number(c.minBookingAmount || 0)) continue;

    // 7. Calculate discount in integer paise
    const maxDiscountPaise = toPaise(c.maxDiscount);
    const rawDiscountPaise =
      c.discountType === "percentage"
        ? Math.round((subtotalPaise * Number(c.discountValue)) / 100)
        : toPaise(c.discountValue);
    const discountPaise = Math.max(0, Math.min(rawDiscountPaise, maxDiscountPaise, subtotalPaise));
    if (discountPaise <= 0) continue;

    // 8. Remaining campaign budget check
    const remainingBudgetPaise = Math.max(
      0,
      (c.campaignBudgetPaise || 0) -
        (c.reservedBudgetPaise || 0) -
        (c.spentBudgetPaise || 0)
    );
    if (remainingBudgetPaise < discountPaise) continue;

    eligibleCoupons.push({
      _id: c._id,
      name: c.name,
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      maxDiscount: c.maxDiscount,
      minBookingAmount: c.minBookingAmount,
      expiryDate: c.expiryDate,
      movieScope: c.movieScope,
      theaterScope: c.theaterScope,
      firstTimeCustomerOnly: Boolean(c.firstTimeCustomerOnly),
      estimatedDiscountRupees: toRupees(discountPaise),
      isApplied: appliedCouponId === String(c._id),
    });
  }

  return eligibleCoupons;
}

module.exports = {
  getSelectableMoviesAndTheaters,
  getAdminCoupons,
  createCoupon,
  getCouponDetails,
  updateCoupon,
  toggleCouponStatus,
  deleteCoupon,
  getCouponUsageHistory,
  getAvailableCouponsForBooking,
  validateAndCalculateCoupon,
  applyCouponToBooking,
  removeCouponFromBooking,
  reserveCouponBudgetForBooking,
  consumeCouponRedemptionForBooking,
  releaseCouponReservationForBooking,
};
