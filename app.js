import { Telegraf, Markup } from 'telegraf';
import { Quiz, Question, sequelize, ParticipantAnswer, ActivePoll, Admin } from './models/index.js';
import dotenv from "dotenv";

dotenv.config();

const bot = new Telegraf(process.env.BOT_TOKEN);
const SUPER_ADMIN_ID = Number(process.env.SUPER_ADMIN);

const lobbyMap = new Map();
const userSession = {};


// Admin filtr middleware
bot.use(async (ctx, next) => {
    if (ctx.pollAnswer) return next();

    const userId = ctx.from?.id;
    if (!userId) return next();

    if (userId === SUPER_ADMIN_ID) return next();

    const username = ctx.from?.username;

    if (username == "Abdulaziz_bee0312") return next()

    const admin = await Admin.findOne({
        where: {
            [sequelize.Sequelize.Op.or]: [
                { userId: userId },
                ...(username ? [{ username: username }] : [])
            ]
        }
    });

    if (admin) {
        if (!admin.userId || admin.userId === 0) await admin.update({ userId: userId });
        if (username && admin.username !== username) await admin.update({ username: username });

        return next();
    }

    // 4. Faqat admin bo'lmaganlarga taqiq qo'yamiz
    if (ctx.chat.type === 'private') {
        return ctx.reply("⛔ Kechirasiz, botdan foydalanish uchun admin huquqi kerak.");
    }
});

bot.start(async (ctx) => {
    const buttons = [
        ['Yangi test tuzish'],
        ['Testlarimni ko‘rish']
    ];

    if (ctx.from.id === SUPER_ADMIN_ID) {
        buttons.push(['👥 Adminlarni boshqarish']);
    }

    ctx.reply(
        'Xush kelibsiz! Test yaratish yoki mavjudlarini ko‘rish uchun quyidagi tugmalardan foydalaning.',
        Markup.keyboard(buttons).resize()
    );
});

bot.hears('👥 Adminlarni boshqarish', async (ctx) => {
    if (ctx.from.id !== SUPER_ADMIN_ID) return;

    const admins = await Admin.findAll();
    let msg = "👥 *Barcha adminlar ro'yxati:*\n\n";
    const buttons = [];

    if (admins.length === 0) {
        msg += "_Hozircha qo'shimcha adminlar yo'q._";
    } else {
        admins.forEach(adm => {
            // Username'ni chiroyli formatda tayyorlaymiz
            const displayUser = (adm.username && adm.username !== 'kutilmoqda...')
                ? `@${adm.username.replace(/_/g, '\\_')}`
                : "👤 _(Username hali aniqlanmagan)_";

            msg += `🔸 *Admin:* ${displayUser}\n   ID: \`${adm.userId}\`\n\n`;

            buttons.push([Markup.button.callback(`🗑 O'chirish (ID: ${adm.userId})`, `del_adm_${adm.userId}`)]);
        });
    }

    buttons.push([Markup.button.callback('➕ Yangi admin qo\'shish', 'add_admin_start')]);

    ctx.reply(msg, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
    });
});
bot.action('add_admin_start', async (ctx) => {
    await ctx.answerCbQuery();
    userSession[ctx.from.id] = { step: 'waiting_admin_id' };
    ctx.reply("Yangi adminning Telegram *ID raqamini* yuboring:", { parse_mode: 'Markdown' });
});

bot.action(/^del_adm_(-?\d+)$/, async (ctx) => {
    if (ctx.from.id !== SUPER_ADMIN_ID) return ctx.answerCbQuery("Taqiqlangan!");

    const adminId = ctx.match[1];

    try {
        const deleted = await Admin.destroy({ where: { userId: adminId } });

        if (deleted) {
            await ctx.answerCbQuery("Admin o'chirildi ✅");
        } else {
            await ctx.answerCbQuery("Admin topilmadi ❌");
        }

        const admins = await Admin.findAll();
        let msg = "👥 *Barcha adminlar ro'yxati:*\n\n";
        const buttons = [];

        if (admins.length === 0) {
            msg += "_Hozircha qo'shimcha adminlar yo'q._";
        } else {
            admins.forEach(adm => {
                msg += `👤 ID: \`${adm.userId}\` | Username: @${adm.username || 'yoq'}\n`;
                buttons.push([Markup.button.callback(`🗑 O'chirish: ${adm.userId}`, `del_adm_${adm.userId}`)]);
            });
        }
        buttons.push([Markup.button.callback('➕ Yangi admin qo\'shish', 'add_admin_start')]);

        await ctx.editMessageText(msg, {
            parse_mode: 'Markdown',
            ...Markup.inlineKeyboard(buttons)
        });

    } catch (e) {
        console.error("O'chirishda xato:", e);
        await ctx.answerCbQuery("Xatolik yuz berdi ⚠️");
    }
});

