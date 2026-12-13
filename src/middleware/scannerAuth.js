const scannerService = require("../services/scannerService");
const HTTP_STATUS = require("../constants/statusCodes");

const SCANNER_COOKIE_NAME = "gf_scanner_session";

function getScannerCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/scanner",
    maxAge: scannerService.SESSION_TTL_MS,
  };
}

/**
 * Authenticate scanner device via HTTP-only cookie on every protected request.
 * Never reuses manager session; never trusts frontend-supplied theater ID.
 */
async function requireScannerSession(req, res, next) {
  try {
    const rawToken = req.cookies?.[SCANNER_COOKIE_NAME];
    const auth = await scannerService.validateScannerSession(rawToken);

    if (!auth) {
      res.clearCookie(SCANNER_COOKIE_NAME, { path: "/scanner" });
      if (
        req.xhr ||
        (req.headers.accept && req.headers.accept.includes("application/json")) ||
        req.method !== "GET"
      ) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          message: "Scanner session expired or revoked. Please re-authorize this device.",
          redirectUrl: "/scanner/authorize",
        });
      }
      return res.redirect("/scanner/authorize");
    }

    req.scannerSession = auth.session;
    req.scannerTheater = auth.theater;
    next();
  } catch (err) {
    console.error("requireScannerSession error:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Unable to validate scanner session",
    });
  }
}

/**
 * Same-origin check for cookie-authenticated state-changing scanner requests (CSRF protection).
 */
function verifySameOrigin(req, res, next) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: "Cross-origin request blocked",
        });
      }
    } catch {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "Invalid request origin",
      });
    }
  }
  next();
}

/**
 * Lightweight sliding-window rate limiter for authorization and ticket verification endpoints.
 */
function createRateLimiter({ windowMs = 60000, max = 60, keyPrefix = "rl" } = {}) {
  const buckets = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const id = req.scannerSession?._id || req.ip || "unknown";
    const key = `${keyPrefix}:${id}`;

    let timestamps = buckets.get(key) || [];
    timestamps = timestamps.filter((t) => now - t < windowMs);

    if (timestamps.length >= max) {
      return res.status(429).json({
        success: false,
        status: "rate_limited",
        message: "Too many requests. Please wait a moment before scanning again.",
      });
    }

    timestamps.push(now);
    buckets.set(key, timestamps);
    next();
  };
}

module.exports = {
  SCANNER_COOKIE_NAME,
  getScannerCookieOptions,
  requireScannerSession,
  verifySameOrigin,
  createRateLimiter,
};
