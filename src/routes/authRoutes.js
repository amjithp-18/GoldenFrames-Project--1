const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const walletController = require("../controllers/walletController");
const passport = require("passport");
const authMiddleware = require("../middleware/authMiddleware");
const upload = require("../config/multer");
const searchController = require("../controllers/searchController");

router.get("/", authController.loadHome);
router.get("/register", authMiddleware.isLogout, authController.getRegister);
router.post("/register", authController.registerUser);
router.get("/login", authMiddleware.isLogout, authController.loadLogin);
router.post("/login", authController.loginUser);
router.get("/verify-otp", authMiddleware.isLogout, authController.getOtpVerify);

router.post("/verify-otp", authMiddleware.isLogout,authController.verifyOtp);

router.get("/user/home",authMiddleware.isLogin, authController.loadHome);

router.post("/resend-otp", authController.resendOTP);

router.get(
  "/forgot-password",
  authMiddleware.isLogout,
  authController.loadForgotPassword,
);

router.post("/forgot-password", authController.forgotPassword);

router.get(
  "/verify-reset-otp",
  authMiddleware.isLogout,
  authController.loadResetOtp,
);
router.post("/verify-reset-otp", authController.verifyResetOtp);
router.get(
  "/reset-password",
  authMiddleware.isLogout,
  authController.loadResetPassword,
);
router.post("/reset-password", authController.resetPassword);

router.get("/logout", authMiddleware.isLogin, authController.logout);



router.get(
    "/auth/google",
    passport.authenticate("google-user", {
        scope: ["profile", "email"]
    })
);

router.get("/auth/google/callback", (req, res, next) => {
  passport.authenticate("google-user", (err, user, info) => {

    if (err) {
      return next(err);
    }

    // Authentication failed
    if (!user) {
      return res.status(403).render("user/login", {
        error: info?.message || "Google authentication failed."
      });
    }

    req.logIn(user, (err) => {
      if (err) {
        return next(err);
      }

      return authController.googleCallback(req, res, next);
    });

  })(req, res, next);
});

// router.get(
//     "/auth/google/callback",
//     passport.authenticate("google-user", {
//         failureRedirect: "/login"
//     }),
//     authController.googleCallback
// );

//profile
router.get("/profile", authMiddleware.isLogin, authController.loadProfile);

//wallet
router.get("/profile/wallet", authMiddleware.isLogin, walletController.renderWalletPage);
router.get("/wallet", authMiddleware.isLogin, (req, res) => res.redirect("/profile/wallet"));
router.post("/wallet/topup/create-order", authMiddleware.isLogin, walletController.createTopupOrderApi);
router.post("/wallet/topup/verify", authMiddleware.isLogin, walletController.verifyTopupPaymentApi);
router.post("/wallet/webhook", walletController.handleWebhookApi);

router.post(
    "/profile/edit",
    authMiddleware.isLogin,
    authController.updateProfile
);

router.post(
    "/profile/email/send-otp",
    authMiddleware.isLogin,
    authController.sendChangeEmailOtp
);

router.post(
    "/profile/email/verify-otp",
    authMiddleware.isLogin,
    authController.verifyChangeEmailOtp
);

router.post(
    "/profile/change-password",
    authMiddleware.isLogin,
    authController.changePassword
);

router.post(
    "/profile/upload-profile-image",
    authMiddleware.isLogin,
    upload.single("profileImage"),
    authController.uploadProfileImage
);

// Nearby Theaters page (user-facing view)
router.get("/theaters", authController.loadNearbyTheatersPage);

// Nearby Theaters API (JSON, called by browser JS via fetch)
router.get("/theaters/nearby", authController.getNearbyTheaters);

// Theater Showtimes API
router.get("/theaters/:theaterId/shows", authController.getTheaterShows);


console.log(
    "loadTheaterShowsPage:",
    typeof authController.loadTheaterShowsPage
);
router.get(
    "/theaters/:theaterId",
    authController.loadTheaterShowsPage
);




// Customer-facing Offers page
router.get("/offers", authController.loadOffersPage);

// Movies pages
const movieController = require("../controllers/movieController");
router.get("/movies/:id", movieController.getMovieById);
router.get("/movies", searchController.getMoviesPage);

// Search results page
router.get("/search", searchController.getSearchPage);

// User Seat Selection page
const seatSelectionController = require("../controllers/seatSelectionController");
router.get("/shows/:showId/seats", seatSelectionController.renderSeatSelectionPage);

// Customer Checkout page
const bookingController = require("../controllers/bookingController");
const couponController = require("../controllers/couponController");
router.get("/checkout/:bookingId", authMiddleware.isLogin, bookingController.renderCheckoutPage);
router.get("/checkout/:bookingId/available-coupons", authMiddleware.isLogin, couponController.getAvailableCouponsApi);
router.get("/booking/confirmation/:bookingId", authMiddleware.isLogin, bookingController.renderConfirmationPage);
router.get("/bookings/:bookingId/confirmation", authMiddleware.isLogin, bookingController.renderConfirmationPage);

// My Bookings pages
router.get("/my-bookings", authMiddleware.isLogin, bookingController.renderMyBookings);
router.get("/my-bookings/:bookingId", authMiddleware.isLogin, bookingController.renderBookingDetails);

const paymentController = require("../controllers/paymentController");

// Razorpay payment
router.post(
  "/payment/create-order",
  authMiddleware.isLogin,
  paymentController.createOrder
);
router.post(
  "/payment/verify",
  authMiddleware.isLogin,
  paymentController.verifyPayment
);
router.post(
  "/payment/verify-payment",
  authMiddleware.isLogin,
  paymentController.verifyPayment
);
router.post(
  "/payment/wallet",
  authMiddleware.isLogin,
  paymentController.payWithWallet
);


module.exports = router;
