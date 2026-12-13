'use strict';

const Movie  = require('../models/movies');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchRegex(q) {
  if (!q || !q.trim()) return null;
  return new RegExp(escapeRegex(q.trim()), 'i');
}

// Movie Search Suggestions  (GET /api/search/suggestions?q=...)

async function getMovieSuggestions(q, limit = 8) {
  const re = buildSearchRegex(q);
  if (!re) return { movies: [] };

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 8, 1), 20);

  const movies = await Movie.find({
    isActive: true,
    $or: [
      { title: re },
      { genres: re },
      { language: re },
    ],
  })
    .select('_id title poster releaseDate genres rating language runtime')
    .sort({ rating: -1, createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return { movies };
}

// Full Movie Search Results  (GET /api/search/movies?q=&genre=&lang=&year=&sort=&page=)

async function searchMovies({ q, genre, lang, year, status, minRating, sort = 'newest', page = 1, limit = 12 } = {}) {
  const safePage  = Math.max(parseInt(page,  10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 50);
  const skip = (safePage - 1) * safeLimit;

  const filter = { isActive: true };

  if (q && q.trim()) {
    const re = buildSearchRegex(q);
    if (re) {
      filter.$or = [
        { title: re },
        { genres: re },
        { language: re },
      ];
    }
  }

  if (genre && genre.trim() && genre.trim() !== 'all') {
    filter.genres = new RegExp(`^${escapeRegex(genre.trim())}$`, 'i');
  }

  if (lang && typeof lang === 'string') {
    const cleanLang = lang.trim();
    if (cleanLang && cleanLang.toLowerCase() !== 'all' && cleanLang.toLowerCase() !== 'all languages') {
      filter.language = new RegExp(`^\\s*${escapeRegex(cleanLang)}\\s*$`, 'i');
    }
  }

  if (status && status.trim()) {
    const now = new Date();
    if (status.trim() === 'now_showing') {
      filter.$or = [
        { releaseDate: { $lte: now } },
        { releaseDate: null },
      ];
    } else if (status.trim() === 'coming_soon') {
      filter.releaseDate = { $gt: now };
    }
  }

  if (year && /^\d{4}$/.test(year.trim())) {
    const y = parseInt(year.trim(), 10);
    filter.releaseDate = {
      $gte: new Date(`${y}-01-01`),
      $lt:  new Date(`${y + 1}-01-01`),
    };
  }

  if (minRating != null && !isNaN(parseFloat(minRating)) && parseFloat(minRating) > 0) {
    filter.rating = { $gte: parseFloat(minRating) };
  }

  const sortMap = {
    newest:     { releaseDate: -1, createdAt: -1 },
    oldest:     { releaseDate: 1, createdAt: 1 },
    rating:     { rating: -1, createdAt: -1 },
    title:      { title: 1 },
    title_asc:  { title: 1 },
    title_desc: { title: -1 },
    release:    { releaseDate: -1 },
  };
  const sortOpt = sortMap[sort] || sortMap.newest;

  const [movies, total] = await Promise.all([
    Movie.find(filter)
      .select('_id title poster releaseDate genres rating language runtime isFeatured isTrending overview')
      .sort(sortOpt)
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    Movie.countDocuments(filter),
  ]);

  return {
    movies,
    total,
    page:       safePage,
    totalPages: Math.ceil(total / safeLimit),
    limit:      safeLimit,
  };
}

async function getDistinctGenres() {
  const genres = await Movie.distinct('genres', { isActive: true });
  return genres.filter(Boolean).sort();
}

async function getDistinctLanguages() {
  const langs = await Movie.distinct('language', {
    isActive: true,
    language: { $exists: true, $ne: null, $nin: ['', ' '] },
  });
  const cleaned = langs
    .map((l) => (typeof l === 'string' ? l.trim() : ''))
    .filter((l) => l.length > 0);
  return [...new Set(cleaned)].sort();
}

module.exports = {
  getMovieSuggestions,
  searchMovies,
  getDistinctGenres,
  getDistinctLanguages,
};
