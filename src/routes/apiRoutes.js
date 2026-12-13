const express = require("express");
const router = express.Router();
const tmdbController = require("../controllers/tmdbController");
const movieController = require("../controllers/movieController");
const adminController = require("../controllers/adminController");
const locationController = require("../controllers/locationController");
const authController = require("../controllers/authController");
const showController = require("../controllers/showController");
const managerController = require("../controllers/managerController");
const seatLayoutController = require("../controllers/seatLayoutController");
const searchController = require("../controllers/searchController");
const managerAuth = require("../middleware/managerAuth");
const adminAuth = require("../middleware/adminAuth");
const { theaterUpload } = require("../config/multer");
const { validateTheater } = require("../middleware/theaterValidation");


// Search endpoints
router.get("/search/suggestions", searchController.getSuggestions);
router.get("/search/movies", searchController.searchMoviesApi);
router.get("/search/filters", searchController.getFilters);


router.get("/movies", movieController.getMovies);
router.get("/movies/featured", movieController.getFeaturedMovies);
router.get("/theaters/nearby", authController.getNearbyTheaters);
router.get("/theaters/:theaterId/shows", authController.getTheaterShows);

router.get("/tmdb/search", tmdbController.searchMovies);

router.get("/tmdb/movie/:id", tmdbController.getMovieDetails);


router.get("/location/reverse-geocode", locationController.reverseGeocode);

router.get("/location/search", locationController.searchCities);

router.post("/location/set-city", locationController.setCity);

router.get("/location/current", locationController.getCurrentCity);



router.get("/admin/movies", adminAuth.isAdminLogin, adminController.getAdminMovies);

router.delete("/admin/movies/:id", adminAuth.isAdminLogin, adminController.deleteAdminMovie);

router.patch("/admin/movies/:id/restore", adminAuth.isAdminLogin, adminController.restoreAdminMovie);

router.delete("/admin/movies/:id/permanent", adminAuth.isAdminLogin, adminController.permanentlyDeleteAdminMovie);

// Manager Theater APIs
router.get("/manager/theaters/:id", managerAuth.isLogin, managerController.getTheaterByIdApi);
router.put(
  "/manager/theaters/:id/resubmit",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 }
  ]),
  validateTheater,
  managerController.resubmitTheater
);
router.post(
  "/manager/theaters/:id/resubmit",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 }
  ]),
  validateTheater,
  managerController.resubmitTheater
);
router.put(
  "/manager/theaters/:id",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 }
  ]),
  validateTheater,
  managerController.updateTheater
);

// Manager Show APIs
router.get("/manager/movies", managerAuth.isLogin, showController.getMovies);
router.get("/manager/theaters", managerAuth.isLogin, showController.getTheaters);
router.get("/manager/theaters/:theaterId/screens", managerAuth.isLogin, showController.getScreensByTheater);
router.get("/manager/shows", managerAuth.isLogin, showController.getShows);
router.get("/manager/shows/:id", managerAuth.isLogin, showController.getShowById);
router.post("/manager/shows", managerAuth.isLogin, showController.createShow);
router.put("/manager/shows/:id", managerAuth.isLogin, showController.updateShow);
router.delete("/manager/shows/:id", managerAuth.isLogin, showController.deleteShow);
router.patch("/manager/shows/:id/cancel", managerAuth.isLogin, showController.cancelShow);

// Manager Seat Layout APIs
router.get("/manager/theaters/:theaterId/screens/:screenId/layout", managerAuth.isLogin, seatLayoutController.getLayoutData);
router.post("/manager/theaters/:theaterId/screens/:screenId/layout/draft", managerAuth.isLogin, seatLayoutController.saveDraft);
router.post("/manager/theaters/:theaterId/screens/:screenId/layout/publish", managerAuth.isLogin, seatLayoutController.publishLayout);
router.get("/manager/theaters/:theaterId/screens/:screenId/layout/preview", managerAuth.isLogin, seatLayoutController.previewLayout);

// User Seat Selection & Hold APIs
const seatSelectionController = require("../controllers/seatSelectionController");
const bookingController = require("../controllers/bookingController");
const authMiddleware = require("../middleware/authMiddleware");

router.get("/shows/:showId/seats", seatSelectionController.getShowSeatDataApi);
router.post("/shows/:showId/validate-seats", seatSelectionController.validateSeatsApi);
router.post("/shows/:showId/hold-seats", authMiddleware.isLogin, seatSelectionController.holdSeatsApi);
router.post("/shows/:showId/release-hold", authMiddleware.isLogin, seatSelectionController.releaseHoldApi);

// Booking & Payment Preparation APIs
const paymentController = require("../controllers/paymentController");
const walletController = require("../controllers/walletController");
const couponController = require("../controllers/couponController");

router.post("/bookings", authMiddleware.isLogin, bookingController.createBookingApi);
router.get("/bookings/:bookingId", authMiddleware.isLogin, bookingController.getBookingApi);
router.post("/bookings/:bookingId/confirm-payment", authMiddleware.isLogin, bookingController.confirmPaymentApi);
router.post("/bookings/:bookingId/apply-coupon", authMiddleware.isLogin, couponController.applyCouponToBookingApi);
router.post("/bookings/:bookingId/remove-coupon", authMiddleware.isLogin, couponController.removeCouponFromBookingApi);
router.get("/my-bookings", authMiddleware.isLogin, bookingController.getMyBookingsApi);
router.get("/my-bookings/:bookingId", authMiddleware.isLogin, bookingController.getBookingDetailsApi);
router.post("/my-bookings/:bookingId/cancel", authMiddleware.isLogin, bookingController.cancelBookingApi);
router.post("/payment/create-order", authMiddleware.isLogin, paymentController.createOrder);
router.post("/payment/verify", authMiddleware.isLogin, paymentController.verifyPayment);
router.post("/payment/wallet", authMiddleware.isLogin, paymentController.payWithWallet);

// User Session / Blocked Status Polling API
router.get("/auth/session-status", authController.getSessionStatus);

// User Wallet APIs
router.get("/wallet", authMiddleware.isLogin, walletController.getWalletBalanceApi);
router.get("/wallet/balance", authMiddleware.isLogin, walletController.getWalletBalanceApi);
router.get("/wallet/transactions", authMiddleware.isLogin, walletController.getWalletTransactionsApi);
router.post("/wallet/topup/create-order", authMiddleware.isLogin, walletController.createTopupOrderApi);
router.post("/wallet/topup/verify", authMiddleware.isLogin, walletController.verifyTopupPaymentApi);
router.post("/wallet/webhook", walletController.handleWebhookApi);
const adminRefundController = require("../controllers/adminRefundController");
router.post("/refunds/webhook", adminRefundController.handleRefundWebhookApi);

module.exports = router;

