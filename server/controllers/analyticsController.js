const { Task, Subject, StudySession } = require("../models");

function toDayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function calculateStreakDays(dates) {
  const activeDays = new Set(dates.map((d) => toDayKey(d)));
  if (activeDays.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  if (!activeDays.has(toDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDays.has(toDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

exports.getSummary = async (req, res) => {
  try {
    const [tasks, subjects, sessions] = await Promise.all([
      Task.findAll({
        where: { userId: req.user.id },
        include: [{ model: Subject, attributes: ["id", "name", "color"] }],
      }),
      Subject.findAll({ where: { userId: req.user.id }, order: [["name", "ASC"]] }),
      StudySession.findAll({
        where: { userId: req.user.id, mode: "FOCUS" },
        include: [{ model: Task, attributes: ["id", "subjectId"] }],
      }),
    ]);

    const now = new Date();
    const completed = tasks.filter((t) => t.status === "COMPLETED");
    const active = tasks.filter((t) => t.status !== "COMPLETED");
    const overdue = active.filter((t) => new Date(t.dueDate) < now);

    const onTimeCount = completed.filter((t) => {
      const finishedAt = new Date(t.completedAt || t.updatedAt);
      return finishedAt <= new Date(t.dueDate);
    }).length;
    const lateCount = completed.length - onTimeCount;
    const onTimeRate = completed.length ? Math.round((onTimeCount / completed.length) * 100) : null;
    const completionRate = tasks.length ? Math.round((completed.length / tasks.length) * 100) : 0;

    const totalFocusMinutes = sessions.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);
    const activityDates = [
      ...sessions.map((s) => s.completedAt),
      ...completed.map((t) => t.completedAt || t.updatedAt),
    ];
    const streakDays = calculateStreakDays(activityDates);

    const weeklyTrend = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toDayKey(d);
      const label = d.toLocaleDateString([], { weekday: "short" });
      const completedDay = completed.filter((t) => toDayKey(t.completedAt || t.updatedAt) === key).length;
      const focusDay = sessions
        .filter((s) => toDayKey(s.completedAt) === key)
        .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);
      weeklyTrend.push({ key, label, completed: completedDay, focusMinutes: focusDay });
    }

    const subjectBuckets = [
      ...subjects.map((s) => ({ id: s.id, name: s.name, color: s.color || "#4f46e5" })),
      { id: null, name: "No Subject", color: "#64748b" },
    ];

    const bySubject = subjectBuckets
      .map((subj) => {
        const sTasks = tasks.filter((t) => (t.subjectId || null) === subj.id);
        const sDone = sTasks.filter((t) => t.status === "COMPLETED").length;
        const estimatedMinutes = sTasks.reduce((sum, t) => sum + Number(t.estimatedMinutes || 0), 0);
        const actualMinutes = sessions
          .filter((s) => (s.Task?.subjectId || null) === subj.id)
          .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

        return {
          ...subj,
          total: sTasks.length,
          completed: sDone,
          estimatedMinutes,
          actualMinutes,
        };
      })
      .filter((row) => row.total > 0 || row.actualMinutes > 0);

    return res.status(200).json({
      data: {
        totals: {
          totalTasks: tasks.length,
          completedTasks: completed.length,
          activeTasks: active.length,
          overdueTasks: overdue.length,
          onTimeCount,
          lateCount,
          onTimeRate,
          completionRate,
          totalFocusMinutes,
          totalSessions: sessions.length,
          streakDays,
        },
        weeklyTrend,
        bySubject,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};