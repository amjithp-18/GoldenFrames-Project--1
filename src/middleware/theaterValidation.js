const Theater = require("../models/theater");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");


const validateTheater = async (req, res, next) => {
  const { name, email, phone, address, city, pincode, state } = req.body;
  const errors = {};

  if (!name || !name.trim()) {
    errors.name = MESSAGES.THEATER.NAME_REQUIRED;
  } else if (name.trim().length < 3) {
    errors.name = MESSAGES.THEATER.NAME_MIN_LENGTH;
  }

  if (!state || !state.trim()) {
    errors.state = MESSAGES.THEATER.STATE_REQUIRED;
  }

  if (!city || !city.trim()) {
    errors.city = MESSAGES.THEATER.CITY_REQUIRED;
  }

  if (!address || !address.trim()) {
    errors.address = MESSAGES.THEATER.ADDRESS_REQUIRED;
  } else if (address.trim().length < 10) {
    errors.address = MESSAGES.THEATER.ADDRESS_MIN_LENGTH;
  }

  // 5. Email validation (strict regex)
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!email || !email.trim()) {
    errors.email = MESSAGES.THEATER.EMAIL_REQUIRED;
  } else if (!emailRegex.test(email.trim())) {
    errors.email = MESSAGES.THEATER.EMAIL_INVALID;
  }

  const phoneRegex = /^\d{10}$/;
  if (!phone || !phone.trim()) {
    errors.phone = MESSAGES.THEATER.PHONE_REQUIRED;
  } else if (!phoneRegex.test(phone.trim())) {
    errors.phone = MESSAGES.THEATER.PHONE_INVALID;
  }

 
  const pincodeRegex = /^\d{6}$/;
  if (!pincode || !pincode.trim()) {
    errors.pincode = MESSAGES.THEATER.PINCODE_REQUIRED;
  } else if (!pincodeRegex.test(pincode.trim())) {
    errors.pincode = MESSAGES.THEATER.PINCODE_INVALID;
  }

  if (req.files) {
    if (req.files.banner && req.files.banner[0]) {
      const bannerFile = req.files.banner[0];
      if (!bannerFile.mimetype || !bannerFile.mimetype.startsWith("image/")) {
        errors.banner = MESSAGES.THEATER.BANNER_INVALID;
      }
    }
    if (req.files.license && req.files.license[0]) {
      const licenseFile = req.files.license[0];
      if (!licenseFile.mimetype || licenseFile.mimetype !== "application/pdf") {
        errors.license = MESSAGES.THEATER.LICENSE_INVALID;
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    const firstErrorMessage = Object.values(errors)[0];

    const isApiOrAjax =
      req.xhr ||
      req.headers["x-requested-with"] === "XMLHttpRequest" ||
      (req.headers.accept && req.headers.accept.includes("application/json")) ||
      (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: firstErrorMessage,
        errors,
      });
    }

    const isEditPage = req.params.id || req.originalUrl?.includes("/edit") || req.originalUrl?.includes("/resubmit");
    if (isEditPage) {
      let existingTheater = {};
      if (req.params.id) {
        try {
          const currentManagerId = req.session?.manager?.id || req.session?.manager?._id || req.session?.managerId;
          existingTheater = (await Theater.findOne({
            _id: req.params.id,
            managerId: currentManagerId,
            isDeleted: { $ne: true },
          }).lean()) || {};
        } catch (dbErr) {
          console.error("Error retrieving existing theater during validation failure:", dbErr);
        }
      }

      return res.status(HTTP_STATUS.BAD_REQUEST).render("manager/edit-theater", {
        theater: {
          ...existingTheater,
          ...req.body,
          _id: req.params.id,
        },
        errors,
        error: firstErrorMessage,
        success: null,
      });
    }

    // Standard HTML form submission for Add Theater
    return res.status(HTTP_STATUS.BAD_REQUEST).render("manager/add-theater", {
      theater: req.body,
      errors,
      error: firstErrorMessage,
      success: null,
    });
  }

  req.body.name = name ? name.trim() : "";
  req.body.email = email ? email.trim().toLowerCase() : "";
  req.body.phone = phone ? String(phone).trim() : "";
  req.body.address = address ? address.trim() : "";
  req.body.city = city ? city.trim() : "";
  req.body.pincode = pincode ? String(pincode).trim() : "";
  req.body.state = state ? state.trim() : "";

  next();
};

module.exports = { validateTheater };
