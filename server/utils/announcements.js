const { Op } = require("sequelize");

function audienceLabel(value) {
  return (value || "").trim().replace(/\s+/g, " ");
}

function publishedAnnouncements(now) {
  return {
    isActive: true,
    [Op.and]: [
      { [Op.or]: [{ publishAt: null }, { publishAt: { [Op.lte]: now } }] },
      { [Op.or]: [{ expiresAt: null }, { expiresAt: { [Op.gt]: now } }] },
    ],
  };
}

function matchesAudience(announcement, student) {
  return [
    [announcement.targetCourse, student.course],
    [announcement.targetYearLevel, student.yearLevel],
  ].every(([target, value]) => !target || audienceLabel(target).toLowerCase() === audienceLabel(value).toLowerCase());
}

module.exports = { audienceLabel, matchesAudience, publishedAnnouncements };
