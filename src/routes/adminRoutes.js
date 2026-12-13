const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const adminAuth = require("../middleware/adminAuth");
const offerController = require("../controllers/offerController");
const financeController = require("../controllers/financeController");
const adminBookingController = require("../controllers/adminBookingController");
const couponController = require("../controllers/couponController");
const salesReportController = require("../controllers/salesReportController");
const adminRefundController = require("../controllers/adminRefundController");
const adminDashboardController = require("../controllers/adminDashboardController");
const { offerUpload, movieUpload } = require("../config/multer");

router.get("/", (req, res) => {
    if (req.session.manager) {
        return res.redirect("/admin/dashboard");
    }

    return res.redirect("/admin/login");
});

router.get("/login",  adminAuth.isAdminLogout,adminController.loadLogin);
router.post("/login", adminController.login);

router.get(
    "/dashboard",
    adminAuth.isAdminLogin,
    adminController.loadDashboard
);
router.get(
    "/dashboard/data",
    adminAuth.isAdminLogin,
    adminDashboardController.getDashboardDataApi
);
router.get(
    "/dashboard/revenue",
    adminAuth.isAdminLogin,
    adminDashboardController.getRevenueOverviewApi
);
router.get(
    "/dashboard/user-growth",
    adminAuth.isAdminLogin,
    adminDashboardController.getUserGrowthApi
);
router.get(
    "/dashboard/recent-activity",
    adminAuth.isAdminLogin,
    adminDashboardController.getRecentActivityApi
);
router.get(
    "/dashboard/active-promotions",
    adminAuth.isAdminLogin,
    adminDashboardController.getActivePromotionsApi
);

// User Management
router.get(
    "/user-management",
    adminAuth.isAdminLogin,
    adminController.loadUsers
);

router.get(
    "/users",
    adminAuth.isAdminLogin,
    adminController.loadUsers
);

router.post(
    "/users/:id/toggle-block",
    adminAuth.isAdminLogin,
    adminController.toggleBlockUser
);

router.patch(
    "/block-user/:id",
    adminAuth.isAdminLogin,
    adminController.toggleBlockUser
);

// Manager Management
router.get(
    "/manager-management",
    adminAuth.isAdminLogin,
    adminController.loadManagers
);

router.get(
    "/manager",
    adminAuth.isAdminLogin,
    adminController.loadManagers
);

router.get(
    "/managers",
    adminAuth.isAdminLogin,
    adminController.loadManagers
);

router.post(
    "/managers/:id/toggle-block",
    adminAuth.isAdminLogin,
    adminController.toggleBlockManager
);

router.patch(
    "/block-manager/:id",
    adminAuth.isAdminLogin,
    adminController.blockManager
);

router.patch(
    "/unblock-manager/:id",
    adminAuth.isAdminLogin,
    adminController.unblockManager
);

// Auth
router.get(
    "/logout",
    adminAuth.isAdminLogin,
    adminController.logout
);

router.get("/forgot-password", adminAuth.isAdminLogout, adminController.loadForgotPassword);
router.post("/forgot-password", adminController.forgotPassword);

router.get("/verify-otp",adminAuth.isAdminLogout, adminController.loadVerifyOtp);
router.post("/verify-otp", adminController.verifyOtp);

router.get("/reset-password",adminAuth.isAdminLogout, adminController.loadResetPassword);
router.post("/reset-password", adminController.resetPassword);


router.get(
    "/theaters",
    adminAuth.isAdminLogin,
    adminController.loadTheaters
);
router.get(
    "/theaters/api",
    adminAuth.isAdminLogin,
    adminController.getTheatersApi
);
router.get(
    "/theaters/managers",
    adminAuth.isAdminLogin,
    adminController.getTheaterManagersApi
);

router.post(
    "/theaters/:id/approve",
    adminAuth.isAdminLogin,
    adminController.approveTheater
);

router.post(
    "/theaters/:id/reject",
    adminAuth.isAdminLogin,
    adminController.rejectTheater
);

router.post(
    "/theaters/:id/block",
    adminAuth.isAdminLogin,
    adminController.blockTheater
);

router.post(
    "/theaters/:id/unblock",
    adminAuth.isAdminLogin,
    adminController.unblockTheater
);

router.get(
    "/theaters/:id/details",
    adminAuth.isAdminLogin,
    adminController.getTheaterDetails
);

// Movie Management
router.get(
    "/movies/add",
    adminAuth.isAdminLogin,
    adminController.loadAddMovie
);

router.get(
    "/movies/manage",
    adminAuth.isAdminLogin,
    adminController.loadMovieManagement
);

router.get(
    "/movies",
    adminAuth.isAdminLogin,
    adminController.loadMovieManagement
);

router.post(
    "/movies/add",
    adminAuth.isAdminLogin,
    adminController.addMovie
);

const handleMovieUpload = (req, res, next) => {
    movieUpload.fields([
        { name: "poster", maxCount: 1 },
        { name: "backdrop", maxCount: 1 },
    ])(req, res, (err) => {
        if (err) {
            return res.status(400).json({
                success: false,
                message: err.message || "Invalid file upload.",
            });
        }
        next();
    });
};

router.post(
    "/movies/manual",
    adminAuth.isAdminLogin,
    handleMovieUpload,
    adminController.addManualMovie
);

router.get(
    "/movies/:id/edit",
    adminAuth.isAdminLogin,
    adminController.loadEditManualMovie
);

router.post(
    "/movies/:id/edit",
    adminAuth.isAdminLogin,
    handleMovieUpload,
    adminController.updateManualMovie
);

// Promotional Offers Management
router.get(
    "/offers",
    adminAuth.isAdminLogin,
    offerController.renderOffersList
);

router.get(
    "/offers/create",
    adminAuth.isAdminLogin,
    offerController.renderCreateOffer
);

