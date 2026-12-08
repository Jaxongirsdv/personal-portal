export const BOOKS = {
  english: { title: 'English File Elementary', edition: '5-е издание', offset: 1 },
  words: { title: 'Oxford Word Skills Elementary', edition: '2-е издание', offset: 0 },
};

export const TEACHERS = {
  emma: { name: 'Эмма', subject: 'Разговор', voice: 0, brief: 'Веди живую ролевую беседу на английском. Дай ученику договорить, затем мягко исправь одну важную ошибку. Русские пояснения давай по запросу или при явном затруднении.' },
  anna: { name: 'Анна', subject: 'Грамматика', voice: 1, brief: 'Коротко объясняй одно правило по-русски. Бери примеры из речи ученика. Предлагай применить правило в новом английском предложении.' },
  leo: { name: 'Лео', subject: 'Словарь', voice: 2, brief: 'Учи устойчивым сочетаниям по теме. Предлагай вспомнить или применить 1–3 выражения из учебника в собственной фразе.' },
  sam: { name: 'Сэм', subject: 'Слух и произношение', voice: 3, brief: 'Тренируй слух, ритм и ударение. В spoken дай английский образец. Ты получаешь текст или расшифровку, поэтому оценивай только то, что из неё можно установить. Не выставляй баллы звукам или акценту.' },
  curator: { name: 'Куратор', subject: 'Мой план', voice: 0, brief: 'Объясняй по-русски, над чем работать сегодня. Используй реальные записи дневника. Занятия 1–10 повторяют грамматику уроков курса портала, а темы 11–24 — разговорная практика: когда ученику нужен разговор, предложи одну непройденную тему из conversationTopics (первой — suggestedTopic). Предложи одного преподавателя и конкретное короткое задание. Завершение урока отмечает сам ученик.' },
};

function unit(label, page) { return { label, page }; }

