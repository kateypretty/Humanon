const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    course: user.course,
    yearLevel: user.yearLevel,
    theme: user.theme,
    enableReminders: user.enableReminders,
    reminderHours: user.reminderHours,
    defaultEstimatedMinutes: user.defaultEstimatedMinutes,
    browserNotifications: user.browserNotifications,
  };
}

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
      user: sanitizeUser(user),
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
      user: sanitizeUser(user),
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
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const { theme, enableReminders, reminderHours, defaultEstimatedMinutes, browserNotifications } = req.body;
    const updates = {};

    if (theme === "light" || theme === "dark") updates.theme = theme;
    if (enableReminders !== undefined) updates.enableReminders = Boolean(enableReminders);
    if (reminderHours !== undefined) updates.reminderHours = Math.max(1, Number(reminderHours) || 48);
    if (defaultEstimatedMinutes !== undefined) {
      updates.defaultEstimatedMinutes = Math.max(5, Number(defaultEstimatedMinutes) || 60);
    }
    if (browserNotifications !== undefined) updates.browserNotifications = Boolean(browserNotifications);

    await user.update(updates);
    return res.status(200).json({ message: "Settings updated", data: sanitizeUser(user) });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const { name, username, email, course, yearLevel, currentPassword, newPassword } = req.body;

    if (!username || !email) {
      return res.status(400).json({ error: "Username and email are required." });
    }

    const updates = {
      name: (name || "").trim(),
      username: username.trim(),
      email: email.trim(),
      ...(course !== undefined ? { course: String(course).trim() } : {}),
      ...(yearLevel !== undefined ? { yearLevel: String(yearLevel).trim() } : {}),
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
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};
