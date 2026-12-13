/**
 * Объяснения к заданиям уроков B1. Формат — в data/explanations.js:
 * по порядку заданий урока; строка — правило, массив — [правило, { неверный вариант: почему }].
 */
export default {
  'b1-u1-l1': [
    ['Present Perfect: have/has + третья форма. Результат важен сейчас — ключей нет.', {
      'I have lose my keys': 'после have нужна третья форма глагола.',
      'I has lost my keys': 'has — для he, she, it.',
      'I am lost my keys': '«I am lost» значит «я заблудился»; для Present Perfect нужен другой вспомогательный глагол.',
    }],
    ['She → has + третья форма: She has seen.', {
      'have': 'have — для I, you, we, they.',
      'is': 'is + seen — это пассив («её видно»), а не Present Perfect.',
      'did': 'did не сочетается с третьей формой seen.',
    }],
    ['write — wrote — written. Третья форма пишется с двумя t.', {
      'wrote': 'wrote — вторая форма, для Past Simple.',
      'writed': 'write — неправильный глагол, -ed к нему не добавляют.',
      'writing': 'это форма на -ing.',
    }],
    ['has gone — уехал и сейчас там; has been — побывал и вернулся.', {
      'He has been to Rome': 'has been to — «побывал и вернулся», а он всё ещё там.',
      'He went to Rome': 'Past Simple просто сообщает о прошлом и не говорит, что он и сейчас там.',
      'He is gone Rome': 'нет предлога to, и вспомогательный глагол не тот.',
    }],
    'Состояние «разбито» — is + третья форма: The window is broken.',
    'Опыт без точного времени — Present Perfect: I have seen this film.',
  ],
  'b1-u1-l2': [
    ['С точным временем в прошлом (yesterday) — Past Simple.', {
      'I have seen him yesterday': 'Present Perfect не сочетается с yesterday и другими точными указаниями на прошлое.',
      'I have saw him yesterday': 'после have нужна третья форма, а с yesterday Present Perfect вообще не используют.',
      'I seen him yesterday': 'seen — третья форма, одна она сказуемым не бывает.',
    }],
    ['Опыт за всю жизнь — Present Perfect: Have you ever been to…?', {
      'Did you ever been to Rome?': 'после did нужна начальная форма, а been — третья.',
      'Have you ever was in Rome?': 'после have нужна третья форма, а was — вторая.',
      'Were you ever been to Rome?': 'were и been вместе не ставят.',
    }],
    ['Present Perfect не сочетается с точным временем в прошлом: in 2020, yesterday, last year.', {
      'never': 'never с Present Perfect — обычное сочетание: I have never…',
      'already': 'already с Present Perfect — обычное сочетание.',
      'just': 'just с Present Perfect — обычное сочетание.',
    }],
    ['last year — точное время: Past Simple, went.', {
      'has gone': 'Present Perfect не сочетается с last year.',
      'has been': 'Present Perfect не сочетается с last year.',
      'is going': 'это настоящее или будущее, а last year — прошлое.',
    }],
    'Опыт — Present Perfect; never стоит между have и третьей формой.',
    'ago — точное время в прошлом: Past Simple, came.',
  ],
  'b1-u1-l3': [
    ['since — «с (какого-то момента)»: since 2020, since Monday.', {
      'for': 'for ставят перед периодом (for two years), а 2020 — момент.',
      'from': 'from без to — «откуда»; для Present Perfect нужен другой предлог.',
      'during': 'during — «во время чего-то»: during the war.',
    }],
    ['for — перед периодом: for five years, for a week.', {
      'since': 'since ставят перед моментом (since 2020), а пять лет — период.',
      'during': 'during — «во время события»: during the lesson.',
      'from': 'from нужно с to: from 2020 to 2025.',
    }],
    ['«Живу (до сих пор) пять лет» — Present Perfect + for. Русское настоящее время здесь не переводят настоящим.', {
      'I live here five years': 'Present Simple не показывает «с тех пор и до сих пор», и пропущен for.',
      'I am living here five years': 'Continuous без have been не показывает срок, и пропущен for.',
      'I lived here for five years': 'Past Simple — «жил когда-то», то есть уже не живёшь.',
    }],
    ['yet — «ещё (не)» в конце отрицаний и вопросов: I haven’t finished yet.', {
      'already': 'already — «уже», в утверждениях.',
      'just': 'just — «только что», в утверждениях.',
      'ever': 'ever — «когда-нибудь», в вопросах.',
    }],
    'just — «только что» — стоит между has и третьей формой: She has just left.',
    'already — между have и третьей формой: I have already eaten. eat — ate — eaten.',
  ],
  'b1-u2-l1': [
    ['Первый тип: if + Present Simple, will + глагол. После if will не ставят.', {
      'If it will rain, we will stay home': 'после if в первом типе will не ставят.',
      'If it rains, we stay home tomorrow': 'для будущего результата нужен will.',
      'If it will rain, we stay home': 'всё наоборот: после if will лишний, а в главной части его не хватает.',
    }],
    ['В части с if (1-й тип) — настоящее время, будущее — только в главной части.', {
      'настоящее время': 'настоящее время после if как раз и ставят.',
      'подлежащее': 'без подлежащего предложение невозможно.',
      'глагол': 'глагол нужен в любом предложении.',
    }],
    ['После if — Present Simple: If I have time, I will call you.', {
      'will have': 'после if в первом типе will не ставят.',
      'had': 'had — это второй тип («если бы»), а в главной части стоит will.',
      'am having': 'в значении «иметь» этот глагол не ставят в Continuous.',
    }],
    'if + Present Simple, will + глагол: If you help me, I will help you.',
    'Первый тип: if I finish (настоящее), I will call (будущее).',
  ],
  'b1-u2-l2': [
    ['unless = if not, и после него глагол без not: Unless you hurry…', {
      'Unless you don’t hurry, you will be late': 'unless уже содержит «не»; двойное отрицание меняет смысл.',
      'Unless you will hurry, you will be late': 'после unless, как и после if, will не ставят.',
      'If you hurry, you will be late': 'смысл обратный: «если поторопишься, опоздаешь».',
    }],
    ['После as soon as, when, before, until о будущем — настоящее время: As soon as he comes…', {
      'will come': 'после as soon as будущее выражают настоящим временем.',
      'came': 'это прошедшее время, а речь о будущем.',
      'is coming': 'для момента события нужен Present Simple.',
    }],
    ['when — «когда»: событие точно будет. if — «если»: может и не быть.', {
      'If I see him': 'if — «если»: может, увижу, а может, нет.',
      'Unless I see him': 'unless — «если не увижу».',
      'In case I see him': 'in case — «на случай, если увижу».',
    }],
    'После when о будущем — Present Simple: I will call when I arrive.',
    'unless = if not: unless you come (без not), I will leave.',
  ],
  'b1-u3-l1': [
    ['Обязанность по внешнему правилу — have to; must — скорее личное убеждение говорящего.', {
      'I must to wear a uniform': 'после must частица to не ставится.',
      'I should wear a uniform': 'should — совет, а тут правило компании.',
      'I have wear a uniform': 'пропущено to: в этой конструкции оно обязательно.',
    }],
    ['Совет — should: You should see a doctor.', {
      'must': 'must — строгая обязанность, для дружеского совета слишком жёстко.',
      'have to': 'have to — внешняя обязанность, а не совет.',
      'will': 'will — будущее или решение, а не совет.',
    }],
    ['У must нет прошедшего времени — вместо него had to.', {
      'I musted work yesterday': 'у must нет формы с -ed.',
      'I must worked yesterday': 'после must глагол в начальной форме, и прошедшего у must нет.',
      'I have to work yesterday': 'have to — настоящее время, а yesterday — прошлое.',
    }],
    ['She → has to: She has to go now.', {
      'have': 'have to — для I, you, we, they.',
      'must': 'после must частица to не ставится, а здесь to уже есть.',
      'should': 'после should частица to не ставится.',
    }],
    'Совет: should + глагол без to. You should see a doctor.',
    'must + глагол без to: I must go.',
  ],
  'b1-u3-l2': [
    ['don’t have to — «не обязательно»; mustn’t — «нельзя».', {
      'You mustn’t come': 'mustn’t — запрет: «тебе нельзя приходить».',
      'You shouldn’t come': 'shouldn’t — совет «не стоит приходить».',
      'You can’t come': 'can’t — «не можешь» или «нельзя».',
    }],
    ['Запрет — mustn’t: You mustn’t smoke here.', {
      'You don’t have to smoke here': '«курить здесь не обязательно» — это не запрет.',
      'You shouldn’t smoke here maybe': 'это мягкий совет, а не запрет.',
      'You needn’t smoke here': 'needn’t — «не нужно», а не «нельзя».',
    }],
    ['don’t have to — «не обязательно».', {
      'Платить запрещено': 'запрет — это mustn’t.',
      'Ты не можешь заплатить': '«не можешь» — это can’t.',
      'Ты должен заплатить': 'это утверждение без отрицания: you have to pay.',
    }],
    ['mustn’t — запрет: «нельзя, не смей».', {
      'Можешь ему не говорить': 'это don’t have to.',
      'Тебе стоит ему сказать': 'это should.',
      'Ты не сможешь сказать': 'это won’t be able to.',
    }],
    '«Не обязан» — don’t have to: You don’t have to wait.',
  ],
  'b1-u3-l3': [
    ['must be — «наверняка»: вывод почти без сомнений.', {
      'He may be at home': 'may — «возможно», а улики говорят почти наверняка.',
      'He could be at home': 'could — «может быть», слишком неуверенно.',
      'He can be at home': 'can для предположения о конкретном моменте не используют.',
    }],
    ['«Не может быть» — can’t be. mustn’t в этом значении не используют.', {
      'He mustn’t be at home': 'mustn’t — запрет («ему нельзя быть дома»), а не вывод.',
      'He may not be at home': '«возможно, его нет» — неуверенно, а нужна уверенность.',
      'He doesn’t must be at home': 'с must не используют do.',
    }],
    ['May I…? — самый вежливый и формальный способ спросить разрешения.', {
      'Can I come in?': 'так тоже можно, но это проще и менее вежливо.',
      'I come in?': 'утверждение с вопросительным знаком — слишком резко.',
      'Must I come in?': '«я обязан войти?» — другой смысл.',
    }],
    'might — «возможно» (менее уверенно, чем may): It might rain later.',
    'could be — «может быть, возможно»: it could be true.',
  ],
  'b1-u4-l1': [
    ['Пассив: be + третья форма. build — built — built.', {
      'Houses are build': 'после are нужна третья форма, а build — начальная.',
      'Houses is built': 'houses — множественное число, is не подходит.',
      'Houses been built': 'been без have не бывает сказуемым.',
    }],
    ['Пассив в прошлом: was/were + третья форма.', {
      'The house was build in 1900': 'после was нужна третья форма, а build — начальная.',
      'The house is built in 1900': 'is — настоящее время, а 1900 — прошлое.',
      'The house were built in 1900': 'house один — were не подходит.',
    }],
    ['Одно письмо, вчера → was + sent.', {
      'is': 'is — настоящее время, а yesterday — прошлое.',
      'has': 'has sent — «отправило» (действие), и с yesterday Present Perfect не используют.',
      'were': 'were — для множественного числа, а письмо одно.',
    }],
    ['is + третья форма часто описывает состояние: окно разбито.', {
      'Он разбил окно': 'это He broke the window — активный залог.',
      'Окно разбивается сейчас': 'это The window is being broken.',
      'Окно разобьют': 'это The window will be broken.',
    }],
    'Состояние: is + третья форма. pay — paid — paid.',
    'Ключей несколько, прошлое → were + found (find — found — found).',
  ],
  'b1-u4-l2': [
    ['Пассив уместен, когда исполнитель неизвестен, неважен или очевиден.', {
      'Всегда, он звучит солиднее': 'избыток пассива делает текст тяжёлым и уклончивым.',
      'Только в прошедшем времени': 'пассив бывает в любом времени.',
      'Когда предложение длинное': 'длина предложения тут ни при чём.',
    }],
    ['by a baker лишнее: кто ещё печёт хлеб? Очевидного исполнителя не называют.', {
      'The book was written by Orwell': 'здесь автор — важная информация.',
      'My bike was stolen': 'исполнителя нет — так и надо.',
      'English is spoken here': 'исполнителя нет — так и надо.',
    }],
    ['Пассив: English is spoken — «на английском говорят».', {
      'English speaks here': '«английский говорит здесь» — язык сам не говорит.',
      'English is speak here': 'после is нужна третья форма, а speak — начальная.',
      'Here speaks English': 'это дословный перевод, и подлежащего-человека нет.',
    }],
    'Пассив с отрицанием: is not + allowed.',
    'Пассив в прошлом + исполнитель через by: was invented by Bell.',
  ],
  'b1-u5-l1': [
    ['Местоимение (it, him, them) ставят между глаголом и частицей: turn it on.', {
      'Turn on it': 'местоимение не ставят после частицы.',
      'Turn on him': 'местоимение не ставят после частицы, и речь о предмете, а не о человеке.',
      'It turn on': 'это не повелительное наклонение, и глагол без -s.',
    }],
    ['find out — «выяснить, узнать». Смысл фразового глагола часто не складывается из частей.', {
      'найти снаружи': 'это дословный перевод частей.',
      'выйти': 'это go out или get out.',
      'потерять': 'это lose.',
    }],
    ['give up — «бросить (привычку), сдаться».', {
      'отдать наверх': 'это дословный перевод частей.',
      'подарить': 'это give.',
      'поднять': 'это pick up или lift.',
    }],
    'look for — «искать»: I am looking for my keys.',
    'turn off — «выключить»: turn off the TV.',
  ],
  'b1-u5-l2': [
    ['look after — «заботиться, присматривать».', {
      'искать': 'это look for.',
      'смотреть назад': 'это look back.',
      'выглядеть': 'это look без частицы: You look tired.',
    }],
    ['pick up someone — «заехать за кем-то, забрать».', {
      'подниму тебя': 'это дословный перевод — так говорят о предметах.',
      'выберу тебя': 'это pick без up.',
      'позвоню тебе': 'это call.',
    }],
    ['run out of — «закончиться (о запасах)»: We ran out of milk.', {
      'We run milk out': 'конструкция другая: run out of + что.',
      'We finished milk out': 'finish не сочетается с out в этом значении.',
      'Milk ran us out': 'подлежащее — тот, у кого закончилось.',
    }],
    ['look for — «искать»; look after — «заботиться»; look at — «смотреть на»; look up — «найти в словаре».', {
      'look after': 'look after — «заботиться».',
      'look at': 'look at — «смотреть на».',
      'look up': 'look up — «найти в словаре или справочнике».',
    }],
    'get up — «вставать»: What time do you get up?',
    'put on — «надеть»: put on your coat.',
  ],
};
