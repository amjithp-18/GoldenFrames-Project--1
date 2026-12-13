const Movie = require("../models/movies");
const movieLifecycleService = require("../services/movieLifecycleService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");


exports.getMovies = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 10;

    const movies = await Movie.find({ isActive: true })
      .select("_id title poster rating genres runtime releaseDate backdrop overview trailerUrl isFeatured isTrending")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      movies,
    });
  } catch (error) {
    console.error("GET /api/movies error:", error);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.MOVIE.FETCH_FAILED,
      movies: [],
    });
  }
};

/**
 * Returns the latest active movies (max 5) for the homepage hero carousel using FIFO rotation.
 */
exports.getFeaturedMovies = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 5);
    const movies = await movieLifecycleService.getHeroBannerMovies(limit);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      count: movies.length,
      movies,
    });
  } catch (error) {
    console.error("GET /api/movies/featured error:", error);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.MOVIE.FETCH_FEATURED_FAILED,
      movies: [],
    });
  }
};

/**
 * Render or show movie details page
 */
exports.getMovieById = async (req, res) => {
  try {
    const { id } = req.params;
    const movie = await Movie.findById(id).lean();

    if (!movie || !movie.isActive) {
      return res.status(HTTP_STATUS.NOT_FOUND).render("user/home", {
        error: MESSAGES.MOVIE.NOT_FOUND,
        user: req.session.user || null,
      });
    }

    return res.redirect(`/theaters?movie=${encodeURIComponent(movie._id)}`);
  } catch (error) {
    console.error("GET /movies/:id error:", error);
    return res.redirect("/");
  }
};
