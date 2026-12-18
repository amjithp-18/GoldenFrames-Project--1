const multer = require("multer");

const memoryStorage = multer.memoryStorage();

const imageFileFilter = (errorMessage) => (req, file, cb) => {
  if (file && file.mimetype && file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error(errorMessage), false);
  }
};

// Profile image upload (User & Manager) -> goldenframes/profiles
const upload = multer({
  storage: memoryStorage,
  fileFilter: imageFileFilter("Only image files are allowed."),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Theater banner (image) & license (PDF) upload -> goldenframes/theaters & goldenframes/documents
const theaterFileFilter = (req, file, cb) => {
  if (file.fieldname === "banner") {
    if (file.mimetype && file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Banner must be an image file."), false);
    }
  } else if (file.fieldname === "license") {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("License must be a PDF file."), false);
    }
  } else {
    cb(new Error("Unsupported upload field."), false);
  }
};

const theaterUpload = multer({
  storage: memoryStorage,
  fileFilter: theaterFileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Offer banner upload -> goldenframes/offers
const offerUpload = multer({
  storage: memoryStorage,
  fileFilter: imageFileFilter("Only image files are allowed for offer banners."),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Movie poster & backdrop upload -> goldenframes/movies
const movieUpload = multer({
  storage: memoryStorage,
  fileFilter: imageFileFilter(
    "Only image files (JPG, PNG, WebP) are allowed for movie posters and backdrops."
  ),
  limits: { fileSize: 5 * 1024 * 1024 },
});

module.exports = upload;
module.exports.theaterUpload = theaterUpload;
module.exports.offerUpload = offerUpload;
module.exports.movieUpload = movieUpload;
