const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const User = sequelize.define("User", {
  name: { type: DataTypes.STRING(180), allowNull: false, defaultValue: "" },
  firstName: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
  middleName: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
  lastName: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
  dateOfBirth: { type: DataTypes.DATEONLY, allowNull: true },
  profilePicture: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
  username: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "STUDENT" }, // STUDENT | ADMIN
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  course: { type: DataTypes.STRING(100), defaultValue: "" },
  yearLevel: { type: DataTypes.STRING(50), defaultValue: "" },
  theme: { type: DataTypes.STRING(20), defaultValue: "light" },
  enableReminders: { type: DataTypes.BOOLEAN, defaultValue: true },
  reminderHours: { type: DataTypes.INTEGER, defaultValue: 48 },
  defaultEstimatedMinutes: { type: DataTypes.INTEGER, defaultValue: 60 },
  browserNotifications: { type: DataTypes.BOOLEAN, defaultValue: false },
});

module.exports = User;