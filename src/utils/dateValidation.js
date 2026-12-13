const APP_TIMEZONE = "Asia/Kolkata";

/**
 * Returns formatted date/time parts in Asia/Kolkata.
 */
function getISTDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${hour}:${map.minute}`;
  return {
    dateStr,
    timeStr,
    dtLocal: `${dateStr}T${timeStr}`,
  };
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Kolkata.
 */
function getTodayDateStringIST() {
  return getISTDateParts(new Date()).dateStr;
}

/**
 * Extracts the YYYY-MM-DD calendar date in Asia/Kolkata from raw input or Date.
 * Naive datetime-local / date strings (without Z or offset) are treated as IST wall-clock.
 */
function extractDateStringIST(rawValue, parsedDate) {
  if (typeof rawValue === "string") {
    const trimmed = rawValue.trim();
    const naiveMatch = trimmed.match(
      /^(\d{4}-\d{2}-\d{2})(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/
    );
    if (naiveMatch) {
      return naiveMatch[1];
    }
  }
  if (parsedDate instanceof Date && !Number.isNaN(parsedDate.getTime())) {
    return getISTDateParts(parsedDate).dateStr;
  }
  return null;
}

/**
 * Returns true if the given start date is strictly before today in Asia/Kolkata.
 */
function isPastStartDateIST(rawValue, parsedDate) {
  const startDateStr = extractDateStringIST(rawValue, parsedDate);
  if (!startDateStr) return false;
  return startDateStr < getTodayDateStringIST();
}

/**
 * Checks if two dates represent the same minute (used to preserve unchanged
 * historical start dates during edit operations).
 */
function isUnchangedStartDate(rawValue, parsedDate, existingStartDate) {
  if (!existingStartDate || !(existingStartDate instanceof Date) || Number.isNaN(existingStartDate.getTime())) {
    return false;
  }
  if (!(parsedDate instanceof Date) || Number.isNaN(parsedDate.getTime())) {
    return false;
  }
  if (Math.floor(parsedDate.getTime() / 60000) === Math.floor(existingStartDate.getTime() / 60000)) {
    return true;
  }
  if (typeof rawValue === "string") {
    const trimmed = rawValue.trim().slice(0, 16);
    if (trimmed === getISTDateParts(existingStartDate).dtLocal) {
      return true;
    }
  }
  return false;
}

/**
 * Shared schedule validator for Coupons and Offers.
 */
function validateScheduleDates({
  rawStartDate,
  rawExpiryDate,
  existingStartDate = null,
  startRequiredMsg = "Valid start date and time are required.",
  startInvalidMsg = "Valid start date and time are required.",
  expiryRequiredMsg = "Valid end date and time are required.",
  expiryInvalidMsg = "Valid end date and time are required.",
  expiryOrderMsg = "End date and time must be later than start date and time.",
}) {
  const startDate = rawStartDate ? new Date(rawStartDate) : null;
  const expiryDate = rawExpiryDate ? new Date(rawExpiryDate) : null;

  let startError = null;
  let expiryError = null;

  if (!rawStartDate) {
    startError = startRequiredMsg;
  } else if (!startDate || Number.isNaN(startDate.getTime())) {
    startError = startInvalidMsg;
  } else {
    const unchangedOnEdit = isUnchangedStartDate(rawStartDate, startDate, existingStartDate);
    if (!unchangedOnEdit && isPastStartDateIST(rawStartDate, startDate)) {
      startError = "Start date cannot be in the past.";
    }
  }

  if (!rawExpiryDate) {
    expiryError = expiryRequiredMsg;
  } else if (!expiryDate || Number.isNaN(expiryDate.getTime())) {
    expiryError = expiryInvalidMsg;
  }

  if (
    startDate &&
    expiryDate &&
    !Number.isNaN(startDate.getTime()) &&
    !Number.isNaN(expiryDate.getTime()) &&
    expiryDate <= startDate
  ) {
    expiryError = expiryOrderMsg;
  }

  return {
    startDate,
    expiryDate,
    startError,
    expiryError,
  };
}

module.exports = {
  APP_TIMEZONE,
  getISTDateParts,
  getTodayDateStringIST,
  extractDateStringIST,
  isPastStartDateIST,
  isUnchangedStartDate,
  validateScheduleDates,
};