router.post(
    "/offers/create",
    adminAuth.isAdminLogin,
    offerUpload.single("image"),
    offerController.createOffer
);

router.get(
    "/offers/:id",
    adminAuth.isAdminLogin,
    offerController.getOfferDetails
);

router.get(
    "/offers/:id/edit",
    adminAuth.isAdminLogin,
    offerController.renderEditOffer
);

router.post(
    "/offers/:id/edit",
    adminAuth.isAdminLogin,
    offerUpload.single("image"),
    offerController.updateOffer
);

router.post(
    "/offers/:id/status",
    adminAuth.isAdminLogin,
    offerController.toggleOfferStatus
);

router.post(
    "/offers/:id/delete",
    adminAuth.isAdminLogin,
    offerController.deleteOffer
);

// Finance & Simulated Settlements
router.get(
    "/finance",
    adminAuth.isAdminLogin,
    financeController.renderAdminFinance
);
router.get(
    "/finance/api/overview",
    adminAuth.isAdminLogin,
    financeController.getAdminOverviewApi
);
router.get(
    "/finance/api/theaters",
    adminAuth.isAdminLogin,
    financeController.getAdminTheaterEarningsApi
);
router.get(
    "/finance/api/theaters-by-manager",
    adminAuth.isAdminLogin,
    financeController.getTheatersByManagerApi
);
router.get(
    "/finance/api/theaters/:theaterId/settlement-preview",
    adminAuth.isAdminLogin,
    financeController.getSettlementPreviewApi
);
router.post(
    "/finance/api/settlements",
    adminAuth.isAdminLogin,
    financeController.processSettlementApi
);
router.get(
    "/finance/api/settlements",
    adminAuth.isAdminLogin,
    financeController.getSettlementHistoryApi
);
router.get(
    "/finance/api/reports",
    adminAuth.isAdminLogin,
    financeController.getFinancialReportsApi
);
router.post(
    "/finance/api/sync-shows",
    adminAuth.isAdminLogin,
    financeController.syncCompletedShowsApi
);

// Booking Management
router.get(
    "/bookings",
    adminAuth.isAdminLogin,
    adminBookingController.renderAdminBookings
);
router.get(
    "/bookings/api/theaters-by-manager",
    adminAuth.isAdminLogin,
    adminBookingController.getTheatersByManagerApi
);
router.get(
    "/bookings/api/:bookingId",
    adminAuth.isAdminLogin,
    adminBookingController.getBookingDetailsApi
);

// Coupon Management
router.get(
    "/coupons",
    adminAuth.isAdminLogin,
    couponController.renderCouponsList
);
router.get(
    "/coupons/create",
    adminAuth.isAdminLogin,
    couponController.renderCreateCoupon
);
router.post(
    "/coupons/create",
    adminAuth.isAdminLogin,
    couponController.createCoupon
);
router.get(
    "/coupons/:id",
    adminAuth.isAdminLogin,
    couponController.getCouponDetailsApi
);
router.get(
    "/coupons/:id/edit",
    adminAuth.isAdminLogin,
    couponController.renderEditCoupon
);
router.post(
    "/coupons/:id/edit",
    adminAuth.isAdminLogin,
    couponController.updateCoupon
);
router.post(
    "/coupons/:id/status",
    adminAuth.isAdminLogin,
    couponController.toggleCouponStatusApi
);
router.get(
    "/coupons/:id/usage",
    adminAuth.isAdminLogin,
    couponController.getCouponUsageApi
);
router.post(
    "/coupons/:id/delete",
    adminAuth.isAdminLogin,
    couponController.deleteCouponApi
);

// Sales Reports
router.get("/reports", adminAuth.isAdminLogin, (req, res) => {
    return res.redirect("/admin/reports/sales");
});
router.get(
    "/reports/sales",
    adminAuth.isAdminLogin,
    salesReportController.renderSalesReports
);
router.get(
    "/reports/sales/data",
    adminAuth.isAdminLogin,
    salesReportController.getSalesReportDataApi
);
router.get(
    "/reports/sales/export/pdf",
    adminAuth.isAdminLogin,
    salesReportController.exportSalesPdf
);
router.get(
    "/reports/sales/export/excel",
    adminAuth.isAdminLogin,
    salesReportController.exportSalesExcel
);

// Refund Management
router.get(
    "/refunds",
    adminAuth.isAdminLogin,
    adminRefundController.renderRefundsPage
);
router.get(
    "/refunds/data",
    adminAuth.isAdminLogin,
    adminRefundController.getRefundsDataApi
);
router.get(
    "/refunds/show-requests",
    adminAuth.isAdminLogin,
    adminRefundController.getShowCancellationRequestsApi
);
router.post(
    "/refunds/show-requests/:showId/approve",
    adminAuth.isAdminLogin,
    adminRefundController.approveShowCancellationApi
);
router.post(
    "/refunds/show-requests/:showId/reject",
    adminAuth.isAdminLogin,
    adminRefundController.rejectShowCancellationApi
);
router.post(
    "/refunds/show-requests/:showId/retry-failed",
    adminAuth.isAdminLogin,
    adminRefundController.retryFailedShowRefundsApi
);
router.get(
    "/refunds/:refundId",
    adminAuth.isAdminLogin,
    adminRefundController.getRefundDetailsApi
);
router.post(
    "/refunds/:refundId/approve",
    adminAuth.isAdminLogin,
    adminRefundController.approveRefundApi
);
router.post(
    "/refunds/:refundId/reject",
    adminAuth.isAdminLogin,
    adminRefundController.rejectRefundApi
);
router.post(
    "/refunds/:refundId/process",
    adminAuth.isAdminLogin,
    adminRefundController.processRefundApi
);

module.exports = router;