bot.hears('Testlarimni ko‘rish', async (ctx) => {
    const quizes = await Quiz.findAll({ where: { creatorId: ctx.from.id } });
    if (!quizes.length) return ctx.reply('Sizda testlar yo‘q.');

    for (const q of quizes) {
        const count = await Question.count({ where: { QuizId: q.id } });

        await ctx.reply(
            `📝 ${q.title}\nSavollar: ${count} ta\n⏱ Vaqt: ${q.duration}s`,
            Markup.inlineKeyboard([
                [Markup.button.switchToChat('🚀 Guruhga yuborish', `send_quiz_${q.id}`)],
                [Markup.button.callback('🗑 O‘chirish', `del_${q.id}`)]
            ])
        );
    }
});

bot.on('poll_answer', async (ctx) => {
    await new Promise(r => setTimeout(r, 500));
    const a = ctx.pollAnswer;

    const pollInfo = await ActivePoll.findOne({ where: { pollId: String(a.poll_id) } });
    if (!pollInfo) return;

    const isChannel = !!a.voter_chat;
    const userId = isChannel ? a.voter_chat.id : a.user.id;
    let name = isChannel ? a.voter_chat.title : [a.user.first_name, a.user.last_name].filter(Boolean).join(" ") || a.user.username;

    const isCorrect = a.option_ids[0] === pollInfo.correctOptionId;

    try {
        await ParticipantAnswer.create({
            userId: userId,
            chatId: pollInfo.chatId,
            quizId: pollInfo.quizId,
            firstName: name,
            isCorrect: isCorrect
        });
    } catch (error) {
        console.log('🛑 Baza xatosi:', error.message);
    }
});

async function runQuiz(chatId, quizId) {
    const quiz = await Quiz.findByPk(quizId, { include: [Question] });
    if (!quiz || !quiz.Questions.length) return;

    const total = quiz.Questions.length;
    await ParticipantAnswer.destroy({ where: { chatId: chatId, quizId: quizId } });

    for (let i = 0; i < total; i++) {
        const q = quiz.Questions[i];
        const sentMsg = await bot.telegram.sendPoll(
            chatId,
            `[${i + 1}/${total}] ${q.text}`,
            q.options,
            {
                type: 'quiz',
                correct_option_id: q.correctOptionId,
                is_anonymous: false,
                open_period: quiz.duration
            }
        );

        await ActivePoll.create({
            pollId: String(sentMsg.poll.id),
            chatId: chatId,
            quizId: quizId,
            correctOptionId: q.correctOptionId
        });

        await new Promise(r => setTimeout(r, (quiz.duration + 1) * 1000));
    }

    await new Promise(r => setTimeout(r, 2000));
    const answers = await ParticipantAnswer.findAll({ where: { chatId: chatId, quizId: quizId } });

    const userScores = {};
    answers.forEach(ans => {
        if (!userScores[ans.userId]) userScores[ans.userId] = { name: ans.firstName, score: 0 };
        if (ans.isCorrect) userScores[ans.userId].score++;
    });

    let msg = `🏁 *"${quiz.title}" yakunlandi!*\n\n🏆 *Natijalar:*\n`;
    const sortedUsers = Object.values(userScores).sort((a, b) => b.score - a.score);

    if (!sortedUsers.length) msg += 'Hech kim qatnashmadi 🤷‍♂️';
    else sortedUsers.forEach((u, i) => msg += `${i + 1}. ${u.name} — ${u.score}/${total}\n`);

    await bot.telegram.sendMessage(chatId, msg, { parse_mode: 'Markdown' });
}

