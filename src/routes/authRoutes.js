const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const passport = require("passport");
const authMiddleware = require("../middleware/authMiddleware");
const upload = require("../config/multer");

router.get("/", authController.loadHome);
router.get("/register", authMiddleware.isLogout, authController.getRegister);
router.post("/register", authController.registerUser);
router.get("/login", authMiddleware.isLogout, authController.loadLogin);
router.post("/login", authController.loginUser);
router.get("/verify-otp", authMiddleware.isLogout, authController.getOtpVerify);

router.post("/verify-otp", authMiddleware.isLogout,authController.verifyOtp);
router.post("/resend-otp", authMiddleware.isLogout, authController.resendOtp);

router.get("/user/home",authMiddleware.isLogin, authController.loadHome);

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

router.get(
    "/auth/google/callback",
    passport.authenticate("google-user", {
        failureRedirect: "/login"
    }),
    authController.googleCallback
);

//profile
router.get("/profile", authMiddleware.isLogin, authController.loadProfile);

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

module.exports = router;
