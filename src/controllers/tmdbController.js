const tmdbService = require("../services/tmdbServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.searchMovies = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || !query.trim()) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: MESSAGES.MOVIE.QUERY_REQUIRED,
        movies: [],
      });
    }

    const result = await tmdbService.searchMovies(query);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      count: result.count,
      movies: result.movies,
    });
  } catch (error) {
    console.error("TMDB search error:", error.message || error);

    const status = error.response ? error.response.status : HTTP_STATUS.INTERNAL_SERVER_ERROR;
    return res.status(status).json({
      success: false,
      message: error.message || MESSAGES.MOVIE.TMDB_FETCH_FAILED,
      movies: [],
    });
  }
};

exports.getMovieDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: MESSAGES.MOVIE.ID_REQUIRED,
      });
    }

    const movie = await tmdbService.getMovieDetails(id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      movie,
    });
  } catch (error) {
    console.error("TMDB details error:", error.message || error);

    const status = error.response ? error.response.status : HTTP_STATUS.INTERNAL_SERVER_ERROR;
    return res.status(status).json({
      success: false,
      message: error.message || MESSAGES.MOVIE.TMDB_DETAILS_FAILED,
    });
  }
};
