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

    const [tasks, sessions] = await Promise.all([
      activityDays(Task, start, now, { status: "COMPLETED" }),
      activityDays(StudySession, start, now, { mode: "FOCUS" }),
    ]);

    const daily = new Map();
    for (const date = new Date(start); date <= now; date.setUTCDate(date.getUTCDate() + 1)) {
      const day = date.toISOString().slice(0, 10);
      daily.set(day, { day, taskStudents: 0, focusStudents: 0 });
    }

    for (const activity of tasks) daily.get(activity.day).taskStudents++;
    for (const activity of sessions) daily.get(activity.day).focusStudents++;

    const taskStudents = new Set(tasks.map((activity) => activity.userId));
    const focusStudents = new Set(sessions.map((activity) => activity.userId));
    return res.json({
      data: {
        taskStudents: taskStudents.size,
        focusStudents: focusStudents.size,
        engagedStudents: new Set([...taskStudents, ...focusStudents]).size,
        daily: [...daily.values()],
      },
    });
  } catch (err) {
    console.error("Failed to load student engagement:", err);
    return res.status(500).json({ error: "Could not load student engagement." });
  }
};
