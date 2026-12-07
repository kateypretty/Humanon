const jwt = require("jsonwebtoken");
const { User } = require("../models");

module.exports = async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Access denied. No token provided." });
  }

  try {
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.id, {
      attributes: ["id", "username", "role", "isActive"],
    });

    if (!user) {
      return res.status(401).json({ error: "User account no longer exists." });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: "Account is deactivated. Contact an administrator." });
    }

    req.user = {
      id: user.id,
      username: user.username,
      role: user.role || "STUDENT",
      isActive: user.isActive,
    };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token." });
  }
};