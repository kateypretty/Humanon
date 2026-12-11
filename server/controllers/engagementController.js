const { Op, col, fn } = require("sequelize");
const { StudySession, Task, User } = require("../models");

function activityDays(model, start, end, conditions) {
  const day = fn("to_char", fn("timezone", "UTC", col(`${model.name}.completedAt`)), "YYYY-MM-DD");
  const userId = col(`${model.name}.userId`);
  return model.findAll({
    attributes: [[day, "day"], [userId, "userId"]],
    where: { ...conditions, completedAt: { [Op.between]: [start, end] } },
    include: [{ model: User, attributes: [], where: { role: "STUDENT" } }],
    group: [day, userId],
    raw: true,
  });
}

exports.getEngagement = async (req, res) => {
  const days = req.query.days ?? "7";
  if (days !== "7" && days !== "30") {
    return res.status(400).json({ error: "Choose a 7- or 30-day range." });
  }

  try {
    const now = new Date();
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - Number(days) + 1);

    const [totalStudents, taskDays, sessionDays, completedTaskRows, focusSessionRows] = await Promise.all([
      User.count({ where: { role: "STUDENT" } }),
      activityDays(Task, start, now, { status: "COMPLETED" }),
      activityDays(StudySession, start, now, { mode: "FOCUS" }),
      Task.findAll({
        attributes: ["id", "userId", "completedAt"],
        where: { status: "COMPLETED", completedAt: { [Op.between]: [start, now] } },
        include: [{ model: User, attributes: ["id", "name", "firstName", "lastName", "username", "profilePicture"], where: { role: "STUDENT" } }],
      }),
      StudySession.findAll({
        attributes: ["id", "userId", "durationMinutes", "completedAt"],
        where: { mode: "FOCUS", completedAt: { [Op.between]: [start, now] } },
        include: [{ model: User, attributes: ["id", "name", "firstName", "lastName", "username", "profilePicture"], where: { role: "STUDENT" } }],
      }),
    ]);

    const daily = new Map();
    for (const date = new Date(start); date <= now; date.setUTCDate(date.getUTCDate() + 1)) {
      const day = date.toISOString().slice(0, 10);
      daily.set(day, { day, taskStudents: 0, focusStudents: 0, completedTasksCount: 0, focusMinutes: 0 });
    }

    for (const activity of taskDays) {
      if (daily.has(activity.day)) daily.get(activity.day).taskStudents++;
    }
    for (const activity of sessionDays) {
      if (daily.has(activity.day)) daily.get(activity.day).focusStudents++;
    }

    const studentStats = new Map();
    const ensureStudent = (u) => {
      if (!u) return null;
      const key = String(u.id);
      if (!studentStats.has(key)) {
        const displayName = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.name || u.username;
        studentStats.set(key, {
          id: u.id,
          name: displayName,
          username: u.username,
          profilePicture: u.profilePicture || "",
          completedTasks: 0,
          focusMinutes: 0,
          lastActiveAt: null,
        });
      }
      return studentStats.get(key);
    };

    for (const t of completedTaskRows) {
      const dayKey = new Date(t.completedAt).toISOString().slice(0, 10);
      if (daily.has(dayKey)) daily.get(dayKey).completedTasksCount++;
      const st = ensureStudent(t.User);
      if (st) {
        st.completedTasks++;
        if (!st.lastActiveAt || new Date(t.completedAt) > new Date(st.lastActiveAt)) {
          st.lastActiveAt = t.completedAt;
        }
      }
    }

    let totalFocusMinutes = 0;
    for (const s of focusSessionRows) {
      const mins = Number(s.durationMinutes || 0);
      totalFocusMinutes += mins;
      const dayKey = new Date(s.completedAt).toISOString().slice(0, 10);
      if (daily.has(dayKey)) daily.get(dayKey).focusMinutes += mins;
      const st = ensureStudent(s.User);
      if (st) {
        st.focusMinutes += mins;
        if (!st.lastActiveAt || new Date(s.completedAt) > new Date(st.lastActiveAt)) {
          st.lastActiveAt = s.completedAt;
        }
      }
    }

    const taskStudents = new Set(taskDays.map((activity) => activity.userId));
    const focusStudents = new Set(sessionDays.map((activity) => activity.userId));
    const topStudents = [...studentStats.values()]
      .sort((a, b) => (b.focusMinutes + b.completedTasks * 15) - (a.focusMinutes + a.completedTasks * 15))
      .slice(0, 8);

    return res.json({
      data: {
        totalStudents,
        taskStudents: taskStudents.size,
        focusStudents: focusStudents.size,
        engagedStudents: new Set([...taskStudents, ...focusStudents]).size,
        totalCompletedTasks: completedTaskRows.length,
        totalFocusMinutes,
        daily: [...daily.values()],
        topStudents,
      },
    });
  } catch (err) {
    console.error("Failed to load student engagement:", err);
    return res.status(500).json({ error: "Could not load student engagement." });
  }
};