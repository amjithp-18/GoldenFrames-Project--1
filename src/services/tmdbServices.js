const axios = require("axios");
const https = require("https");
const Movie = require("../models/movies");

// Force IPv4 to prevent ECONNRESET issues with TMDB API on Windows
const ipv4Agent = new https.Agent({ family: 4 });

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE_POSTER = "https://image.tmdb.org/t/p/w500";
const TMDB_IMAGE_BASE_BACKDROP = "https://image.tmdb.org/t/p/w1280";

// Comprehensive TMDB Genre ID Map
const GENRE_MAP = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
};

/**
 * Search movies from TMDB API and mark whether each is already added to the database.
 */
async function searchMovies(query) {
  if (!query || !query.trim()) {
    return { movies: [], count: 0 };
  }

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    throw new Error("TMDB_API_KEY is not configured in server environment.");
  }

  const response = await axios.get(`${TMDB_BASE_URL}/search/movie`, {
    params: {
      api_key: apiKey,
      query: query.trim(),
      include_adult: false,
      language: "en-US",
      page: 1,
    },
    httpsAgent: ipv4Agent,
    timeout: 8000,
  });

  const rawResults = (response.data && response.data.results) || [];

  // Extract TMDB IDs to check which ones already exist in our DB (active or removed)
  const tmdbIds = rawResults.map((m) => m.id);
  const existingMovies = await Movie.find(
    { tmdbId: { $in: tmdbIds } },
    { tmdbId: 1, isActive: 1 }
  ).lean();

  const existingMap = new Map(
    existingMovies.map((m) => [m.tmdbId, m])
  );

  const movies = rawResults.map((m) => {
    const genres = (m.genre_ids || [])
      .map((id) => GENRE_MAP[id])
      .filter(Boolean);

    const year = m.release_date ? m.release_date.split("-")[0] : "N/A";
    const rating =
      typeof m.vote_average === "number"
        ? Math.round(m.vote_average * 10) / 10
        : 0;

    const existingDoc = existingMap.get(m.id);
    const isAdded = Boolean(existingDoc && existingDoc.isActive !== false);
    const isRemoved = Boolean(existingDoc && existingDoc.isActive === false);

    return {
      tmdbId: m.id,
      title: m.title || "Untitled",
      overview: m.overview || "",
      poster: m.poster_path
        ? `${TMDB_IMAGE_BASE_POSTER}${m.poster_path}`
        : "",
      backdrop: m.backdrop_path
        ? `${TMDB_IMAGE_BASE_BACKDROP}${m.backdrop_path}`
        : "",
      releaseDate: m.release_date || null,
      year,
      rating,
      genres,
      isAdded,
      isRemoved,
      dbMovieId: existingDoc ? existingDoc._id.toString() : null,
    };
  });

  return {
    movies,
    count: movies.length,
  };
}

/**
 * Get detailed movie information from TMDB API by ID.
 * @param {number|string} tmdbId
 * @returns {Promise<object>}
 */
async function getMovieDetails(tmdbId) {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    throw new Error("TMDB_API_KEY is not configured in server environment.");
  }

  const response = await axios.get(`${TMDB_BASE_URL}/movie/${tmdbId}`, {
    params: {
      api_key: apiKey,
      language: "en-US",
    },
    httpsAgent: ipv4Agent,
    timeout: 8000,
  });

  const m = response.data;
  const existing = await Movie.findOne({ tmdbId: Number(tmdbId) }).lean();

  const genres = (m.genres || []).map((g) => g.name);
  const year = m.release_date ? m.release_date.split("-")[0] : "N/A";
  const rating =
    typeof m.vote_average === "number"
      ? Math.round(m.vote_average * 10) / 10
      : 0;

  return {
    tmdbId: m.id,
    title: m.title || "Untitled",
    overview: m.overview || "",
    poster: m.poster_path
      ? `${TMDB_IMAGE_BASE_POSTER}${m.poster_path}`
      : "",
    backdrop: m.backdrop_path
      ? `${TMDB_IMAGE_BASE_BACKDROP}${m.backdrop_path}`
      : "",
    releaseDate: m.release_date || null,
    year,
    rating,
    genres,
    runtime: m.runtime || 0,
    status: m.status || "",
    isAdded: Boolean(existing && existing.isActive !== false),
    isRemoved: Boolean(existing && existing.isActive === false),
    dbMovieId: existing ? existing._id.toString() : null,
  };
}

module.exports = {
  searchMovies,
  getMovieDetails,
};