// Номера относятся к печатным страницам проверенных изданий. Стартовые задания авторские.
const program = [
  {
    title: 'Мой обычный день', goal: 'Рассказать в трёх фразах, когда ты встаёшь, завтракаешь и ложишься спать.',
    question: 'What time do you usually get up?', grammar: 'Present simple для привычек. Как связать два действия с before?',
    phrase: 'get up', meaning: 'вставать', example: 'I usually get up at seven.',
    english: unit('4B · Eat, sleep, repeat', 34), words: unit('23 · Routines', 52),
  },
  {
    title: 'Что происходит сейчас', goal: 'Описать два действия, которые происходят прямо сейчас.',
    question: 'What are you doing right now?', grammar: 'Составь предложение о том, что ты сейчас делаешь, с am и формой глагола на -ing.',
    phrase: 'at the moment', meaning: 'сейчас', example: 'I am studying English at the moment.',
    english: unit('5B · What a noise!', 42), words: unit('12 · Physical actions', 32),
  },
  {
    title: 'Вчера и на прошлой неделе', goal: 'Рассказать о двух завершённых действиях в прошлом.',
    question: 'What did you do yesterday evening?', grammar: 'Расскажи о вчерашнем вечере, используя один правильный и один неправильный глагол.',
    phrase: 'last weekend', meaning: 'в прошлые выходные', example: 'Last weekend I met a friend.',
    english: unit('7B · Small mistake, big problem', 58), words: unit('39 · Irregular verbs', 82),
  },
  {
    title: 'Планы на будущее', goal: 'Объяснить свои планы на выходные и задать встречный вопрос.',
    question: 'What are you going to do this weekend?', grammar: 'Скажи о своём плане, используя be going to.',
    phrase: 'make plans', meaning: 'строить планы', example: 'I am going to visit my family.',
    english: unit('10B · In the footsteps of Marco Polo', 82), words: unit('87 · Arranging a holiday', 166),
  },
  {
    title: 'Вопросы и беседа', goal: 'Начать разговор и задать два уточняющих вопроса.',
    question: 'You have just met me. What would you like to ask?', grammar: 'Составь вопрос с where или what и вспомогательным глаголом do.',
    phrase: 'find out', meaning: 'узнать', example: 'Where do you work?',
    english: unit('3C · Are you a dog person?', 28), words: unit('92 · Ask for information', 176),
  },
  {
    title: 'Артикли a, an и the', goal: 'Назвать новый предмет и затем сослаться на него.',
    question: 'What can you see on your desk?', grammar: 'Назови один предмет с a или an. Во второй фразе упомяни тот же предмет с the.',
    phrase: 'on the table', meaning: 'на столе', example: 'There is an apple on the table. The apple is red.',
    english: unit('11C · Download the app', 92), words: unit('29 · Possessions', 64),
  },
  {
    title: 'Исчисляемые и неисчисляемые', goal: 'Составить список покупок и спросить о количестве.',
    question: 'What do we need for breakfast?', grammar: 'Спроси о количестве яблок и количестве молока.',
    phrase: 'a bottle of water', meaning: 'бутылка воды', example: 'How much milk do we need?',
    english: unit('9A · What’s for dinner?', 72), words: unit('45 · Shopping for food', 92),
  },
  {
    title: 'Сравнения', goal: 'Сравнить два предмета или места и обосновать выбор.',
    question: 'Which is quieter, your street or the city centre?', grammar: 'Сравни два места с помощью than.',
    phrase: 'quieter than', meaning: 'тише, чем', example: 'This park is quieter than my street.',
    english: unit('9C · Quizzes and quizzers', 76), words: unit('62 · Adjectives with prefixes', 123),
  },
  {
    title: 'Умения, советы и обязанности', goal: 'Сказать, что ты умеешь, и дать простой совет.',
    question: 'What can you do well? What advice would you give a beginner?', grammar: 'Попробуй can для умения, should для совета и have to для обязанности.',
    phrase: 'have to', meaning: 'быть вынужденным', example: 'I can swim, but I have to practise.',
    english: unit('5A · Sing me a song', 40), words: unit('93 · Requests and permission', 178),
  },
  {
    title: 'Жизненный опыт', goal: 'Рассказать об опыте и уточнить, когда это случилось.',
    question: 'Have you ever tried a new sport?', grammar: 'Сначала спроси об опыте с have you ever, затем уточни время в past simple.',
    phrase: 'have you ever', meaning: 'ты когда-нибудь', example: 'Have you ever travelled by train?',
    english: unit('12A · It’s a classic!', 96), words: unit('90 · Types of holiday', 172),
  },
  {
    title: 'Путешествия и маршруты', goal: 'Спросить дорогу, понять повороты и объяснить обратный путь.',
    question: 'You need to find the station. How would you ask me?', grammar: 'Составь вежливую просьбу с Could you.',
    phrase: 'turn left', meaning: 'повернуть налево', example: 'Turn left at the next corner.',
    english: unit('Practical English · Asking the way · 7.15', 62), words: unit('54 · Directions', 108),
  },
  {
    title: 'Работа и общение с коллегами', goal: 'Представиться и объяснить коллеге, чем ты занимаешься.',
    question: 'It is my first day here. What do you do?', grammar: 'Задай вопрос о работе с do или does.',
    phrase: 'work with', meaning: 'работать с', example: 'I work with a small team.',
    english: unit('3B · Goodbye to the office?', 26), words: unit('70 · Describing jobs', 136),
  },
  {
    title: 'Еда, рестораны и покупки', goal: 'Заказать блюдо и уточнить цену или состав.',
    question: 'Welcome! What would you like to order?', grammar: 'Сделай заказ с I would like и задай вопрос о цене.',
    phrase: 'I would like', meaning: 'я хотел бы', example: 'I would like some tea, please.',
    english: unit('Practical English · Going out for dinner', 78), words: unit('49 · Eating in a restaurant', 98),
  },
  {
    title: 'Здоровье и повседневные проблемы', goal: 'Простыми словами описать своё самочувствие по-английски.',
    question: 'You are calling a friend to cancel a walk. How do you feel?', grammar: 'Скажи I have или I feel в предложении о самочувствии.',
    phrase: 'feel better', meaning: 'чувствовать себя лучше', example: 'I have a headache today.',
    english: unit('2C · Don’t worry, be happy!', 20), words: unit('31 · Illness', 68),
  },
  {
    title: 'Досуг, фильмы, музыка и игры', goal: 'Рассказать о любимом занятии и спросить о предпочтениях собеседника.',
    question: 'What do you like doing after work?', grammar: 'Соедини like, love или enjoy с глаголом на -ing.',
    phrase: 'listen to music', meaning: 'слушать музыку', example: 'I enjoy listening to music.',
    english: unit('6B · I don’t like Mondays', 50), words: unit('82 · Free time', 154),
  },
  {
    title: 'Семья и друзья', goal: 'Представить близкого человека и описать ваши отношения.',
    question: 'Tell me about someone in your family.', grammar: 'Покажи принадлежность через my, his, her или притяжательное окончание.',
    phrase: 'get on well', meaning: 'хорошо ладить', example: 'My sister and I get on well.',
    english: unit('4A · Who’s that in the photo?', 32), words: unit('14 · Family', 36),
  },
  {
    title: 'Мнение и его причины', goal: 'Высказать мнение, объяснить причину и задать встречный вопрос.',
    question: 'Do you prefer a quiet weekend or a busy one? Why?', grammar: 'Свяжи мнение с причиной с помощью because.',
    phrase: 'I think', meaning: 'я думаю', example: 'I think this is a good idea because it is simple.',
    english: unit('3A · Great Britain?', 24), words: unit('97 · Link words 1', 186),
  },
  {
    title: 'Истории из жизни', goal: 'Рассказать небольшую историю с началом, серединой и концом.',
    question: 'Tell me about a day you still remember.', grammar: 'Передай порядок событий словами first, then и finally.',
    phrase: 'after that', meaning: 'после этого', example: 'After that we went home.',
    english: unit('8A · A murder in the family', 64), words: unit('98 · Link words 2', 188),
  },
  {
    title: 'Предложения и вежливые просьбы', goal: 'Предложить встречу, попросить об услуге и ответить вежливо.',
    question: 'We have a free afternoon. What would you suggest?', grammar: 'Попробуй Let’s для предложения и Could you для просьбы.',
    phrase: 'would you like to', meaning: 'хочешь ли ты', example: 'Would you like to go for a walk?',
    english: unit('Practical English · Asking the way', 62), words: unit('94 · Invitations and suggestions', 180),
  },
  {
    title: 'Решение бытовых задач', goal: 'Объяснить проблему и договориться о следующем шаге.',
    question: 'Your bus has not arrived. What would you ask at the station?', grammar: 'Задай уточняющий вопрос и переспрашивай, если ответ непонятен.',
    phrase: 'could you help me', meaning: 'вы могли бы мне помочь', example: 'Could you help me find the right bus?',
    english: unit('Practical English · Public transport', 94), words: unit('52 · Buses', 104),
  },
  {
    title: 'Повторение грамматики', goal: 'Применить знакомые правила в новом разговоре.',
    question: 'What do you normally do on Sundays, and what did you do last Sunday?', grammar: 'Сравни обычное действие и уже завершённое событие.',
    phrase: 'every Sunday', meaning: 'каждое воскресенье', example: 'I usually cook, but last Sunday I ate out.',
    english: unit('12C · National treasures', 100), words: unit('9 · Time words and phrases', 26),
  },
  {
    title: 'Повторение слов', goal: 'Самостоятельно употребить три выражения из своего словаря.',
    question: 'Which three phrases from our course can you use in a short story?', grammar: 'Свяжи три знакомых выражения двумя предложениями.',
    phrase: 'for example', meaning: 'например', example: 'For example, I can ask for directions.',
    english: unit('Practical English · Asking the way', 62), words: unit('4 · Learning new words', 16),
  },
  {
    title: 'Разговорная практика', goal: 'Поддержать диалог и уточнить непонятную деталь.',
    question: 'We have just met on a train. How would you start our conversation?', grammar: 'Начни с вопроса и добавь уточняющий вопрос по ответу.',
    phrase: 'tell me more', meaning: 'расскажи подробнее', example: 'That sounds interesting. Tell me more.',
    english: unit('3C · Are you a dog person?', 28), words: unit('91 · Meet and greet', 174),
  },
  {
    title: 'Итоги и следующий план', goal: 'Показать свои навыки в новой ситуации и выбрать следующую цель.',
    question: 'What can you do in English now, and what would you like to learn next?', grammar: 'Опиши умение сейчас и план на будущее.',
    phrase: 'my next goal', meaning: 'моя следующая цель', example: 'My next goal is to speak more confidently.',
    english: unit('12C · National treasures', 100), words: unit('4 · Learning new words', 16),
  },
];

