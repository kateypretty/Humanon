const sequelize = require("../config/database");
const User = require("./User");
const Subject = require("./subject");
const Task = require("./Task");

User.hasMany(Subject, { foreignKey: "userId", onDelete: "CASCADE" });
Subject.belongsTo(User, { foreignKey: "userId" });

User.hasMany(Task, { foreignKey: "userId", onDelete: "CASCADE" });
Task.belongsTo(User, { foreignKey: "userId" });

Subject.hasMany(Task, { foreignKey: "subjectId", onDelete: "SET NULL" });
Task.belongsTo(Subject, { foreignKey: "subjectId" });

module.exports = { sequelize, User, Subject, Task };