const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const { User } = require("../models");
const { audienceLabel } = require("../utils/announcements");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9._]{3,30}$/;
const NAME_RE = /^[a-zA-ZÀ-ÿ\s'.-]{2,60}$/;
const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

function buildFullName(firstName, middleName, lastName) {
  return [firstName, middleName, lastName].filter(Boolean).join(" ").trim().slice(0, 180);
}

function validateBirthDate(dobStr) {
  if (!dobStr) return { error: "Date of birth is required." };
  const parsed = new Date(`${dobStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return { error: "Please enter a valid date of birth." };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (parsed > today) return { error: "Date of birth cannot be in the future." };

  let age = today.getFullYear() - parsed.getFullYear();
  const mDiff = today.getMonth() - parsed.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < parsed.getDate())) age -= 1;

  if (age < 13) return { error: "You must be at least 13 years old to create an account." };
  if (age > 120) return { error: "Please enter a valid date of birth." };
  return { value: dobStr };
}

function validatePasswordStrength(password) {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include at least 1 letter and 1 number.";
  }
  return null;
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    firstName: user.firstName || "",
    middleName: user.middleName || "",
    lastName: user.lastName || "",
    dateOfBirth: user.dateOfBirth || null,
    profilePicture: user.profilePicture || "",
    username: user.username,
    email: user.email,
    role: user.role || "STUDENT",
    isActive: user.isActive !== false,
    course: user.course || "",
    yearLevel: user.yearLevel || "",
    theme: user.theme,
    enableReminders: user.enableReminders,
    reminderHours: user.reminderHours,
    defaultEstimatedMinutes: user.defaultEstimatedMinutes,
    browserNotifications: user.browserNotifications,
  };
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role || "STUDENT" },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

exports.register = async (req, res) => {
  try {
    const firstName = String(req.body.firstName || "").trim();
    const middleName = String(req.body.middleName || "").trim();
    const lastName = String(req.body.lastName || "").trim();
    const dateOfBirth = String(req.body.dateOfBirth || "").trim();
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    const totalUsers = await User.count();
    const role = totalUsers === 0 ? "ADMIN" : "STUDENT";
    const isStudent = role !== "ADMIN";

    if (!NAME_RE.test(firstName)) {
      return res.status(400).json({ error: "Please enter a valid first name (at least 2 letters)." });
    }
    if (middleName && !/^[a-zA-Z\u00C0-\u00FF\s'.-]{1,60}$/.test(middleName)) {
      return res.status(400).json({ error: "Middle name contains invalid characters." });
    }
    if (isStudent ? !NAME_RE.test(lastName) : (lastName && !NAME_RE.test(lastName))) {
      return res.status(400).json({ error: "Please enter a valid last name (at least 2 letters)." });
    }

    let validDob = null;
    if (isStudent || dateOfBirth) {
      const dobCheck = validateBirthDate(dateOfBirth);
      if (dobCheck.error) return res.status(400).json({ error: dobCheck.error });
      validDob = dobCheck.value;
    }

    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({ error: "Username must be 3-30 characters (letters, numbers, dots, or underscores)." });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const pwErr = validatePasswordStrength(password);
    if (pwErr) return res.status(400).json({ error: pwErr });

    const fullName = buildFullName(firstName, middleName, lastName);

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: fullName,
      firstName,
      middleName,
      lastName,
      dateOfBirth: validDob,
      username,
      email,
      passwordHash,
      role,
      isActive: true,
    });

    return res.status(201).json({
      message: role === "ADMIN" ? "Admin account created" : "Account created",
      token: signToken(user),
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.username || "").trim();
    const password = String(req.body.password || "");
    if (!identifier || !password) {
      return res.status(400).json({ error: "Please enter your username/email and password." });
    }

    const user = await User.findOne({
      where: {
        [Op.or]: [{ username: identifier }, { email: identifier.toLowerCase() }],
      },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Incorrect username, email, or password." });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: "Account is deactivated. Please contact an administrator." });
    }

    return res.status(200).json({
      token: signToken(user),
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });
    return res.status(200).json({ data: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const { theme } = req.body;
    const updates = {};
    if (theme === "light" || theme === "dark") updates.theme = theme;

    await user.update(updates);
    return res.status(200).json({ message: "Theme updated", data: sanitizeUser(user) });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updateProfilePhoto = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const pic = String(req.body?.profilePicture || "").trim();
    if (pic !== "" && (!IMAGE_DATA_URL_RE.test(pic) || pic.length > 3_200_000)) {
      return res.status(400).json({ error: "Profile photo must be PNG, JPG, or WEBP under 2 MB." });
    }

    await user.update({ profilePicture: pic });
    return res.status(200).json({
      message: pic ? "Profile photo saved." : "Profile photo removed.",
      token: signToken(user),
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const firstName = String(req.body.firstName ?? user.firstName ?? "").trim();
    const middleName = String(req.body.middleName ?? "").trim();
    const lastName = String(req.body.lastName ?? user.lastName ?? "").trim();
    const dateOfBirth = req.body.dateOfBirth !== undefined ? String(req.body.dateOfBirth || "").trim() : (user.dateOfBirth || "");
    const username = String(req.body.username || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const { currentPassword, newPassword, profilePicture } = req.body;
    const isStudent = user.role !== "ADMIN";

    if (isStudent ? !NAME_RE.test(firstName) : (firstName && !NAME_RE.test(firstName))) {
      return res.status(400).json({ error: "Please enter a valid first name (at least 2 letters)." });
    }
    if (middleName && !/^[a-zA-ZÀ-ÿ\s'.-]{1,60}$/.test(middleName)) {
      return res.status(400).json({ error: "Middle name contains invalid characters." });
    }
    if (isStudent ? !NAME_RE.test(lastName) : (lastName && !NAME_RE.test(lastName))) {
      return res.status(400).json({ error: "Please enter a valid last name (at least 2 letters)." });
    }

    let validDob = null;
    if (isStudent || dateOfBirth) {
      const dobCheck = validateBirthDate(dateOfBirth);
      if (dobCheck.error) return res.status(400).json({ error: dobCheck.error });
      validDob = dobCheck.value;
    }

    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({ error: "Username must be 3–30 characters (letters, numbers, dots, or underscores)." });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const updates = {
      firstName,
      middleName,
      lastName,
      name: buildFullName(firstName, middleName, lastName) || user.name || username,
      dateOfBirth: validDob,
      username,
      email,
    };

    if (user.role === "STUDENT") {
      const profileFields = [["course", 100, "Course"], ["yearLevel", 50, "Year level"]];
      for (const [field, limit, label] of profileFields) {
        const value = req.body[field];
        if (value === undefined) continue;
        if (typeof value !== "string" || audienceLabel(value).length > limit) {
          return res.status(400).json({ error: `${label} must be ${limit} characters or fewer.` });
        }
        updates[field] = audienceLabel(value);
      }
    }

    if (profilePicture !== undefined) {
      const pic = String(profilePicture || "").trim();
      if (pic === "") {
        updates.profilePicture = "";
      } else if (!IMAGE_DATA_URL_RE.test(pic) || pic.length > 3_200_000) {
        return res.status(400).json({ error: "Profile photo must be PNG, JPG, or WEBP under 2 MB." });
      } else {
        updates.profilePicture = pic;
      }
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: "Enter your current password to set a new password." });
      }
      const isMatch = await bcrypt.compare(String(currentPassword), user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: "Current password is incorrect." });
      }
      const pwErr = validatePasswordStrength(String(newPassword));
      if (pwErr) return res.status(400).json({ error: pwErr });
      updates.passwordHash = await bcrypt.hash(String(newPassword), 10);
    }

    await user.update(updates);

    return res.status(200).json({
      message: "Profile updated.",
      token: signToken(user),
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(400).json({ error: err.errors?.[0]?.message || err.message });
  }
};