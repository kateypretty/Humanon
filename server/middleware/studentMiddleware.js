module.exports = function requireStudent(req, res, next) {
  if (!req.user || req.user.role !== "STUDENT") {
    return res.status(403).json({
      error: "This feature is reserved for student accounts. Use the Admin Console instead.",
    });
  }
  next();
};