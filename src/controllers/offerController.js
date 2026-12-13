const offerService = require("../services/offerService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

/**
 * Render the Offers Management list page with statistics, table, search, and pagination.
 */
exports.renderOffersList = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = "", status = "all", success = "", error = "" } = req.query;

    const data = await offerService.getOffers({
      page,
      limit,
      search,
      status,
    });

    return res.render("admin/offers/index", {
      title: "Offers Management — GoldenFrames Admin",
      currentPage: "offers",
      admin: req.session.admin || {},
      offers: data.offers,
      stats: data.stats,
      pagination: data.pagination,
      filter: data.filter,
      successMessage: success || (req.flash ? req.flash("success")[0] : null) || null,
      errorMessage: error || (req.flash ? req.flash("error")[0] : null) || null,
    });
  } catch (err) {
    console.error("renderOffersList error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("admin/offers/index", {
      title: "Offers Management — GoldenFrames Admin",
      currentPage: "offers",
      admin: req.session.admin || {},
      offers: [],
      stats: { total: 0, active: 0, inactive: 0, expired: 0, upcoming: 0 },
      pagination: { page: 1, limit: 10, total: 0, pages: 1 },
      filter: { search: "", status: "all" },
      successMessage: null,
      errorMessage: err.message || MESSAGES.OFFER.FETCH_FAILED,
    });
  }
};

/**
 * Render the Create Offer form with movies and theaters populated from MongoDB.
 */
exports.renderCreateOffer = async (req, res) => {
  try {
    const { movies, theaters } = await offerService.getSelectableMoviesAndTheaters();

    return res.render("admin/offers/create", {
      title: "Create Offer — GoldenFrames Admin",
      currentPage: "offers",
      admin: req.session.admin || {},
      movies,
      theaters,
      formData: {},
      validationErrors: [],
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderCreateOffer error:", err);
    return res.redirect("/admin/offers?error=" + encodeURIComponent("Failed to load offer creation form"));
  }
};

/**
 * Validate and create a new promotional offer.
 */
exports.createOffer = async (req, res) => {
  const adminId = req.session?.admin?._id || req.session?.admin?.id || req.admin?._id;
  const isAjax = req.xhr || req.headers.accept?.includes("application/json") || req.is("json");

  if (!adminId) {
    if (isAjax) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Admin authentication required. Please login again.",
      });
    }
    return res.status(HTTP_STATUS.UNAUTHORIZED).redirect("/admin/login");
  }

  try {
    const offer = await offerService.createOffer(req.body, adminId, req.file);
    const successMsg = MESSAGES.OFFER.CREATED || "Promotional offer created successfully.";

    if (isAjax) {
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: successMsg,
        offerId: offer._id,
        redirectUrl: "/admin/offers?success=" + encodeURIComponent(successMsg),
      });
    }

    return res.redirect("/admin/offers?success=" + encodeURIComponent(successMsg));
  } catch (err) {
    console.error("createOffer error:", err.message);

    if (isAjax) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || "Failed to create offer. Please check the form errors.",
        errors: err.validationErrors || [err.message],
      });
    }

    try {
      const { movies, theaters } = await offerService.getSelectableMoviesAndTheaters();
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("admin/offers/create", {
        title: "Create Offer — GoldenFrames Admin",
        currentPage: "offers",
        admin: req.session.admin || {},
        movies,
        theaters,
        formData: req.body,
        validationErrors: err.validationErrors || [err.message],
        errorMessage: err.message || "Failed to create offer. Please check the form errors.",
      });
    } catch (e) {
      return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message));
    }
  }
};

/**
 * Retrieve offer details (JSON or view).
 */
exports.getOfferDetails = async (req, res) => {
  try {
    const offer = await offerService.getOfferById(req.params.id);

    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        offer,
      });
    }

    return res.render("admin/offers/details", {
      title: `${offer.title} — Offer Details | GoldenFrames Admin`,
      currentPage: "offers",
      admin: req.session.admin || {},
      offer,
    });
  } catch (err) {
    console.error("getOfferDetails error:", err.message);
    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: err.message || MESSAGES.OFFER.NOT_FOUND,
      });
    }
    return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message));
  }
};

/**
 * Render edit form with pre-populated values and populated selector lists.
 */
exports.renderEditOffer = async (req, res) => {
  try {
    const [offer, { movies, theaters }] = await Promise.all([
      offerService.getOfferById(req.params.id),
      offerService.getSelectableMoviesAndTheaters(),
    ]);

    return res.render("admin/offers/edit", {
      title: `Edit ${offer.title} — GoldenFrames Admin`,
      currentPage: "offers",
      admin: req.session.admin || {},
      offer,
      movies,
      theaters,
      validationErrors: [],
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderEditOffer error:", err.message);
    return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message || MESSAGES.OFFER.NOT_FOUND));
  }
};

/**
 * Update an existing offer.
 */
exports.updateOffer = async (req, res) => {
  const isAjax = req.xhr || req.headers.accept?.includes("application/json") || req.is("json");

  try {
    await offerService.updateOffer(req.params.id, req.body, req.file);
    const successMsg = MESSAGES.OFFER.UPDATED || "Offer updated successfully";

    if (isAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: successMsg,
        redirectUrl: "/admin/offers?success=" + encodeURIComponent(successMsg),
      });
    }

    return res.redirect("/admin/offers?success=" + encodeURIComponent(successMsg));
  } catch (err) {
    console.error("updateOffer error:", err.message);

    if (isAjax) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || "Failed to update offer. Please review form entries.",
        errors: err.validationErrors || [err.message],
      });
    }

    try {
      const { movies, theaters } = await offerService.getSelectableMoviesAndTheaters();
      const existingOffer = await offerService.getOfferById(req.params.id);

      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("admin/offers/edit", {
        title: "Edit Offer — GoldenFrames Admin",
        currentPage: "offers",
        admin: req.session.admin || {},
        offer: {
          ...existingOffer,
          ...req.body,
          _id: req.params.id,
          image: existingOffer.image,
        },
        movies,
        theaters,
        validationErrors: err.validationErrors || [err.message],
        errorMessage: err.message || "Failed to update offer. Please review form entries.",
      });
    } catch (e) {
      return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message));
    }
  }
};

/**
 * Toggle active/inactive status.
 */
exports.toggleOfferStatus = async (req, res) => {
  try {
    const result = await offerService.toggleOfferStatus(req.params.id);

    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: MESSAGES.OFFER.STATUS_UPDATED || "Offer status updated successfully",
        data: result,
      });
    }

    return res.redirect("/admin/offers?success=" + encodeURIComponent(`Offer '${result.title}' is now ${result.status}`));
  } catch (err) {
    console.error("toggleOfferStatus error:", err.message);
    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || "Failed to update offer status",
      });
    }
    return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message));
  }
};

/**
 * Delete an offer.
 */
exports.deleteOffer = async (req, res) => {
  try {
    await offerService.deleteOffer(req.params.id);

    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: MESSAGES.OFFER.DELETED || "Offer deleted successfully",
      });
    }

    return res.redirect("/admin/offers?success=" + encodeURIComponent(MESSAGES.OFFER.DELETED || "Offer deleted successfully"));
  } catch (err) {
    console.error("deleteOffer error:", err.message);
    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
      return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || "Failed to delete offer",
      });
    }
    return res.redirect("/admin/offers?error=" + encodeURIComponent(err.message));
  }
};
