const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Task = sequelize.define(
  "Task",
  {
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT, defaultValue: "" },
    taskType: { type: DataTypes.STRING(30), defaultValue: "ASSIGNMENT" },
    priority: { type: DataTypes.INTEGER, defaultValue: 2 },
    status: { type: DataTypes.STRING(20), defaultValue: "PENDING" },
    dueDate: { type: DataTypes.DATE, allowNull: false },
    estimatedMinutes: { type: DataTypes.INTEGER, defaultValue: 60 },
    subtasks: { type: DataTypes.JSONB, defaultValue: [] },
    recurrence: { type: DataTypes.STRING(20), defaultValue: "NONE" },
    completedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    paranoid: true,
  }
);

module.exports = Task;