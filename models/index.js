import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

export const Quiz = sequelize.define('Quiz', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING, allowNull: false },
    creatorId: { type: DataTypes.BIGINT },
    duration: { type: DataTypes.INTEGER, defaultValue: 30 } // Soniyalarda
});

export const Question = sequelize.define('Question', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    text: { type: DataTypes.TEXT, allowNull: false },
    options: { type: DataTypes.JSONB, allowNull: false },
    correctOptionId: { type: DataTypes.INTEGER, allowNull: false }
});

export const ParticipantAnswer = sequelize.define('ParticipantAnswer', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.BIGINT, allowNull: false },
    chatId: { type: DataTypes.BIGINT, allowNull: false },
    quizId: { type: DataTypes.INTEGER, allowNull: false },
    firstName: { type: DataTypes.STRING },
    isCorrect: { type: DataTypes.BOOLEAN, defaultValue: false }
});

export const ActivePoll = sequelize.define('ActivePoll', {
    pollId: { type: DataTypes.STRING, primaryKey: true }, // Telegram poll_id lari juda uzun, shuning uchun STRING
    chatId: { type: DataTypes.BIGINT, allowNull: false },
    quizId: { type: DataTypes.INTEGER, allowNull: false },
    correctOptionId: { type: DataTypes.INTEGER, allowNull: false }
});

export const Admin = sequelize.define('Admin', {
    userId: { type: DataTypes.BIGINT, primaryKey: true },
    username: { type: DataTypes.STRING }
});

Quiz.hasMany(Question, { onDelete: 'CASCADE' });
Question.belongsTo(Quiz);

export { sequelize };