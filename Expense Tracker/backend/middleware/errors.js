function notFound(req, res) {
  res.status(404).json({ error: 'The requested page was not found.' });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  console.error(err);
  const status = Number(err.status) || 500;
  res.status(status).json({
    error: status === 500 ? 'Something went wrong. Please try again.' : err.message
  });
}

module.exports = { notFound, errorHandler };
