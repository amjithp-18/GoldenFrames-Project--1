const express = require("express");
const router = express.Router();
const scannerController = require("../controllers/scannerController");
const {
  requireScannerSession,
  verifySameOrigin,
  createRateLimiter,
} = require("../middleware/scannerAuth");

const authorizeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  keyPrefix: "scan_auth",
});

const verifyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 90,
  keyPrefix: "scan_verify",
});

// Device Authorization (unauthenticated staff device scans manager's QR)
router.get("/authorize", scannerController.renderAuthorizePage);
router.post(
  "/authorize",
  verifySameOrigin,
  authorizeLimiter,
  scannerController.authorizeDeviceSubmit
);

// Protected Scanner Routes (strictly require valid HTTP-only scanner session cookie)
router.get(
  "/dashboard",
  requireScannerSession,
  scannerController.renderScannerDashboard
);
router.get(
  "/shows",
  requireScannerSession,
  scannerController.getScannerShowsApi
);
router.post(
  "/verify-ticket",
  requireScannerSession,
  verifySameOrigin,
  verifyLimiter,
  scannerController.verifyTicketApi
);
router.post(
  "/logout",
  requireScannerSession,
  verifySameOrigin,
  scannerController.logoutScanner
);

module.exports = router;
