const { Op } = require("sequelize");
const { sequelize, User, Task, Subject, StudySession, Announcement, AdminActivity } = require("../models");

const { audienceLabel, publishedAnnouncements } = require("../utils/announcements");

const VALID_LEVELS = new Set(["INFO", "WARNING", "URGENT"]);
const ACTIVITY_PAGE_SIZE = 25;

function recordUserChange({ actor, target, action, previousValue, newValue, reason }, transaction) {
  return AdminActivity.create({
    actorId: actor.id,
    actorUsername: actor.username,
    targetId: target.id,
    targetUsername: target.username,
    action,
    previousValue,
    newValue,
    reason,
  }, { transaction });
}

exports.getActivity = async (req, res) => {
  try {
    const page = Number(req.query.page ?? 1);
    const offset = (page - 1) * ACTIVITY_PAGE_SIZE;
    if (page < 1 || !Number.isSafeInteger(page) || !Number.isSafeInteger(offset)) {
      return res.status(400).json({ error: "Page must be a positive integer." });
    }

    const where = {};
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      where[Op.or] = [
        { actorUsername: { [Op.iLike]: pattern } },
        { targetUsername: { [Op.iLike]: pattern } },
      ];
    }

    const rows = await AdminActivity.findAll({
      where,
      order: [["createdAt", "DESC"], ["id", "DESC"]],
      limit: ACTIVITY_PAGE_SIZE + 1,
      offset,
    });
    return res.status(200).json({
      data: rows.slice(0, ACTIVITY_PAGE_SIZE),
      hasMore: rows.length > ACTIVITY_PAGE_SIZE,
    });
  } catch (err) {
    console.error("Failed to load admin activity:", err);
    return res.status(500).json({ error: "Could not load admin activity." });
  }
};

exports.getOverview = async (req, res) => {
  try {
    const now = new Date();
    const [users, tasks, subjects, sessions, announcements] = await Promise.all([
      User.findAll({ attributes: ["id", "role", "isActive"] }),
      Task.findAll({ attributes: ["id", "status", "dueDate"] }),
      Subject.count(),
      StudySession.findAll({ where: { mode: "FOCUS" }, attributes: ["durationMinutes"] }),
      Announcement.count({ where: publishedAnnouncements(now) }),
    ]);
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
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const result = await sequelize.transaction(async (transaction) => {
      const target = await User.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!target) return { status: 404, error: "User not found." };

      const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !target.isActive;
      if (isActive !== target.isActive) {
        if (!isActive && (!reason || reason.length > 500)) {
          return { status: 400, error: "Enter a deactivation reason between 1 and 500 characters." };
        }

        const previousValue = target.isActive ? "ACTIVE" : "DEACTIVATED";
        await target.update({ isActive }, { transaction });
        await recordUserChange({
          actor: req.user,
          target,
          action: isActive ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED",
          previousValue,
          newValue: isActive ? "ACTIVE" : "DEACTIVATED",
          reason: isActive ? null : reason,
        }, transaction);
      }

      return { data: { id: target.id, isActive: target.isActive } };
    });

    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(200).json({
      message: result.data.isActive ? "User account activated." : "User account deactivated.",
      data: result.data,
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
    const nextRole = req.body?.role === "ADMIN" ? "ADMIN" : "STUDENT";
    const target = await sequelize.transaction(async (transaction) => {
      const account = await User.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (account && account.role !== nextRole) {
        const previousValue = account.role;
        await account.update({ role: nextRole }, { transaction });
        await recordUserChange({
          actor: req.user,
          target: account,
          action: "ROLE_CHANGED",
          previousValue,
          newValue: nextRole,
        }, transaction);
      }
      return account;
    });
    if (!target) return res.status(404).json({ error: "User not found." });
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

exports.getAnnouncementAudiences = async (req, res) => {
  try {
    const students = await User.findAll({
      attributes: ["course", "yearLevel"],
      where: { role: "STUDENT", isActive: true },
      group: ["course", "yearLevel"],
      raw: true,
    });

    function options(field) {
      const labels = students.map((student) => audienceLabel(student[field])).filter(Boolean);
      const sorted = labels.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      return [...new Map(sorted.map((label) => [label.toLowerCase(), label])).values()];
    }

    return res.json({ data: { courses: options("course"), yearLevels: options("yearLevel") } });
  } catch (err) {
    console.error("Failed to load announcement audiences:", err);
    return res.status(500).json({ error: "Could not load student groups." });
  }
};

exports.createAnnouncement = async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const body = String(req.body.body || "").trim();
    const level = VALID_LEVELS.has(req.body.level) ? req.body.level : "INFO";
    const { targetCourse, targetYearLevel } = req.body;
    const publishAt = req.body.publishAt ? new Date(req.body.publishAt) : null;
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
    const now = new Date();

    if (!title || !body) {
      return res.status(400).json({ error: "Announcement title and message are required." });
    }
    if (req.body.publishAt && (typeof req.body.publishAt !== "string" || Number.isNaN(publishAt.getTime()))) {
      return res.status(400).json({ error: "Invalid publish date." });
    }
    if (req.body.expiresAt && (typeof req.body.expiresAt !== "string" || Number.isNaN(expiresAt.getTime()))) {
      return res.status(400).json({ error: "Invalid expiration date." });
    }
    if (expiresAt && expiresAt.getTime() <= Math.max(now.getTime(), publishAt?.getTime() ?? 0)) {
      return res.status(400).json({ error: "Expiration must be after the publish time." });
    }
    if (targetCourse != null && (typeof targetCourse !== "string" || audienceLabel(targetCourse).length > 100)) {
      return res.status(400).json({ error: "Invalid target course." });
    }
    if (targetYearLevel != null && (typeof targetYearLevel !== "string" || audienceLabel(targetYearLevel).length > 50)) {
      return res.status(400).json({ error: "Invalid target year level." });
    }

    const created = await Announcement.create({
      title: title.slice(0, 160),
      body,
      level,
      isActive: true,
      publishAt,
      expiresAt,
      targetCourse: audienceLabel(targetCourse) || null,
      targetYearLevel: audienceLabel(targetYearLevel) || null,
      createdById: req.user.id,
    });

    return res.status(201).json({
      message: publishAt && publishAt > now ? "Announcement scheduled." : "Announcement published.",
      data: created,
    });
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