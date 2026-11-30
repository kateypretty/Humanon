const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");

exports.register = async (req, res) => {
  try {
    const { username, email, password, course, yearLevel } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ error: "Username, email, and password are required." });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ username, email, passwordHash, course, yearLevel });
    const token = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, { expiresIn: "7d" });

    return res.status(201).json({
      message: "Account created",
      token,
      user: { id: user.id, username: user.username, email: user.email, theme: user.theme },
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ where: { username } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid username or password." });
    }
    const token = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_SECRET, { expiresIn: "7d" });
    return res.status(200).json({
      token,
      user: { id: user.id, username: user.username, email: user.email, theme: user.theme },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getProfile = async (req, res) => {
  const user = await User.findByPk(req.user.id, { attributes: { exclude: ["passwordHash"] } });
  return res.status(200).json({ data: user });
};

exports.updateSettings = async (req, res) => {
  const user = await User.findByPk(req.user.id);
  await user.update(req.body);
  return res.status(200).json({ message: "Settings updated", data: user });
};
exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const { name, username, email, currentPassword, newPassword } = req.body;

    if (!username || !email) {
      return res.status(400).json({ error: "Username and email are required." });
    }

    const updates = {
      name: (name || "").trim(),
      username: username.trim(),
      email: email.trim(),
    };

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: "Current password is required to set a new password." });
      }
      const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: "Current password is incorrect." });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ error: "New password must be at least 6 characters." });
      }
      updates.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    await user.update(updates);

    return res.status(200).json({
      message: "Profile updated successfully.",
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        theme: user.theme,
      },
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};