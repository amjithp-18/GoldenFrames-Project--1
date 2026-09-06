const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const adminAuth = require("../middleware/adminAuth");


router.get("/login",  adminAuth.isAdminLogout,adminController.loadLogin);
router.post("/login", adminController.login);

router.get(
    "/dashboard",
    adminAuth.isAdminLogin,
    adminController.loadDashboard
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
    adminController.toggleBlockManager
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



module.exports = router;