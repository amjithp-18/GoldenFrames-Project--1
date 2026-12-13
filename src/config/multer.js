const multer = require("multer");
const path = require("path");

const storage = multer.diskStorage({

    destination: function (req, file, cb) {

        cb(null, "src/public/uploads/profiles");

    },

    filename: function (req, file, cb) {

        const uniqueName = Date.now() + path.extname(file.originalname);

        cb(null, uniqueName);

    }

});

const fileFilter = (req, file, cb) => {

    if (file.mimetype.startsWith("image/")) {

        cb(null, true);

    } else {

        cb(new Error("Only image files are allowed."), false);

    }

};

const upload = multer({
    storage,
    fileFilter
});

const theaterStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, "src/public/uploads");
    },
    filename: function (req, file, cb) {
        const uniqueName = Date.now() + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const theaterFileFilter = (req, file, cb) => {
    if (file.fieldname === "banner") {
        if (file.mimetype.startsWith("image/")) {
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
        cb(null, true);
    }
};

const theaterUpload = multer({
    storage: theaterStorage,
    fileFilter: theaterFileFilter
});

const fs = require("fs");
const offerUploadDir = path.join(__dirname, "../public/uploads/offers");
if (!fs.existsSync(offerUploadDir)) {
    try {
        fs.mkdirSync(offerUploadDir, { recursive: true });
    } catch (e) {
        console.error("Could not create offer uploads directory:", e.message);
    }
}

const offerStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, offerUploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueName = "offer-" + Date.now() + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const offerFileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
        cb(null, true);
    } else {
        cb(new Error("Only image files are allowed for offer banners."), false);
    }
};

const offerUpload = multer({
    storage: offerStorage,
    fileFilter: offerFileFilter,
    limits: { fileSize: 5 * 1024 * 1024 }
});

const movieUploadDir = path.join(__dirname, "../public/uploads/movies");
if (!fs.existsSync(movieUploadDir)) {
    try {
        fs.mkdirSync(movieUploadDir, { recursive: true });
    } catch (e) {
        console.error("Could not create movie uploads directory:", e.message);
    }
}

const movieStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, movieUploadDir);
    },
    filename: function (req, file, cb) {
        const randomSuffix = Math.round(Math.random() * 1e4);
        const uniqueName = `movie-${file.fieldname}-${Date.now()}-${randomSuffix}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});

const movieFileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
        cb(null, true);
    } else {
        cb(new Error("Only image files (JPG, PNG, WebP) are allowed for movie posters and backdrops."), false);
    }
};

const movieUpload = multer({
    storage: movieStorage,
    fileFilter: movieFileFilter,
    limits: { fileSize: 5 * 1024 * 1024 }
});

module.exports = upload;
module.exports.theaterUpload = theaterUpload;
module.exports.offerUpload = offerUpload;
module.exports.movieUpload = movieUpload;