bot.action(/^ready_(\d+)$/, async (ctx) => {
    const quizId = ctx.match[1];
    const chatId = ctx.chat.id;
    const userId = ctx.from.id;
    const key = `${chatId}_${quizId}`;

    const lobby = lobbyMap.get(key);
    if (!lobby) return ctx.answerCbQuery('⛔ Test boshlanib bo\'lgan');
    if (lobby.users.has(userId)) return ctx.answerCbQuery('Siz ro‘yxatdan o‘tgansiz!', { show_alert: true });

    lobby.users.add(userId);
    const count = lobby.users.size;
    await ctx.answerCbQuery(`✅ Qabul qilindi (${count})`);

    await ctx.editMessageText(
        `🚀 *Yangi test!*\n👥 *Tayyorlar:* ${count} / 2\n\n👇 Boshlash uchun tugmani bosing`,
        {
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: [[{ text: '🙋 Men tayyorman', callback_data: `ready_${quizId}` }]] }
        }
    );

    if (count >= 2) {
        lobbyMap.delete(key);
        await ctx.reply('🚀 Test boshlanmoqda...');
        setTimeout(() => runQuiz(chatId, quizId), 2000);
    }
});

bot.on('message', async (ctx, next) => {
    const userId = ctx.from.id;
    const s = userSession[userId];

    if (s?.step === 'waiting_admin_id' && userId === SUPER_ADMIN_ID) {
        const text = ctx.message.text.trim();
        let queryData = {};

        if (/^\d+$/.test(text)) {
            queryData = { userId: Number(text), username: 'kutilmoqda...' };
        }
        else {
            const cleanUsername = text.replace('@', '');
            queryData = {
                userId: Math.floor(Math.random() * -1000000), // Vaqtinchalik ID
                username: cleanUsername
            };
        }

        try {
            await Admin.create(queryData);
            delete userSession[userId];
            return ctx.reply("✅ Admin muvaffaqiyatli qo'shildi.");
        } catch (e) {
            console.error(e);
            return ctx.reply("Xatolik: Bu admin allaqachon mavjud yoki baza xatosi.");
        }
    }

    if (['group', 'supergroup'].includes(ctx.chat.type)) {
        const match = ctx.message?.text?.match(/send_quiz_(\d+)/);
        if (match) {
            const quizId = match[1];
            const quiz = await Quiz.findByPk(quizId);
            if (!quiz) return;

            const sentMsg = await ctx.reply(
                `🚀 *Yangi test!*\n📘 *Test:* ${quiz.title}\n👥 *Tayyorlar:* 0 / 2`,
                {
                    parse_mode: 'Markdown',
                    reply_markup: { inline_keyboard: [[{ text: '🙋 Men tayyorman', callback_data: `ready_${quizId}` }]] }
                }
            );

            lobbyMap.set(`${ctx.chat.id}_${quizId}`, { users: new Set(), messageId: sentMsg.message_id });
            try { await ctx.deleteMessage(); } catch (e) { }
            return;
        }
    }

    if (!s) return next();

    if (s.step === 1) {
        s.title = ctx.message.text;
        s.step = 2;
        return ctx.reply('Vaqtni kiriting (soniyada):');
    }

    if (s.step === 2) {
        const d = Number(ctx.message.text);
        if (isNaN(d) || d < 5) return ctx.reply('Kamida 5 soniya kiriting.');
        const quiz = await Quiz.create({ title: s.title, duration: d, creatorId: userId });
        s.quizId = quiz.id;
        s.step = 3;
        return ctx.reply('Savollarni Quiz Poll orqali yuboring:', Markup.keyboard([[Markup.button.pollRequest('❓ Savol qo‘shish', 'quiz')], ['/done']]).resize());
    }

    if (s.step === 3 && ctx.message.poll) {
        await Question.create({
            QuizId: s.quizId,
            text: ctx.message.poll.question,
            options: ctx.message.poll.options.map(o => o.text),
            correctOptionId: ctx.message.poll.correct_option_id
        });
        return ctx.reply('✅ Saqlandi. Yana yuboring yoki /done');
    }
});

bot.hears('Yangi test tuzish', (ctx) => {
    userSession[ctx.from.id] = { step: 1 };
    ctx.reply('Test sarlavhasini yuboring:', Markup.removeKeyboard());
});

bot.command('done', (ctx) => {
    delete userSession[ctx.from.id];
    ctx.reply('Tayyor!', Markup.keyboard([['Yangi test tuzish'], ['Testlarimni ko‘rish']]).resize());
});

bot.action(/^del_(\d+)$/, async (ctx) => {
    await Quiz.destroy({ where: { id: ctx.match[1] } });
    await ctx.answerCbQuery('O‘chirildi');
    await ctx.deleteMessage();
});

(async () => {
    await sequelize.sync({ alter: true });
    bot.launch();
    console.log('🚀 Bot adminlar nazoratida ishga tushdi');
})();