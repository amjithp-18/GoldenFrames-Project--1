const express = require("express");
const router = express.Router();
const managerController = require("../controllers/managerController");
const managerAuth = require("../middleware/managerAuth");
const passport = require("passport");
const upload = require("../config/multer");
const { theaterUpload } = require("../config/multer");
const { validateTheater } = require("../middleware/theaterValidation");

const showController = require("../controllers/showController");
const seatLayoutController = require("../controllers/seatLayoutController");
const scannerController = require("../controllers/scannerController");
const financeController = require("../controllers/financeController");
const managerDashboardController = require("../controllers/managerDashboardController");

// Manager Dashboard APIs (strictly scoped to authenticated manager)
router.get(
  "/dashboard/data",
  managerAuth.isLogin,
  managerDashboardController.getDashboardDataApi
);
router.get(
  "/dashboard/best-performing-theaters",
  managerAuth.isLogin,
  managerDashboardController.getBestPerformingTheatersApi
);
router.get(
  "/dashboard/occupancy",
  managerAuth.isLogin,
  managerDashboardController.getOccupancyOverviewApi
);
router.get(
  "/dashboard/show-schedule",
  managerAuth.isLogin,
  managerDashboardController.getShowScheduleApi
);
router.get(
  "/dashboard/recent-activity",
  managerAuth.isLogin,
  managerDashboardController.getRecentActivityApi
);
router.get(
  "/dashboard/kyc-status",
  managerAuth.isLogin,
  managerDashboardController.getKycStatusApi
);

// Manager root route
router.get("/", (req, res) => {
  if (req.session.manager) {
    return res.redirect("/manager/dashboard");
  }

  return res.redirect("/manager/login");
});

router.get("/register", managerAuth.isLogout, managerController.loadRegister);
router.post("/register", managerController.register);

router.get(
  "/verify-otp",
  managerAuth.isLogout,
  managerController.loadVerifyOtp,
);
router.post("/verify-otp", managerController.verifyOtp);

router.get("/login", managerAuth.isLogout, managerController.loadLogin);

router.post("/login", managerController.login);

router.get(
  "/forgot-password",
  managerAuth.isLogout,
  managerController.loadForgotPassword,
);
router.post(
  "/forgot-password",
  managerAuth.isLogout,
  managerController.forgotPassword,
);

router.get("/dashboard", managerAuth.isLogin, managerController.loadDashboard);
router.get("/logout", managerController.logout);

router.get(
  "/auth/google",
  passport.authenticate("google-manager", {
    scope: ["profile", "email"],
  }),
);

router.get(
  "/auth/google/callback",
  passport.authenticate("google-manager", {
    failureRedirect: "/manager/login",
  }),
  managerController.googleCallback,
);

router.get(
  "/verify-email",
  managerAuth.isLogout,
  managerController.loadVerifyEmail,
);
router.post(
  "/verify-email",
  managerAuth.isLogout,
  managerController.verifyEmail,
);

// Reset Password
router.get(
  "/reset-password",
  managerAuth.isLogout,
  managerController.loadResetPassword,
);

router.post(
  "/reset-password",
  managerAuth.isLogout,
  managerController.resetPassword,
);

// Profile
router.get("/profile", managerAuth.isLogin, managerController.loadProfile);
router.post(
  "/profile/edit",
  managerAuth.isLogin,
  managerController.updateProfile,
);
router.post(
  "/profile/email/send-otp",
  managerAuth.isLogin,
  managerController.sendChangeEmailOtp,
);
router.post(
  "/profile/email/verify-otp",
  managerAuth.isLogin,
  managerController.verifyChangeEmailOtp,
);
router.post(
  "/profile/change-password",
  managerAuth.isLogin,
  managerController.changePassword,
);
router.post(
  "/profile/upload-profile-image",
  managerAuth.isLogin,
  upload.single("profileImage"),
  managerController.uploadProfileImage,
);

router.get("/theaters", managerAuth.isLogin, managerController.loadTheaters);
router.get(
  "/theaters/add",
  managerAuth.isLogin,
  managerController.loadAddTheater,
);
router.post(
  "/theaters/add",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 },
  ]),
  validateTheater,
  managerController.addTheater,
);

router.get(
  "/theaters/:id/edit",
  managerAuth.isLogin,
  managerController.loadEditTheater,
);

router.post(
  "/theaters/:id/edit",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 },
  ]),
  validateTheater,
  managerController.updateTheater,
);

router.put(
  "/theaters/:id/resubmit",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 },
  ]),
  validateTheater,
  managerController.resubmitTheater,
);

