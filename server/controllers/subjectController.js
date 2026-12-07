const { Subject, Task } = require("../models");

function validateOptionalUrl(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) return { value: "" };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { error: "Class link must start with http:// or https://" };
    }
    return { value: trimmed.slice(0, 300) };
  } catch {
    return { error: "Please enter a valid web link (example: https://classroom.google.com/...)." };
  }
}

function time12ToMins(timeStr) {
  const m = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hr = Number(m[1]) % 12;
  const min = Number(m[2]);
  if (m[3].toUpperCase() === "PM") hr += 12;
  return hr * 60 + min;
}

function parseScheduleSlots(scheduleStr) {
  if (!scheduleStr) return [];
  return String(scheduleStr)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(.+?)\s*-\s*(.+)$/i);
      if (!m) return null;
      const startMins = time12ToMins(m[2]);
      const endMins = time12ToMins(m[3]);
      if (startMins === null || endMins === null) return null;
      return { day: m[1], startMins, endMins, label: `${m[2].trim()} - ${m[3].trim()}` };
    })
    .filter(Boolean);
}

function normalizeSemester(sem) {
  const s = String(sem || "").trim().toLowerCase();
  if (s.includes("2")) return "2nd Semester";
  return "1st Semester";
}

function findScheduleConflict(newScheduleStr, newSemester, allSubjects, excludeId = null) {
  const incoming = parseScheduleSlots(newScheduleStr);
  if (!incoming.length) return null;

  const targetSem = normalizeSemester(newSemester);

  for (let i = 0; i < incoming.length; i++) {
    for (let j = i + 1; j < incoming.length; j++) {
      const a = incoming[i];
      const b = incoming[j];
      if (a.day.toLowerCase() === b.day.toLowerCase() && a.startMins < b.endMins && b.startMins < a.endMins) {
        return `Two class times overlap on ${a.day} (${a.label} and ${b.label}).`;
      }
    }
  }

  for (const subj of allSubjects) {
    if (excludeId !== null && Number(subj.id) === Number(excludeId)) continue;
    if (normalizeSemester(subj.semester) !== targetSem) continue;
    const existingSlots = parseScheduleSlots(subj.schedule);
    for (const a of incoming) {
      for (const b of existingSlots) {
        if (a.day.toLowerCase() === b.day.toLowerCase() && a.startMins < b.endMins && b.startMins < a.endMins) {
          return `Schedule conflict in ${targetSem} with "${subj.name}" on ${a.day} (${b.label}).`;
        }
      }
    }
  }
  return null;
}

exports.getSubjects = async (req, res) => {
  try {
    const [subjects, tasks] = await Promise.all([
      Subject.findAll({ where: { userId: req.user.id }, order: [["name", "ASC"]] }),
      Task.findAll({
        where: { userId: req.user.id },
        attributes: ["id", "subjectId", "status", "dueDate"],
      }),
    ]);

    const now = new Date();
    const enriched = subjects.map((subject) => {
      const subjectTasks = tasks.filter((t) => t.subjectId === subject.id);
      const completedTasks = subjectTasks.filter((t) => t.status === "COMPLETED").length;
      const activeTasks = subjectTasks.filter((t) => t.status !== "COMPLETED");
      const overdueTasks = activeTasks.filter((t) => new Date(t.dueDate) < now).length;

      return {
        ...subject.toJSON(),
        totalTasks: subjectTasks.length,
        pendingTasks: activeTasks.length,
        completedTasks,
        overdueTasks,
      };
    });

    return res.status(200).json({ data: enriched });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.createSubject = async (req, res) => {
  try {
    const { name, code, color, instructor, schedule, semester, notesUrl } = req.body;
    const cleanName = String(name || "").trim();
    if (cleanName.length < 2) {
      return res.status(400).json({ error: "Subject name must be at least 2 characters." });
    }

    const urlCheck = validateOptionalUrl(notesUrl);
    if (urlCheck.error) return res.status(400).json({ error: urlCheck.error });

    const cleanSemester = normalizeSemester(semester);
    const cleanSchedule = String(schedule || "").trim().slice(0, 400);
    if (cleanSchedule) {
      const existingSubjects = await Subject.findAll({
        where: { userId: req.user.id },
        attributes: ["id", "name", "semester", "schedule"],
      });
      const conflict = findScheduleConflict(cleanSchedule, cleanSemester, existingSubjects, null);
      if (conflict) return res.status(409).json({ error: conflict });
    }

    const subject = await Subject.create({
      userId: req.user.id,
      name: cleanName.slice(0, 100),
      code: String(code || "").trim().slice(0, 30),
      color: /^#[0-9a-fA-F]{6}$/.test(String(color || "")) ? color : "#4f46e5",
      instructor: String(instructor || "").trim().slice(0, 100),
      schedule: cleanSchedule,
      semester: cleanSemester,
      notesUrl: urlCheck.value,
    });
    return res.status(201).json({ data: subject });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.updateSubject = async (req, res) => {
  try {
    const subject = await Subject.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!subject) return res.status(404).json({ error: "Subject not found." });

    const { name, code, color, instructor, schedule, semester, notesUrl } = req.body;
    if (name !== undefined && String(name).trim().length < 2) {
      return res.status(400).json({ error: "Subject name must be at least 2 characters." });
    }

    let validNotesUrl;
    if (notesUrl !== undefined) {
      const urlCheck = validateOptionalUrl(notesUrl);
      if (urlCheck.error) return res.status(400).json({ error: urlCheck.error });
      validNotesUrl = urlCheck.value;
    }

    const nextSemester = semester !== undefined ? normalizeSemester(semester) : normalizeSemester(subject.semester);
    const nextSchedule = schedule !== undefined ? String(schedule).trim().slice(0, 400) : subject.schedule;
    if (nextSchedule) {
      const existingSubjects = await Subject.findAll({
        where: { userId: req.user.id },
        attributes: ["id", "name", "semester", "schedule"],
      });
      const conflict = findScheduleConflict(nextSchedule, nextSemester, existingSubjects, subject.id);
      if (conflict) return res.status(409).json({ error: conflict });
    }

    await subject.update({
      ...(name !== undefined ? { name: String(name).trim().slice(0, 100) } : {}),
      ...(code !== undefined ? { code: String(code).trim().slice(0, 30) } : {}),
      ...(color !== undefined && /^#[0-9a-fA-F]{6}$/.test(String(color)) ? { color } : {}),
      ...(instructor !== undefined ? { instructor: String(instructor).trim().slice(0, 100) } : {}),
      ...(schedule !== undefined ? { schedule: nextSchedule } : {}),
      ...(semester !== undefined ? { semester: nextSemester } : {}),
      ...(notesUrl !== undefined ? { notesUrl: validNotesUrl } : {}),
    });

    return res.status(200).json({ message: "Subject updated", data: subject });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
};

exports.deleteSubject = async (req, res) => {
  try {
    const deleted = await Subject.destroy({ where: { id: req.params.id, userId: req.user.id } });
    if (!deleted) return res.status(404).json({ error: "Subject not found." });
    return res.status(200).json({ message: "Subject deleted" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};