const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Task = sequelize.define("Task", {
  title: { type: DataTypes.STRING(200), allowNull: false },
  description: { type: DataTypes.TEXT, defaultValue: "" },
  taskType: { type: DataTypes.STRING(30), defaultValue: "ASSIGNMENT" },
  priority: { type: DataTypes.INTEGER, defaultValue: 2 }, // 1=Low, 2=Medium, 3=High
  status: { type: DataTypes.STRING(20), defaultValue: "PENDING" }, // PENDING, IN_PROGRESS, COMPLETED
  dueDate: { type: DataTypes.DATE, allowNull: false },
  estimatedMinutes: { type: DataTypes.INTEGER, defaultValue: 60 },
  subtasks: { type: DataTypes.JSONB, defaultValue: [] }, // [{ id, title, done }]
});

module.exports = Task;