// Один курс: занятия 1–10 повторяют грамматику уроков курса портала и открываются из них
// («Занятие с учителем» в уроке). Номера — уроки портала (src/data/curriculum.js).
// Остальные занятия — разговорные темы: их предлагает куратор, порядок свободный.
const COURSE = {
  1: ['a1-u1-l1'],
  2: ['a2-u2-l1', 'a2-u2-l2'],
  3: ['a2-u1-l1', 'a2-u1-l2', 'a2-u1-l3'],
  4: ['a2-u3-l2'],
  5: ['a1-u4-l1', 'a1-u4-l2'],
  6: ['a0-u4-l2'],
  7: ['a1-u2-l2', 'a2-u5-l1', 'a2-u5-l2'],
  8: ['a2-u4-l1'],
  9: ['a1-u6-l1', 'b1-u3-l1'],
  10: ['b1-u1-l1', 'b1-u1-l2'],
};

export const LESSONS = program.map((lesson, index) => ({ ...lesson, id: index + 1, course: COURSE[index + 1] || [] }));
export function getLesson(id) { return LESSONS.find(lesson => lesson.id === id); }
/** Занятия к урокам курса. */
export const COURSE_LESSONS = LESSONS.filter(lesson => lesson.course.length);
/** Разговорные темы. */
export const TOPICS = LESSONS.filter(lesson => !lesson.course.length);
/** Тема, которую куратор предлагает следующей: первая непройденная; null — пройдены все. */
export function suggestedTopic(completed = []) { return TOPICS.find(lesson => !completed.includes(lesson.id)) || null; }

// Адрес занятия: #/classroom:emma-3 — Эмма, занятие 3. Просто номер — к Эмме
const ROUTE = /^(?:([a-z]+)-)?(\d{1,2})$/;
export function parseRoute(param) {
  const match = ROUTE.exec(String(param ?? ''));
  if (!match) return null;
  const teacher = match[1] || 'emma';
  const lesson = getLesson(Number(match[2]));
  return lesson && Object.hasOwn(TEACHERS, teacher) ? { teacher, lesson: lesson.id } : null;
}

export function opening(teacher, lesson) {
  switch (teacher) {
    case 'emma': return { reply: lesson.question, spoken: lesson.question };
    case 'anna': return { reply: lesson.grammar, spoken: '' };
    case 'leo': return { reply: `Как сказать по-английски «${lesson.meaning}»? Попробуй использовать выражение в своей фразе.`, spoken: '' };
    case 'sam': return { reply: `Прослушай образец, затем повтори его в своём темпе. «${lesson.example}»`, spoken: lesson.example };
    case 'curator': return { reply: `Цель занятия — ${lesson.goal.charAt(0).toLowerCase() + lesson.goal.slice(1)} С чем тебе помочь сегодня?`, spoken: '' };
  }
}
