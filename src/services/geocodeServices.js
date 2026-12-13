const axios = require("axios");

/**
 * OpenCage Geocoding Service
 * Provides forward geocoding, reverse geocoding, and coordinate lookups.
 */

/**
 * Search locations dynamically using OpenCage Geocoding API.
 * Normalizes results into a standardized, rich structure for both User and Manager modules.
 * 
 * @param {string} query - The search query (e.g., "Kannur", "Edappally Kochi")
 * @param {number} [limit=10] - Number of results to request
 * @returns {Promise<Array<{
 *   name: string,
 *   city: string,
 *   district: string,
 *   state: string,
 *   country: string,
 *   pincode: string,
 *   latitude: number|null,
 *   longitude: number|null,
 *   lat: number|null,
 *   lng: number|null,
 *   formattedAddress: string
 * }>>}
 */
exports.searchLocations = async (query, limit = 10) => {
  try {
    if (!query || typeof query !== "string" || !query.trim()) {
      return [];
    }

    const apiKey = process.env.OPENCAGE_API_KEY;
    if (!apiKey) {
      console.error("OpenCage API Error: OPENCAGE_API_KEY is not configured.");
      return [];
    }

    const response = await axios.get("https://api.opencagedata.com/geocode/v1/json", {
      params: {
        q: query.trim(),
        key: apiKey,
        limit: Math.min(Math.max(limit, 5), 20),
        no_annotations: 1,
        language: "en"
      },
      timeout: 6000
    });

    if (!response.data || !Array.isArray(response.data.results)) {
      return [];
    }

    const rawResults = response.data.results;
    const locations = [];
    const seen = new Set();

    for (const place of rawResults) {
      const components = place.components || {};

      // Fallback hierarchy for city: city -> town -> municipality -> village -> suburb
      const city =
        components.city ||
        components.town ||
        components.municipality ||
        components.village ||
        components.suburb ||
        "";

      // Fallback hierarchy for district: county -> state_district -> district
      const district =
        components.county ||
        components.state_district ||
        components.district ||
        "";

      // Fallback hierarchy for state
      const state =
        components.state ||
        components.state_district ||
        "";

      // Primary name / place display title
      const name =
        city ||
        components.building ||
        components.railway ||
        components.road ||
        district ||
        state ||
        (place.formatted ? place.formatted.split(",")[0].trim() : "");

      if (!name && !city && !state) continue;

      const country = components.country || "India";
      const pincode = components.postcode || components.postal_code || "";
      const lat = place.geometry ? Number(place.geometry.lat) : null;
      const lng = place.geometry ? Number(place.geometry.lng) : null;
      const formattedAddress = place.formatted || [name, district, state, country].filter(Boolean).join(", ");

      const latNum = lat !== null ? Number(lat.toFixed(6)) : null;
      const lngNum = lng !== null ? Number(lng.toFixed(6)) : null;

      // Deduplicate results with identical formattedAddress and coordinates
      const dedupeKey = `${formattedAddress.toLowerCase().trim()}|${(latNum || 0).toFixed(3)}|${(lngNum || 0).toFixed(3)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      locations.push({
        name: name.trim() || city.trim(),
        city: city.trim() || name.trim(),
        district: district.trim(),
        state: state.trim(),
        country: country.trim(),
        pincode: pincode.trim(),
        latitude: latNum,
        longitude: lngNum,
        lat: latNum,
        lng: lngNum,
        formattedAddress: formattedAddress.trim()
      });
    }

    return locations;
  } catch (err) {
    console.error("OpenCage Geocode Search Error:", err.message);
    return [];
  }
};


exports.reverseGeocode = async (lat, lng) => {
  try {
    const apiKey = process.env.OPENCAGE_API_KEY;
    if (!apiKey) return null;

    const response = await axios.get("https://api.opencagedata.com/geocode/v1/json", {
      params: {
        q: `${lat},${lng}`,
        key: apiKey,
        limit: 1,
        no_annotations: 1,
        language: "en"
      },
      timeout: 6000
    });

    const result = response.data?.results?.[0];
    if (!result) return null;

    const components = result.components || {};
    const city =
      components.city ||
      components.town ||
      components.municipality ||
      components.village ||
      components.suburb ||
      "";

    const district =
      components.county ||
      components.state_district ||
      components.district ||
      "";

    const state =
      components.state ||
      components.state_district ||
      "";

    const name =
      city ||
      components.building ||
      components.railway ||
      components.road ||
      district ||
      state ||
      (result.formatted ? result.formatted.split(",")[0].trim() : "");

    const country = components.country || "India";
    const pincode = components.postcode || components.postal_code || "";
    const latNum = result.geometry?.lat ? Number(result.geometry.lat.toFixed(6)) : lat;
    const lngNum = result.geometry?.lng ? Number(result.geometry.lng.toFixed(6)) : lng;
    const formattedAddress = result.formatted || [name, district, state, country].filter(Boolean).join(", ");

    return {
      name: name.trim() || city.trim(),
      city: city.trim() || name.trim(),
      district: district.trim(),
      state: state.trim(),
      country: country.trim(),
      pincode: pincode.trim(),
      latitude: latNum,
      longitude: lngNum,
      lat: latNum,
      lng: lngNum,
      formattedAddress: formattedAddress.trim()
    };
  } catch (err) {
    console.error("OpenCage Reverse Geocode Error:", err.message);
    return null;
  }
};

/**
 * Get coordinates for a specific address.
 * @param {string} address
 * @returns {Promise<{lat: number, lng: number}|null>}
 */
exports.getCoordinates = async (address) => {
  try {
    const results = await exports.searchLocations(address, 1);
    if (!results || results.length === 0) return null;
    return {
      lat: results[0].latitude,
      lng: results[0].longitude
    };
  } catch (err) {
    console.error("Geocode Coordinates Error:", err.message);
    return null;
  }
};
