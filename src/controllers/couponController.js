const couponService = require("../services/couponService");
const HTTP_STATUS = require("../constants/statusCodes");

function getAuthAdminId(req) {
  return req.session?.admin?._id || req.session?.admin?.id || req.admin?._id || null;
}

function getAuthUserId(req) {
  return (
    req.session?.user?.id ||
    req.session?.user?._id ||
    req.session?.userId ||
    req.user?._id ||
    req.user?.id ||
    null
  );
}

// =========================================================================
// ADMIN COUPON MANAGEMENT
// =========================================================================

exports.renderCouponsList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      status = "all",
      sort = "newest",
      success = "",
      error = "",
    } = req.query;

    const data = await couponService.getAdminCoupons({
      page,
      limit,
      search,
      status,
      sort,
    });

    return res.render("admin/coupons/index", {
      title: "Coupon Management — GoldenFrames Admin",
      currentPage: "coupons",
      coupons: data.coupons,
      stats: data.stats,
      pagination: data.pagination,
      filters: { search, status, sort },
      successMessage: success || null,
      errorMessage: error || null,
    });
  } catch (err) {
    console.error("renderCouponsList error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("admin/coupons/index", {
      title: "Coupon Management — GoldenFrames Admin",
      currentPage: "coupons",
      coupons: [],
      stats: {
        totalCoupons: 0,
        activeCoupons: 0,
        expiredCoupons: 0,
        totalRedemptions: 0,
        totalPromotionalBudgetPaise: 0,
      },
      pagination: { currentPage: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false },
      filters: { search: "", status: "all", sort: "newest" },
      successMessage: null,
      errorMessage: err.message || "Failed to load coupons",
    });
  }
};

exports.renderCreateCoupon = async (req, res) => {
  try {
    const { movies, theaters } = await couponService.getSelectableMoviesAndTheaters();
    return res.render("admin/coupons/create", {
      title: "Create Coupon — GoldenFrames Admin",
      currentPage: "coupons",
      mode: "create",
      coupon: null,
      movies,
      theaters,
      formData: {},
      fieldErrors: {},
      errorMessage: null,
    });
  } catch (err) {
    console.error("renderCreateCoupon error:", err);
    return res.redirect("/admin/coupons?error=" + encodeURIComponent("Failed to load coupon form"));
  }
};

exports.createCoupon = async (req, res) => {
  const adminId = getAuthAdminId(req);
  if (!adminId) {
    return res.redirect("/admin/login");
  }

  try {
    await couponService.createCoupon(req.body, adminId);
    return res.redirect(
      "/admin/coupons?success=" + encodeURIComponent("Coupon created successfully.")
    );
  } catch (err) {
    const { movies, theaters } = await couponService.getSelectableMoviesAndTheaters();
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("admin/coupons/create", {
      title: "Create Coupon — GoldenFrames Admin",
      currentPage: "coupons",
      mode: "create",
      coupon: null,
      movies,
      theaters,
      formData: req.body,
      fieldErrors: err.fieldErrors || {},
      errorMessage: err.message || "Failed to create coupon",
    });
  }
};

exports.renderEditCoupon = async (req, res) => {
  try {
    const [coupon, { movies, theaters }] = await Promise.all([
      couponService.getCouponDetails(req.params.id),
      couponService.getSelectableMoviesAndTheaters(),
    ]);

    return res.render("admin/coupons/create", {
      title: "Edit Coupon — GoldenFrames Admin",
      currentPage: "coupons",
      mode: "edit",
      coupon,
      movies,
      theaters,
      formData: {},
      fieldErrors: {},
      errorMessage: null,
    });
  } catch (err) {
    return res.redirect("/admin/coupons?error=" + encodeURIComponent(err.message || "Coupon not found"));
  }
};

exports.updateCoupon = async (req, res) => {
  const adminId = getAuthAdminId(req);
  if (!adminId) {
    return res.redirect("/admin/login");
  }

  try {
    await couponService.updateCoupon(req.params.id, req.body, adminId);
    return res.redirect(
      "/admin/coupons?success=" + encodeURIComponent("Coupon updated successfully.")
    );
  } catch (err) {
    const [coupon, { movies, theaters }] = await Promise.all([
      couponService.getCouponDetails(req.params.id).catch(() => null),
      couponService.getSelectableMoviesAndTheaters(),
    ]);
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).render("admin/coupons/create", {
      title: "Edit Coupon — GoldenFrames Admin",
      currentPage: "coupons",
      mode: "edit",
      coupon,
      movies,
      theaters,
      formData: req.body,
      fieldErrors: err.fieldErrors || {},
      errorMessage: err.message || "Failed to update coupon",
    });
  }
};

exports.getCouponDetailsApi = async (req, res) => {
  try {
    const coupon = await couponService.getCouponDetails(req.params.id);
    return res.status(HTTP_STATUS.OK).json({ success: true, coupon });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: err.message || "Coupon not found",
    });
  }
};

exports.toggleCouponStatusApi = async (req, res) => {
  try {
    const adminId = getAuthAdminId(req);
    const coupon = await couponService.toggleCouponStatus(req.params.id, adminId);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      status: coupon.status,
      message: `Coupon ${coupon.status === "active" ? "activated" : "deactivated"} successfully.`,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to update coupon status",
    });
  }
};

exports.getCouponUsageApi = async (req, res) => {
  try {
    const data = await couponService.getCouponUsageHistory(req.params.id, req.query);
    return res.status(HTTP_STATUS.OK).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to fetch usage history",
    });
  }
};

exports.deleteCouponApi = async (req, res) => {
  try {
    await couponService.deleteCoupon(req.params.id);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Coupon deleted successfully.",
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.CONFLICT).json({
      success: false,
      message: err.message || "Failed to delete coupon",
    });
  }
};

// =========================================================================
// CUSTOMER CHECKOUT COUPON APPLICATION
// =========================================================================

exports.getAvailableCouponsApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to view available coupons.",
      });
    }

    const coupons = await couponService.getAvailableCouponsForBooking({
      bookingId: req.params.bookingId,
      userId,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      coupons,
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to fetch available coupons",
    });
  }
};

exports.applyCouponToBookingApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to apply a coupon.",
      });
    }

    const { bookingId } = req.params;
    const { code } = req.body;
    const booking = await couponService.applyCouponToBooking({
      code,
      bookingId,
      userId,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: `Coupon '${booking.coupon.code}' applied!`,
      booking: {
        _id: booking._id,
        subtotal: booking.subtotal,
        discount: booking.discount,
        convenienceFee: booking.convenienceFee,
        totalAmount: booking.totalAmount,
        coupon: booking.coupon,
      },
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to apply coupon",
    });
  }
};

exports.removeCouponFromBookingApi = async (req, res) => {
  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: "Please login to continue.",
      });
    }

    const booking = await couponService.removeCouponFromBooking({
      bookingId: req.params.bookingId,
      userId,
    });

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Coupon removed.",
      booking: {
        _id: booking._id,
        subtotal: booking.subtotal,
        discount: booking.discount,
        convenienceFee: booking.convenienceFee,
        totalAmount: booking.totalAmount,
        coupon: booking.coupon,
      },
    });
  } catch (err) {
    return res.status(err.statusCode || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message || "Failed to remove coupon",
    });
  }
};
