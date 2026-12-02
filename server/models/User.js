const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const User = sequelize.define("User", {
  name: { type: DataTypes.STRING(120), allowNull: false, defaultValue: "" },
  username: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  course: { type: DataTypes.STRING(100), defaultValue: "BS Information Technology" },
  yearLevel: { type: DataTypes.STRING(50), defaultValue: "3rd Year" },
  theme: { type: DataTypes.STRING(20), defaultValue: "light" },
  enableReminders: { type: DataTypes.BOOLEAN, defaultValue: true },
  reminderHours: { type: DataTypes.INTEGER, defaultValue: 48 },
  defaultEstimatedMinutes: { type: DataTypes.INTEGER, defaultValue: 60 },
  browserNotifications: { type: DataTypes.BOOLEAN, defaultValue: false },
});

module.exports = User;
