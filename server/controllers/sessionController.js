const { StudySession, Task, Subject } = require("../models");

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

exports.getSessions = async (req, res) => {
  try {
    const sessions = await StudySession.findAll({
      where: { userId: req.user.id },
      include: [
        {
          model: Task,
          attributes: ["id", "title"],
          include: [{ model: Subject, attributes: ["id", "name", "color"] }],
        },
      ],
      order: [["completedAt", "DESC"]],
      limit: 50,
    });

    const now = new Date();
    const todayKey = toDayKey(now);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const focusOnly = sessions.filter((s) => s.mode === "FOCUS");

    const todayMinutes = focusOnly
      .filter((s) => toDayKey(s.completedAt) === todayKey)
      .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

    const weekMinutes = focusOnly
      .filter((s) => new Date(s.completedAt) >= weekAgo)
      .reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);

    const streakDays = calculateStreakDays(focusOnly.map((s) => s.completedAt));

    return res.status(200).json({
      summary: {
        todayMinutes,
        weekMinutes,
        streakDays,
        totalSessions: focusOnly.length,
      },
      data: sessions.slice(0, 15),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createSession = async (req, res) => {
  try {
    const { taskId, durationMinutes, mode, note } = req.body;
    const mins = Math.min(720, Math.max(1, Number(durationMinutes) || 25));
    const cleanMode = mode === "BREAK" ? "BREAK" : "FOCUS";

    let validTaskId = null;
    if (taskId) {
      const owned = await Task.findOne({ where: { id: Number(taskId), userId: req.user.id } });
      if (!owned) return res.status(404).json({ error: "Selected task was not found." });
      validTaskId = owned.id;
    }

    const session = await StudySession.create({
      userId: req.user.id,
      taskId: validTaskId,
      durationMinutes: mins,
      mode: cleanMode,
      note: String(note || "").trim().slice(0, 200),
      completedAt: new Date(),
    });

    return res.status(201).json({ message: "Study session logged", data: session });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.deleteSession = async (req, res) => {
  try {
    const deleted = await StudySession.destroy({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!deleted) return res.status(404).json({ error: "Session not found." });
    return res.status(200).json({ message: "Session removed" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};