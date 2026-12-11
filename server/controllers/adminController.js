const { Op } = require("sequelize");
const { sequelize, User, Task, Subject, StudySession, Announcement, AdminActivity, SupportTicket, SupportMessage, Notification } = require("../models");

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

const ACTIVITY_GROUPS = {
  ACCOUNT: ["ACCOUNT_ACTIVATED", "ACCOUNT_DEACTIVATED", "ROLE_CHANGED"],
  SUPPORT: ["SUPPORT_REPLIED", "SUPPORT_RESOLVED"],
  ANNOUNCEMENT: ["ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT_DELETED"],
};

async function syncMissingAnnouncementActivity(reqUser) {
  try {
    const [announcements, existingLogs, primaryAdmin] = await Promise.all([
      Announcement.findAll({
        attributes: ["id", "title", "level", "targetCourse", "createdById", "createdAt"],
        order: [["createdAt", "ASC"]],
      }),
      AdminActivity.findAll({
        where: { action: "ANNOUNCEMENT_CREATED" },
        attributes: ["targetId"],
      }),
      User.findOne({
        where: { role: "ADMIN" },
        attributes: ["id", "username"],
        order: [["id", "ASC"]],
      }),
    ]);

    const loggedIds = new Set(existingLogs.map((row) => row.targetId));
    const missing = announcements.filter((ann) => !loggedIds.has(ann.id));
    if (!missing.length) return;

    const fallbackActorId = primaryAdmin?.id || reqUser?.id || 1;
    const fallbackActorName = String(primaryAdmin?.username || reqUser?.username || "Administrator").slice(0, 100);

    await Promise.all(
      missing.map((ann) =>
        AdminActivity.create({
          actorId: ann.createdById || fallbackActorId,
          actorUsername: fallbackActorName,
          targetId: ann.id,
          targetUsername: String(ann.targetCourse || "all_students").slice(0, 100),
          action: "ANNOUNCEMENT_CREATED",
          previousValue: "NONE",
          newValue: String(ann.level || "INFO").slice(0, 20),
          reason: String(ann.title || "").slice(0, 500),
          createdAt: ann.createdAt,
        }).catch(() => {})
      )
    );
  } catch {
    // Non-blocking sync for legacy announcement records
  }
}

