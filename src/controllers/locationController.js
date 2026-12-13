const geocodeServices = require("../services/geocodeServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.searchCities = async (req, res) => {
    try {
        const query = (req.query.q || req.query.query || "").trim();

        if (!query) {
            return res.status(HTTP_STATUS.OK).json({
                success: true,
                cities: []
            });
        }

        const cities = await geocodeServices.searchLocations(query, 10);

        return res.status(HTTP_STATUS.OK).json({
            success: true,
            cities: Array.isArray(cities) ? cities : []
        });
    } catch (error) {
        console.error("[LocationController] Search cities error:", error);
        return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
            success: false,
            cities: [],
            message: MESSAGES.LOCATION.SEARCH_FAILED
        });
    }
};

exports.reverseGeocode = async (req, res) => {
    try {
        const lat = parseFloat(req.query.lat);
        const lng = parseFloat(req.query.lng);

        if (isNaN(lat) || isNaN(lng)) {
            return res.status(HTTP_STATUS.BAD_REQUEST).json({
                success: false,
                message: MESSAGES.LOCATION.INVALID_COORDINATES
            });
        }

        const location = await geocodeServices.reverseGeocode(lat, lng);

        if (location && location.name) {
            return res.status(HTTP_STATUS.OK).json({
                success: true,
                city: location.name,
                state: location.state || "",
                country: location.country || "India",
                coordinates: { lat, lng }
            });
        }

        return res.status(HTTP_STATUS.OK).json({
            success: false,
            message: MESSAGES.LOCATION.DETECT_FAILED
        });
    } catch (error) {
        console.error("[LocationController] Reverse geocode error:", error);
        return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: MESSAGES.LOCATION.DETAILS_FAILED
        });
    }
};

exports.setCity = (req, res) => {
    try {
        const { city, state, lat, lng } = req.body;
        if (!city || typeof city !== "string" || !city.trim()) {
            return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: MESSAGES.LOCATION.CITY_REQUIRED });
        }

        const trimmedCity = city.trim();
        req.session.selectedCity = trimmedCity;
        req.session.userCity = trimmedCity;

        if (state) req.session.userState = state;
        if (lat && lng) req.session.userCoords = { lat: Number(lat), lng: Number(lng) };

        if (req.session.user) {
            req.session.user.selectedCity = trimmedCity;
            req.session.user.userCity = trimmedCity;
        }

        return res.status(HTTP_STATUS.OK).json({
            success: true,
            city: trimmedCity,
            message: `Location set to ${trimmedCity}`
        });
    } catch (error) {
        console.error("[LocationController] Set city error:", error);
        return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: MESSAGES.LOCATION.SAVE_CITY_FAILED });
    }
};

exports.getCurrentCity = (req, res) => {
    const city =
        req.session.userCity ||
        req.session.selectedCity ||
        (req.session.user && (req.session.user.userCity || req.session.user.selectedCity)) ||
        null;

    return res.status(HTTP_STATUS.OK).json({
        success: true,
        city
    });
};