router.post(
  "/theaters/:id/resubmit",
  managerAuth.isLogin,
  theaterUpload.fields([
    { name: "banner", maxCount: 1 },
    { name: "license", maxCount: 1 },
  ]),
  validateTheater,
  managerController.resubmitTheater,
);

router.get(
  "/theaters/:id/api",
  managerAuth.isLogin,
  managerController.getTheaterByIdApi,
);

router.post(
  "/theaters/:id/delete",
  managerAuth.isLogin,
  managerController.deleteTheater,
);

// Screens Management
router.get(
  "/screens",
  managerAuth.isLogin,
  managerController.handleScreensRedirect,
);

router.get(
  "/theaters/:theaterId/screens",
  managerAuth.isLogin,
  managerController.loadScreens,
);

router.post(
  "/theaters/:theaterId/screens/add",
  managerAuth.isLogin,
  managerController.createScreen,
);

// Seat Layouts Management
router.get(
  "/seat-layouts",
  managerAuth.isLogin,
  seatLayoutController.loadSeatLayoutsIndex,
);

router.get(
  "/theaters/:theaterId/screens/:screenId/layout",
  managerAuth.isLogin,
  seatLayoutController.loadEditor,
);

router.get(
  "/theaters/:theaterId/screens/:screenId/layout/data",
  managerAuth.isLogin,
  seatLayoutController.getLayoutData,
);

router.post(
  "/theaters/:theaterId/screens/:screenId/layout/draft",
  managerAuth.isLogin,
  seatLayoutController.saveDraft,
);

router.post(
  "/theaters/:theaterId/screens/:screenId/layout/publish",
  managerAuth.isLogin,
  seatLayoutController.publishLayout,
);

router.get(
  "/theaters/:theaterId/screens/:screenId/layout/preview",
  managerAuth.isLogin,
  seatLayoutController.previewLayout,
);

// Shows Management
router.get("/shows", managerAuth.isLogin, showController.loadShows);
router.get("/shows/api/list", managerAuth.isLogin, showController.getShows);
router.get("/shows/api/movies", managerAuth.isLogin, showController.getMovies);
router.get(
  "/shows/api/theaters",
  managerAuth.isLogin,
  showController.getTheaters,
);
router.get(
  "/shows/api/theaters/:theaterId/screens",
  managerAuth.isLogin,
  showController.getScreensByTheater,
);
router.get(
  "/shows/api/:id/cancellation-preview",
  managerAuth.isLogin,
  showController.getShowCancellationPreview,
);
router.get(
  "/shows/api/:id/refund-summary",
  managerAuth.isLogin,
  showController.getShowRefundSummary,
);
router.get("/shows/api/:id", managerAuth.isLogin, showController.getShowById);

router.post("/shows", managerAuth.isLogin, showController.createShow);
router.post("/shows/add", managerAuth.isLogin, showController.createShow);
router.put("/shows/:id", managerAuth.isLogin, showController.updateShow);
router.post("/shows/:id/edit", managerAuth.isLogin, showController.updateShow);
router.post(
  "/shows/:id/request-cancellation",
  managerAuth.isLogin,
  showController.requestShowCancellation,
);
router.patch(
  "/shows/:id/request-cancellation",
  managerAuth.isLogin,
  showController.requestShowCancellation,
);
router.patch(
  "/shows/:id/cancel",
  managerAuth.isLogin,
  showController.cancelShow,
);
router.post(
  "/shows/:id/cancel",
  managerAuth.isLogin,
  showController.cancelShow,
);
router.delete("/shows/:id", managerAuth.isLogin, showController.deleteShow);
router.post(
  "/shows/:id/delete",
  managerAuth.isLogin,
  showController.deleteShow,
);

// Ticket Verification & Scanner Access Management
router.get(
  "/scanner/access",
  managerAuth.isLogin,
  scannerController.renderScannerAccess,
);
router.post(
  "/scanner/authorize",
  managerAuth.isLogin,
  scannerController.authorizeDeviceApi,
);
router.get(
  "/scanner/devices",
  managerAuth.isLogin,
  scannerController.getDevicesApi,
);
router.patch(
  "/scanner/devices/:id/revoke",
  managerAuth.isLogin,
  scannerController.revokeDeviceApi,
);
router.delete(
  "/scanner/devices/:deviceId",
  managerAuth.isLogin,
  scannerController.deleteDeviceApi,
);
router.get(
  "/scanner/history",
  managerAuth.isLogin,
  scannerController.renderVerificationHistory,
);

// Theater Manager Earnings & Settlements (Read-only for authorized theaters)
router.get(
  "/earnings",
  managerAuth.isLogin,
  financeController.renderManagerEarnings,
);
router.get(
  "/earnings/api",
  managerAuth.isLogin,
  financeController.getManagerEarningsApi,
);

module.exports = router;