exports.getActivity = async (req, res) => {
  try {
    await syncMissingAnnouncementActivity(req.user);
    const page = Number(req.query.page ?? 1);
    const offset = (page - 1) * ACTIVITY_PAGE_SIZE;
    if (page < 1 || !Number.isSafeInteger(page) || !Number.isSafeInteger(offset)) {
      return res.status(400).json({ error: "Page must be a positive integer." });
    }

    const where = {};
    const category = String(req.query.category || "ALL").toUpperCase();
    if (ACTIVITY_GROUPS[category]) {
      where.action = { [Op.in]: ACTIVITY_GROUPS[category] };
    }

    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      where[Op.or] = [
        { actorUsername: { [Op.iLike]: pattern } },
        { targetUsername: { [Op.iLike]: pattern } },
        { reason: { [Op.iLike]: pattern } },
        { action: { [Op.iLike]: pattern } },
      ];
    }

    const sort = String(req.query.sort || "newest").toLowerCase();
    const order = sort === "oldest"
      ? [["createdAt", "ASC"], ["id", "ASC"]]
      : sort === "action"
      ? [["action", "ASC"], ["createdAt", "DESC"]]
      : [["createdAt", "DESC"], ["id", "DESC"]];

    const [
      { rows, count },
      accountCount,
      supportCount,
      announcementCount,
      totalAll,
    ] = await Promise.all([
      AdminActivity.findAndCountAll({
        where,
        order,
        limit: ACTIVITY_PAGE_SIZE,
        offset,
      }),
      AdminActivity.count({ where: { action: { [Op.in]: ACTIVITY_GROUPS.ACCOUNT } } }),
      AdminActivity.count({ where: { action: { [Op.in]: ACTIVITY_GROUPS.SUPPORT } } }),
      AdminActivity.count({ where: { action: { [Op.in]: ACTIVITY_GROUPS.ANNOUNCEMENT } } }),
      AdminActivity.count(),
    ]);

    const userIds = [...new Set(rows.flatMap((r) => [r.actorId, r.targetId]).filter(Boolean))];
    const users = userIds.length
      ? await User.findAll({
          where: { id: { [Op.in]: userIds } },
          attributes: ["id", "firstName", "lastName", "name", "username", "role", "profilePicture"],
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    const formatActorName = (u, fallback) => {
      if (u?.role === "ADMIN" || String(fallback || "").toLowerCase() === "administrator") return "Administrator";
      return [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.name || u?.username || fallback || "Administrator";
    };
    const formatTargetName = (u, fallback) =>
      [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.name || u?.username || fallback || "";

    const enriched = rows.map((r) => {
      const actorUser = userMap.get(r.actorId);
      const targetUser = r.action.startsWith("ANNOUNCEMENT") ? null : userMap.get(r.targetId);
      return {
        ...r.get({ plain: true }),
        actorAvatar: actorUser?.profilePicture || "",
        targetAvatar: targetUser?.profilePicture || "",
        actorDisplayName: formatActorName(actorUser, r.actorUsername),
        targetDisplayName: r.action.startsWith("ANNOUNCEMENT")
          ? (r.targetUsername === "all_students" ? "All Students" : r.targetUsername)
          : formatTargetName(targetUser, r.targetUsername),
      };
    });

    return res.status(200).json({
      data: enriched,
      page,
      totalMatching: count,
      totalPages: Math.max(1, Math.ceil(count / ACTIVITY_PAGE_SIZE)),
      hasMore: offset + rows.length < count,
      summary: { total: totalAll, accountCount, supportCount, announcementCount },
    });
  } catch (err) {
    console.error("Failed to load admin activity:", err);
    return res.status(500).json({ error: "Could not load admin activity." });
  }
};

exports.getOverview = async (req, res) => {
  try {
    const now = new Date();
    const [users, tasks, subjects, sessions, announcements, allTickets] = await Promise.all([
      User.findAll({ attributes: ["id", "role", "isActive"] }),
      Task.findAll({ attributes: ["id", "status", "dueDate", "createdAt"] }),
      Subject.count(),
      StudySession.findAll({ where: { mode: "FOCUS" }, attributes: ["durationMinutes", "completedAt"] }),
      Announcement.count({ where: publishedAnnouncements(now) }),
      SupportTicket.findAll({ attributes: ["status"] }).catch(() => []),
    ]);
    const openSupportTickets = allTickets.filter((t) => t.status === "OPEN").length;
    const resolvedSupportTickets = allTickets.filter((t) => t.status === "RESOLVED").length;
    const totalSupportTickets = allTickets.length;

    const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;
    const inProgressTasks = tasks.filter((t) => t.status === "IN_PROGRESS").length;
    const pendingTasks = tasks.filter((t) => t.status === "PENDING").length;
    const overdueTasks = tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) < now).length;
    const totalFocusMinutes = sessions.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

    const dayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short" });
    const weeklyActivity = [];
    for (let i = 6; i >= 0; i--) {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 0, 0, 0, 0);
      const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 23, 59, 59, 999);
      const tasksCreated = tasks.filter((t) => {
        const d = new Date(t.createdAt);
        return d >= dayStart && d <= dayEnd;
      }).length;
      const focusMinutes = sessions
        .filter((s) => {
          const d = new Date(s.completedAt);
          return d >= dayStart && d <= dayEnd;
        })
        .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);
      weeklyActivity.push({
        label: dayFormatter.format(dayStart),
        tasksCreated,
        focusMinutes,
      });
    }

    return res.status(200).json({
      data: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.isActive).length,
        studentCount: users.filter((u) => u.role === "STUDENT").length,
        adminCount: users.filter((u) => u.role === "ADMIN").length,
        totalTasks: tasks.length,
        pendingTasks,
        inProgressTasks,
        completedTasks,
        overdueTasks,
        totalSubjects: subjects,
        totalFocusMinutes,
        activeAnnouncements: announcements,
        openSupportTickets,
        resolvedSupportTickets,
        totalSupportTickets,
        weeklyActivity,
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

    await AdminActivity.create({
      actorId: req.user.id,
      actorUsername: String(req.user.username || "Administrator").slice(0, 100),
      targetId: created.id,
      targetUsername: String(audienceLabel(targetCourse) || "all_students").slice(0, 100),
      action: "ANNOUNCEMENT_CREATED",
      previousValue: "NONE",
      newValue: String(level).slice(0, 20),
      reason: created.title.slice(0, 500),
    }).catch(() => {});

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

    await AdminActivity.create({
      actorId: req.user.id,
      actorUsername: String(req.user.username || "Administrator").slice(0, 100),
      targetId: ann.id,
      targetUsername: String(ann.targetCourse || "all_students").slice(0, 100),
      action: "ANNOUNCEMENT_UPDATED",
      previousValue: nextActive ? "ARCHIVED" : "ACTIVE",
      newValue: nextActive ? "ACTIVE" : "ARCHIVED",
      reason: String(ann.title || "").slice(0, 500),
    }).catch(() => {});

    return res.status(200).json({ message: "Announcement updated", data: ann });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteAnnouncement = async (req, res) => {
  try {
    const ann = await Announcement.findByPk(req.params.id);
    if (!ann) return res.status(404).json({ error: "Announcement not found." });
    const snapshot = { id: ann.id, title: ann.title, level: ann.level, targetCourse: ann.targetCourse };
    await ann.destroy();

    await AdminActivity.create({
      actorId: req.user.id,
      actorUsername: String(req.user.username || "Administrator").slice(0, 100),
      targetId: snapshot.id,
      targetUsername: String(snapshot.targetCourse || "all_students").slice(0, 100),
      action: "ANNOUNCEMENT_DELETED",
      previousValue: String(snapshot.level || "INFO").slice(0, 20),
      newValue: "DELETED",
      reason: String(snapshot.title || "").slice(0, 500),
    }).catch(() => {});

    return res.status(200).json({ message: "Announcement deleted" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

async function syncAdminNotifications(adminId) {
  const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const [openTickets, recentStudents] = await Promise.all([
    SupportTicket.findAll({
      where: { status: "OPEN" },
      include: [{ model: User, as: "student", attributes: ["id", "name", "username"] }],
      order: [["id", "DESC"]],
    }),
    User.findAll({
      where: { role: "STUDENT", createdAt: { [Op.gte]: twoWeeksAgo } },
      attributes: ["id", "name", "firstName", "lastName", "username", "email", "createdAt"],
      order: [["id", "DESC"]],
      limit: 25,
    }),
  ]);

  for (const t of openTickets) {
    const sender = t.student ? `@${t.student.username}` : "a student";
    await Notification.findOrCreate({
      where: { userId: adminId, dedupeKey: `admin-support-${t.id}` },
      defaults: {
        userId: adminId,
        dedupeKey: `admin-support-${t.id}`,
        title: `Support Request #${t.id}: ${t.subject}`,
        message: `Submitted by ${sender} — ${String(t.description || "").slice(0, 160)}`,
        type: "SUPPORT",
      },
    });
  }

  for (const s of recentStudents) {
    const label = [s.firstName, s.lastName].filter(Boolean).join(" ") || s.name || s.username;
    await Notification.findOrCreate({
      where: { userId: adminId, dedupeKey: `admin-student-${s.id}` },
      defaults: {
        userId: adminId,
        dedupeKey: `admin-student-${s.id}`,
        title: `New Student Account: ${label}`,
        message: `@${s.username} (${s.email}) registered a student account.`,
        type: "NEW_STUDENT",
      },
    });
  }

  return openTickets.length;
}

exports.getAdminNotifications = async (req, res) => {
  try {
    const includeDismissed = req.query.includeDismissed === "true";
    const openSupportCount = await syncAdminNotifications(req.user.id);

    const rows = await Notification.findAll({
      where: {
        userId: req.user.id,
        type: { [Op.in]: ["SUPPORT", "NEW_STUDENT", "SYSTEM"] },
        ...(includeDismissed ? {} : { isDismissed: false }),
      },
      order: [["isRead", "ASC"], ["createdAt", "DESC"]],
    });

    const unreadCount = rows.filter((n) => !n.isRead && !n.isDismissed).length;
    return res.status(200).json({
      count: rows.length,
      unreadCount,
      openSupportCount,
      data: rows,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.markAdminNotifRead = async (req, res) => {
  try {
    const notif = await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!notif) return res.status(404).json({ error: "Notification not found." });
    const nextRead = req.body?.isRead !== undefined ? Boolean(req.body.isRead) : true;
    await notif.update({ isRead: nextRead });
    return res.status(200).json({ message: nextRead ? "Marked as read" : "Marked as unread", data: notif });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.markAllAdminNotifsRead = async (req, res) => {
  try {
    await Notification.update(
      { isRead: true },
      { where: { userId: req.user.id, isDismissed: false, isRead: false } }
    );
    return res.status(200).json({ message: "All notifications marked as read" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.dismissAdminNotif = async (req, res) => {
  try {
    const notif = await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!notif) return res.status(404).json({ error: "Notification not found." });
    await notif.update({ isDismissed: true, isRead: true });
    return res.status(200).json({ message: "Notification dismissed" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.restoreAdminNotifs = async (req, res) => {
  try {
    await Notification.update({ isDismissed: false }, { where: { userId: req.user.id, isDismissed: true } });
    return res.status(200).json({ message: "Dismissed notifications restored" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.getReports = async (req, res) => {
  try {
    const now = new Date();
    const range = ["7d", "30d", "all"].includes(req.query.range) ? req.query.range : "all";
    const days = range === "7d" ? 7 : range === "30d" ? 30 : null;
    const since = days ? new Date(now.getTime() - days * 24 * 60 * 60 * 1000) : null;

    const [students, allTasks, subjects, allSessions, allTickets, allActivityLogs] = await Promise.all([
      User.findAll({
        where: { role: "STUDENT" },
        attributes: ["id", "name", "firstName", "lastName", "username", "email", "profilePicture", "isActive", "createdAt"],
        order: [["createdAt", "DESC"]],
      }),
      Task.findAll({
        attributes: ["id", "userId", "title", "taskType", "status", "priority", "dueDate", "completedAt", "createdAt"],
        order: [["dueDate", "ASC"]],
      }),
      Subject.findAll({ attributes: ["id", "userId", "name", "semester"] }),
      StudySession.findAll({ where: { mode: "FOCUS" }, attributes: ["userId", "durationMinutes", "completedAt"] }),
      SupportTicket.findAll({
        include: [
          { model: User, as: "student", attributes: ["id", "name", "firstName", "lastName", "username", "email", "profilePicture"] },
          { model: SupportMessage, as: "messages", attributes: ["id"] },
        ],
        order: [["id", "DESC"]],
      }),
      AdminActivity.findAll({ order: [["createdAt", "DESC"], ["id", "DESC"]], limit: 150 }),
    ]);

    const inWindow = (dt) => !since || (dt && new Date(dt) >= since);
    const tasks = since ? allTasks.filter((t) => inWindow(t.createdAt) || inWindow(t.completedAt)) : allTasks;
    const sessions = since ? allSessions.filter((s) => inWindow(s.completedAt)) : allSessions;
    const tickets = since ? allTickets.filter((t) => inWindow(t.createdAt) || inWindow(t.resolvedAt)) : allTickets;
    const activityLogs = since ? allActivityLogs.filter((l) => inWindow(l.createdAt)) : allActivityLogs;

    const studentProgress = students.map((s) => {
      const sTasks = tasks.filter((t) => t.userId === s.id);
      const completed = sTasks.filter((t) => t.status === "COMPLETED");
      const inProgress = sTasks.filter((t) => t.status === "IN_PROGRESS");
      const pending = sTasks.filter((t) => t.status === "PENDING");
      const onTime = completed.filter((t) => t.completedAt && new Date(t.completedAt) <= new Date(t.dueDate)).length;
      const overdue = sTasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) < now).length;
      const sSessions = sessions.filter((se) => se.userId === s.id);
      const focusMinutes = sSessions.reduce((sum, se) => sum + Number(se.durationMinutes || 0), 0);
      const subjectCount = subjects.filter((sub) => sub.userId === s.id).length;
      const displayName = [s.firstName, s.lastName].filter(Boolean).join(" ") || s.name || s.username;

      return {
        id: s.id,
        name: displayName,
        username: s.username,
        email: s.email,
        profilePicture: s.profilePicture || "",
        isActive: s.isActive,
        totalTasks: sTasks.length,
        completedTasks: completed.length,
        inProgressTasks: inProgress.length,
        pendingTasks: pending.length,
        completionRate: sTasks.length ? Math.round((completed.length / sTasks.length) * 100) : 0,
        overdueTasks: overdue,
        onTimeRate: completed.length ? Math.round((onTime / completed.length) * 100) : null,
        subjectCount,
        focusMinutes,
        focusSessions: sSessions.length,
        joinedAt: s.createdAt,
      };
    });

    const catLabels = { ASSIGNMENT: "Assignment", QUIZ: "Quiz", EXAM: "Exam", PROJECT: "Project", OTHERS: "Others" };
    const taskByCategory = ["ASSIGNMENT", "QUIZ", "EXAM", "PROJECT", "OTHERS"].map((cat) => {
      const catTasks = tasks.filter((t) => t.taskType === cat);
      const done = catTasks.filter((t) => t.status === "COMPLETED").length;
      const inProg = catTasks.filter((t) => t.status === "IN_PROGRESS").length;
      const pending = catTasks.filter((t) => t.status === "PENDING").length;
      const overdue = catTasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) < now).length;
      return {
        category: catLabels[cat] || cat,
        rawCategory: cat,
        total: catTasks.length,
        pending,
        inProgress: inProg,
        completed: done,
        overdue,
        completionRate: catTasks.length ? Math.round((done / catTasks.length) * 100) : 0,
      };
    });

    const totalFocusMinutes = sessions.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);
    const totalCompleted = tasks.filter((t) => t.status === "COMPLETED").length;
    const totalInProgress = tasks.filter((t) => t.status === "IN_PROGRESS").length;
    const totalOverdue = tasks.filter((t) => t.status !== "COMPLETED" && new Date(t.dueDate) < now).length;

    const supportTickets = tickets.map((t) => ({
      id: t.id,
      subject: t.subject,
      description: t.description,
      status: t.status,
      resolution: t.resolution,
      createdAt: t.createdAt,
      resolvedAt: t.resolvedAt,
      replyCount: Array.isArray(t.messages) ? t.messages.length : 0,
      student: t.student ? t.student.get({ plain: true }) : null,
    }));

    const stuMap = new Map(students.map((s) => [s.id, [s.firstName, s.lastName].filter(Boolean).join(" ") || s.name || s.username]));
    const enrichedActivityLogs = activityLogs.map((l) => ({
      ...l.get({ plain: true }),
      actorDisplayName: String(l.actorUsername || "").toLowerCase() === "administrator" ? "Administrator" : l.actorUsername,
      targetDisplayName: String(l.action || "").startsWith("ANNOUNCEMENT")
        ? (l.targetUsername === "all_students" ? "All Students" : l.targetUsername)
        : (stuMap.get(l.targetId) || l.targetUsername),
    }));

    return res.status(200).json({
      data: {
        generatedAt: now.toISOString(),
        range,
        summary: {
          totalStudents: students.length,
          activeStudents: students.filter((s) => s.isActive).length,
          totalTasks: tasks.length,
          completedTasks: totalCompleted,
          inProgressTasks: totalInProgress,
          overdueTasks: totalOverdue,
          completionRate: tasks.length ? Math.round((totalCompleted / tasks.length) * 100) : 0,
          totalFocusMinutes,
          totalFocusSessions: sessions.length,
          openTickets: supportTickets.filter((t) => t.status === "OPEN").length,
          resolvedTickets: supportTickets.filter((t) => t.status === "RESOLVED").length,
          auditCount: enrichedActivityLogs.length,
        },
        studentProgress,
        taskByCategory,
        supportTickets,
        activityLogs: enrichedActivityLogs,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};