const { Op } = require("sequelize");
const { Notification, Announcement, Task, Subject, User } = require("../models");

async function syncUserNotifications(userId) {
  const now = new Date();
  const user = await User.findByPk(userId, {
    attributes: ["id", "enableReminders", "reminderHours"],
  });

  const reminderHours = user?.reminderHours || 48;
  const remindersEnabled = user?.enableReminders !== false;

  if (remindersEnabled) {
    const horizon = new Date(now.getTime() + reminderHours * 60 * 60 * 1000);
    const dueTasks = await Task.findAll({
      where: {
        userId,
        status: { [Op.ne]: "COMPLETED" },
        dueDate: { [Op.lte]: horizon },
      },
      order: [["dueDate", "ASC"]],
    });

    for (const task of dueTasks) {
      const isOverdue = new Date(task.dueDate) < now;
      const type = isOverdue ? "OVERDUE" : "DUE_SOON";
      const dueStamp = new Date(task.dueDate).toISOString().slice(0, 16);
      const dedupeKey = `task-${task.id}-${type}-${dueStamp}`;
      const title = isOverdue ? `Overdue: ${task.title}` : `Upcoming Deadline: ${task.title}`;

      await Notification.findOrCreate({
        where: { userId, dedupeKey },
        defaults: {
          userId,
          taskId: task.id,
          dedupeKey,
          title,
          message: task.description ? task.description.slice(0, 200) : `${task.taskType} due`,
          type,
          dueDate: task.dueDate,
        },
      });
    }
  }

  const activeAnnouncements = await Announcement.findAll({
    where: {
      isActive: true,
      [Op.or]: [{ expiresAt: null }, { expiresAt: { [Op.gt]: now } }],
    },
    order: [["createdAt", "DESC"]],
  });

  for (const ann of activeAnnouncements) {
    await Notification.findOrCreate({
      where: { userId, dedupeKey: `ann-${ann.id}` },
      defaults: {
        userId,
        announcementId: ann.id,
        dedupeKey: `ann-${ann.id}`,
        title: ann.title,
        message: ann.body,
        type: "ANNOUNCEMENT",
        dueDate: ann.expiresAt || null,
      },
    });
  }

  return { remindersDisabled: !remindersEnabled, reminderHours };
}

exports.getNotifications = async (req, res) => {
  try {
    const includeDismissed = req.query.includeDismissed === "true";
    const meta = await syncUserNotifications(req.user.id);
    const now = new Date();

    const rows = await Notification.findAll({
      where: {
        userId: req.user.id,
        ...(includeDismissed ? {} : { isDismissed: false }),
      },
      include: [
        {
          model: Task,
          attributes: ["id", "title", "taskType", "priority", "status", "dueDate"],
          required: false,
          include: [{ model: Subject, attributes: ["id", "name", "color"] }],
        },
        {
          model: Announcement,
          attributes: ["id", "title", "body", "level", "isActive", "expiresAt", "createdAt"],
          required: false,
        },
      ],
      order: [
        ["isRead", "ASC"],
        ["createdAt", "DESC"],
      ],
    });

    const visible = rows
      .filter((n) => {
        if (n.type === "OVERDUE" || n.type === "DUE_SOON") {
          if (meta.remindersDisabled) return false;
          if (!n.Task || n.Task.status === "COMPLETED") return false;
          return true;
        }
        if (n.type === "ANNOUNCEMENT") {
          if (!n.Announcement || !n.Announcement.isActive) return false;
          if (n.Announcement.expiresAt && new Date(n.Announcement.expiresAt) <= now) return false;
          return true;
        }
        return true;
      })
      .map((n) => ({
        id: n.id,
        taskId: n.taskId,
        announcementId: n.announcementId,
        title: n.title,
        message: n.message,
        type: n.type,
        level: n.Announcement?.level || null,
        isRead: n.isRead,
        isDismissed: n.isDismissed,
        dueDate: n.Task?.dueDate || n.dueDate,
        taskType: n.Task?.taskType || null,
        priority: n.Task?.priority || null,
        subject: n.Task?.Subject || null,
        createdAt: n.createdAt,
      }));

    const unreadCount = visible.filter((n) => !n.isRead && !n.isDismissed).length;

    return res.status(200).json({
      count: visible.length,
      unreadCount,
      remindersDisabled: meta.remindersDisabled,
      reminderHours: meta.reminderHours,
      data: visible,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.markRead = async (req, res) => {
  try {
    const notif = await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!notif) return res.status(404).json({ error: "Notification not found." });

    const nextRead = req.body?.isRead !== undefined ? Boolean(req.body.isRead) : true;
    await notif.update({ isRead: nextRead });
    return res.status(200).json({ message: "Notification updated", data: notif });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.markAllRead = async (req, res) => {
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

exports.dismissNotification = async (req, res) => {
  try {
    const notif = await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!notif) return res.status(404).json({ error: "Notification not found." });

    await notif.update({ isDismissed: true, isRead: true });
    return res.status(200).json({ message: "Notification dismissed" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.restoreDismissed = async (req, res) => {
  try {
    await Notification.update(
      { isDismissed: false },
      { where: { userId: req.user.id, isDismissed: true } }
    );
    return res.status(200).json({ message: "Dismissed notifications restored" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};