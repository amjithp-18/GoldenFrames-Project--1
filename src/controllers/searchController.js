'use strict';

const searchService = require('../services/searchService');
const HTTP_STATUS = require('../constants/statusCodes');
const MESSAGES = require('../constants/messages');

// Navbar live-search suggestions (JSON)
exports.getSuggestions = async (req, res) => {
  try {
    const { q, limit } = req.query;

    if (!q || !q.trim()) {
      return res.status(HTTP_STATUS.OK).json({ success: true, movies: [] });
    }

    if (q.trim().length < 1) {
      return res.status(HTTP_STATUS.OK).json({ success: true, movies: [] });
    }

    const result = await searchService.getMovieSuggestions(q, limit);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      movies:  result.movies,
    });
  } catch (err) {
    console.error('Search suggestions error:', err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.MOVIE.SUGGESTIONS_FAILED,
      movies:  [],
    });
  }
};


exports.searchMoviesApi = async (req, res) => {
  try {
    const { q, genre, lang, year, status, minRating, sort, page, limit } = req.query;

    const result = await searchService.searchMovies({
      q, genre, lang, year, status, minRating, sort, page, limit,
    });

    return res.status(HTTP_STATUS.OK).json({
      success:    true,
      movies:     result.movies,
      total:      result.total,
      page:       result.page,
      totalPages: result.totalPages,
      limit:      result.limit,
    });
  } catch (err) {
    console.error('Search movies API error:', err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success:    false,
      message:    MESSAGES.MOVIE.SEARCH_FAILED,
      movies:     [],
      total:      0,
      page:       1,
      totalPages: 0,
    });
  }
};


exports.getFilters = async (req, res) => {
  try {
    const [genres, languages] = await Promise.all([
      searchService.getDistinctGenres(),
      searchService.getDistinctLanguages(),
    ]);

    return res.status(HTTP_STATUS.OK).json({ success: true, genres, languages });
  } catch (err) {
    console.error('Search filters error:', err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false, genres: [], languages: [],
    });
  }
};


exports.getSearchPage = async (req, res) => {
  try {
    const { q = '', genre = '', lang = '', year = '', sort = 'newest', page = 1, type = 'movies' } = req.query;

    const selectedCity =
      req.session.selectedCity ||
      req.session.userCity ||
      (req.session.user && (req.session.user.selectedCity || req.session.user.userCity)) ||
      '';

    const [genres, languages] = await Promise.all([
      searchService.getDistinctGenres(),
      searchService.getDistinctLanguages(),
    ]);

    return res.render('user/search', {
      user:         req.session.user || null,
      initialCity:  selectedCity,
      query:        q,
      genre,
      lang,
      year,
      sort,
      page:         parseInt(page, 10) || 1,
      type,
      genres,
      languages,
    });
  } catch (err) {
    console.error('Search page error:', err);
    return res.render('user/search', {
      user:        req.session.user || null,
      initialCity: '',
      query:       req.query.q || '',
      genre:       '',
      lang:        '',
      year:        '',
      sort:        'newest',
      page:        1,
      type:        'movies',
      genres:      [],
      languages:   [],
    });
  }
};


exports.getMoviesPage = async (req, res) => {
  try {
    const {
      q = '',
      genre = '',
      lang = '',
      status = '',
      minRating = '',
      sort = 'newest',
      page = 1,
    } = req.query;

    const selectedCity =
      req.session.selectedCity ||
      req.session.userCity ||
      (req.session.user && (req.session.user.selectedCity || req.session.user.userCity)) ||
      '';

    const [genres, languages, searchResult] = await Promise.all([
      searchService.getDistinctGenres(),
      searchService.getDistinctLanguages(),
      searchService.searchMovies({
        q,
        genre,
        lang,
        status,
        minRating,
        sort,
        page,
        limit: 12,
      }),
    ]);

    return res.render('user/movies', {
      user:         req.session.user || null,
      initialCity:  selectedCity,
      title:        'Explore Movies | GoldenFrames',
      movies:       searchResult.movies,
      total:        searchResult.total,
      page:         searchResult.page,
      totalPages:   searchResult.totalPages,
      limit:        searchResult.limit,
      query:        q,
      genre,
      lang,
      status,
      minRating,
      sort,
      genres,
      languages,
    });
  } catch (err) {
    console.error('Movies page error:', err);
    return res.render('user/movies', {
      user:        req.session.user || null,
      initialCity: '',
      title:       'Explore Movies | GoldenFrames',
      movies:      [],
      total:       0,
      page:        1,
      totalPages:  0,
      limit:       12,
      query:       req.query.q || '',
      genre:       '',
      lang:        '',
      status:      '',
      minRating:   '',
      sort:        'newest',
      genres:      [],
      languages:   [],
    });
  }
};
