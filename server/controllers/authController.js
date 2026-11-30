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