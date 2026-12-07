const { User, Task, Subject, StudySession, Announcement } = require("../models");

const VALID_LEVELS = new Set(["INFO", "WARNING", "URGENT"]);

exports.getOverview = async (req, res) => {
  try {
    const [users, tasks, subjects, sessions, announcements] = await Promise.all([
      User.findAll({ attributes: ["id", "role", "isActive"] }),
      Task.findAll({ attributes: ["id", "status", "dueDate"] }),
      Subject.count(),
      StudySession.findAll({ where: { mode: "FOCUS" }, attributes: ["durationMinutes"] }),
      Announcement.count({ where: { isActive: true } }),
    ]);

    const now = new Date();
    const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;
    const overdueTasks = tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) < now).length;
    const totalFocusMinutes = sessions.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

    return res.status(200).json({
      data: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.isActive).length,
        adminCount: users.filter((u) => u.role === "ADMIN").length,
        totalTasks: tasks.length,
        completedTasks,
        overdueTasks,
        totalSubjects: subjects,
        totalFocusMinutes,
        activeAnnouncements: announcements,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getUsers = async (req, res) => {
  try {
    const [users, tasks, subjects, sessions] = await Promise.all([
      User.findAll({
        attributes: { exclude: ["passwordHash"] },
        order: [["createdAt", "DESC"]],
      }),
      Task.findAll({ attributes: ["id", "userId", "status"] }),
      Subject.findAll({ attributes: ["id", "userId"] }),
      StudySession.findAll({ where: { mode: "FOCUS" }, attributes: ["userId", "durationMinutes"] }),
    ]);

    const enriched = users.map((u) => {
      const uTasks = tasks.filter((t) => t.userId === u.id);
      const uSubjects = subjects.filter((s) => s.userId === u.id).length;
      const focusMinutes = sessions
        .filter((s) => s.userId === u.id)
        .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

      return {
        ...u.toJSON(),
        taskCount: uTasks.length,
        completedCount: uTasks.filter((t) => t.status === "COMPLETED").length,
        subjectCount: uSubjects,
        focusMinutes,
      };
    });

    return res.status(200).json({ data: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ error: "You cannot deactivate your own admin account." });
    }
    const target = await User.findByPk(req.params.id);
    if (!target) return res.status(404).json({ error: "User not found." });

    const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : !target.isActive;
    await target.update({ isActive });
    return res.status(200).json({
      message: isActive ? "User account activated." : "User account deactivated.",
      data: { id: target.id, isActive: target.isActive },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ error: "You cannot change your own role here." });
    }
    const target = await User.findByPk(req.params.id);
    if (!target) return res.status(404).json({ error: "User not found." });

    const nextRole = req.body.role === "ADMIN" ? "ADMIN" : "STUDENT";
    await target.update({ role: nextRole });
    return res.status(200).json({
      message: `Updated role to ${nextRole}.`,
      data: { id: target.id, role: target.role },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getAnnouncements = async (req, res) => {
  try {
    const list = await Announcement.findAll({
      include: [{ model: User, as: "createdBy", attributes: ["id", "username", "name"] }],
      order: [["createdAt", "DESC"]],
    });
    return res.status(200).json({ data: list });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createAnnouncement = async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const body = String(req.body.body || "").trim();
    const level = VALID_LEVELS.has(req.body.level) ? req.body.level : "INFO";
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;

    if (!title || !body) {
      return res.status(400).json({ error: "Announcement title and message are required." });
    }
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      return res.status(400).json({ error: "Invalid expiration date." });
    }

    const created = await Announcement.create({
      title: title.slice(0, 160),
      body,
      level,
      isActive: true,
      expiresAt,
      createdById: req.user.id,
    });

    return res.status(201).json({ message: "Announcement broadcast published.", data: created });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.toggleAnnouncement = async (req, res) => {
  try {
    const ann = await Announcement.findByPk(req.params.id);
    if (!ann) return res.status(404).json({ error: "Announcement not found." });

    const nextActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !ann.isActive;
    await ann.update({ isActive: nextActive });
    return res.status(200).json({ message: "Announcement updated", data: ann });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteAnnouncement = async (req, res) => {
  try {
    const deleted = await Announcement.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ error: "Announcement not found." });
    return res.status(200).json({ message: "Announcement deleted" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};