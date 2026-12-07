const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const StudySession = sequelize.define("StudySession", {
  durationMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 25 },
  mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "FOCUS" }, // FOCUS | BREAK
  note: { type: DataTypes.STRING(200), defaultValue: "" },
  completedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
});

module.exports = StudySession;