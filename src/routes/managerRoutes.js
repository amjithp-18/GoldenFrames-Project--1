const express = require("express");
const router = express.Router();
const managerController = require("../controllers/managerController");
const managerAuth = require("../middleware/managerAuth");
const passport = require("passport");
const upload = require("../config/multer");
const { theaterUpload } = require("../config/multer");


router.get("/register",managerAuth.isLogout, managerController.loadRegister);
router.post("/register", managerController.register);



router.get("/verify-otp", managerAuth.isLogout,managerController.loadVerifyOtp);
router.post("/verify-otp", managerController.verifyOtp);

router.get("/login", managerAuth.isLogout, managerController.loadLogin);

router.post("/login", managerController.login);

router.get("/forgot-password", managerAuth.isLogout, managerController.loadForgotPassword);
router.post("/forgot-password", managerAuth.isLogout, managerController.forgotPassword);

router.get("/dashboard", managerAuth.isLogin, managerController.loadDashboard);
router.get("/logout", managerController.logout);


router.get(
    "/auth/google",
    passport.authenticate("google-manager", {
        scope: ["profile", "email"]
    })
);

router.get(
    "/auth/google/callback",
    passport.authenticate("google-manager", {
        failureRedirect: "/manager/login"
    }),
    managerController.googleCallback
);


router.get("/verify-email", managerAuth.isLogout,  managerController.loadVerifyEmail);
router.post("/verify-email", managerAuth.isLogout, managerController.verifyEmail);

// Reset Password
router.get(
    "/reset-password",
    managerAuth.isLogout,
    managerController.loadResetPassword
);

router.post(
    "/reset-password",
    managerAuth.isLogout,
    managerController.resetPassword
);

// Profile
router.get("/profile", managerAuth.isLogin, managerController.loadProfile);
router.post("/profile/edit", managerAuth.isLogin, managerController.updateProfile);
router.post("/profile/email/send-otp", managerAuth.isLogin, managerController.sendChangeEmailOtp);
router.post("/profile/email/verify-otp", managerAuth.isLogin, managerController.verifyChangeEmailOtp);
router.post("/profile/change-password", managerAuth.isLogin, managerController.changePassword);
router.post(
    "/profile/upload-profile-image",
    managerAuth.isLogin,
    upload.single("profileImage"),
    managerController.uploadProfileImage
);


router.get("/theaters", managerAuth.isLogin, managerController.loadTheaters);
router.post(
    "/theaters/add",
    managerAuth.isLogin,
    theaterUpload.fields([
        { name: "banner", maxCount: 1 },
        { name: "license", maxCount: 1 }
    ]),
    managerController.addTheater
);


module.exports = router;


