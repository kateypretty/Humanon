const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Announcement = sequelize.define("Announcement", {
  title: { type: DataTypes.STRING(160), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  level: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "INFO" }, // INFO | WARNING | URGENT
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  publishAt: { type: DataTypes.DATE, allowNull: true },
  targetCourse: { type: DataTypes.STRING(100), allowNull: true },
  targetYearLevel: { type: DataTypes.STRING(50), allowNull: true },
  expiresAt: { type: DataTypes.DATE, allowNull: true },
});

module.exports = Announcement;