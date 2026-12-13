/**
 * Объяснения к заданиям уроков B2 (включая уроки с id c1-…, которые в курсе
 * относятся к B2). Формат — в data/explanations.js:
 * по порядку заданий урока; строка — правило, массив — [правило, { неверный вариант: почему }].
 */
export default {
  'b2-u1-l1': [
    ['Действие началось в прошлом и продолжается сейчас — Present Perfect Continuous: have been + -ing.', {
      'I have worked since morning ago': 'since и ago вместе не ставят, а процесс лучше передаёт Continuous.',
      'I am working since morning': 'с since русское настоящее время переводят перфектом, а не Present Continuous.',
      'I work since morning': 'Present Simple не показывает «с утра и до сих пор».',
    }],
    ['Видимый след недавнего процесса (земля мокрая) — Present Perfect Continuous.', {
      'It has rained three times': 'это подсчёт результатов, а не след недавнего процесса.',
      'It is rain': 'rain здесь глагол, и is с ним не сочетается.',
      'It rains': 'Present Simple — для привычного, а не для объяснения следов.',
    }],
    ['know — глагол состояния, в Continuous его не ставят: I have known him.', {
      'I have known him': 'этот вариант возможен — так и говорят.',
      'I have been working': 'этот вариант возможен: work — действие.',
      'I have worked': 'этот вариант возможен.',
    }],
    ['Perfect Continuous подчёркивает процесс и длительность: How long have you been waiting?', {
      'точный результат': 'результат подчёркивает Present Perfect Simple.',
      'будущее действие': 'это не будущее время.',
      'привычку': 'привычку выражает Present Simple.',
    }],
    'has been + -ing: He has been running (поэтому и запыхался).',
    'Процесс длится два года и продолжается: have been learning + for.',
  ],
  'b2-u1-l2': [
    ['Past Perfect — действие раньше другого прошлого: она ушла до моего приезда.', {
      'When I arrived, she has left': 'Present Perfect не сочетается с прошлым моментом (when I arrived).',
      'When I arrived, she left already': 'Past Simple показывает, что ушла после приезда, и already здесь не спасает.',
      'When I had arrived, she left': 'перепутаны действия: раньше случилось её «ушла».',
    }],
    ['Два Past Simple подряд — действия по порядку: я приехал, потом она ушла.', {
      'Она ушла до моего приезда': 'для этого нужен Past Perfect: she had left.',
      'Она уходила долго': 'для этого нужен Past Continuous.',
      'Она собиралась уйти': 'для этого нужно was going to leave.',
    }],
    ['Past Perfect = had + третья форма для всех лиц.', {
      'have + 3-я форма': 'have + третья форма — Present Perfect.',
      'was + 3-я форма': 'was + третья форма — пассив в прошлом.',
      'did + 3-я форма': 'did с третьей формой не сочетается.',
    }],
    'Раньше — had finished, позже — called.',
    'Past Perfect: had + already + eaten.',
  ],
  'b2-u1-l3': [
    ['yesterday — точное время в прошлом: Past Simple.', {
      'have seen': 'Present Perfect не сочетается с yesterday.',
      'had seen': 'Past Perfect нужен, только когда есть другое, более позднее прошлое.',
      'have been seeing': 'see в значении «видеть» не ставят в Continuous, а с yesterday перфект не используют.',
    }],
    ['since 2020 и до сих пор — Present Perfect: has worked.', {
      'worked': 'Past Simple — «работала когда-то», не до сих пор.',
      'works': 'с since настоящее время не используют.',
      'had worked': 'Past Perfect — для прошлого до прошлого, а здесь «до сих пор».',
    }],
    ['Фильм начался раньше нашего прихода — Past Perfect: had started.', {
      'has started': 'Present Perfect не сочетается с when we arrived.',
      'started': 'Past Simple означал бы, что фильм начался после нашего прихода.',
      'starts': 'это настоящее время.',
    }],
    ['Точное время в прошлом (yesterday, in 2020, last week) — Past Simple.', {
      'Present Perfect': 'Present Perfect не сочетается с точным временем в прошлом.',
      'Past Perfect': 'Past Perfect нужен для «прошлого до прошлого».',
      'Present Perfect Continuous': 'это время — про процесс до сих пор, а не про точный момент.',
    }],
    'How long + have you been + -ing: вопрос о длительности до настоящего момента.',
  ],
  'b2-u2-l1': [
    ['Второй тип: if + Past Simple, would + глагол. Нереальное настоящее.', {
      'If I have money, I would buy a house': 'после if во втором типе нужно прошедшее время.',
      'If I had money, I will buy a house': 'в главной части второго типа нужен would.',
      'If I would have money, I would buy a house': 'после if would не ставят.',
    }],
    ['Совет: If I were you, I would… (were — для всех лиц).', {
      'If I am you, I will wait': 'это реальное условие, а быть тобой невозможно.',
      'If I would be you, I wait': 'после if would не ставят, а в главной части он нужен.',
      'If I were you, I will wait': 'в главной части нужен would.',
    }],
    ['If I had a car — нереальное настоящее: на самом деле машины нет.', {
      'У меня была машина': 'прошедшая форма здесь не о прошлом, а о нереальности.',
      'У меня будет машина': 'это реальное будущее — If I get a car.',
      'Я купил машину': 'это I bought a car.',
    }],
    'Второй тип: If I knew, I would tell you.',
    'If I were you, I would stay — стандартная формула совета.',
  ],
  'b2-u2-l2': [
    ['Третий тип: if + had + третья форма, would have + третья форма.', {
      'If I knew, I would have come': 'после if для прошлого нужен Past Perfect.',
      'If I had known, I would come': 'для прошлого результата нужно would have + третья форма.',
      'If I would know, I would come': 'после if would не ставят, и это не прошлое.',
    }],
    ['Третий тип — о прошлом, которое уже не изменить.', {
      'реальное будущее': 'это первый тип.',
      'привычку': 'это нулевой тип.',
      'процесс сейчас': 'это не условное предложение.',
    }],
    ['would have + третья форма. would of — частая ошибка на слух.', {
      'would of done': 'of — ошибка на слух: сокращение would’ve звучит похоже.',
      'would has done': 'после would глагол в начальной форме.',
      'would had done': 'после would глагол в начальной форме.',
    }],
    ['Третий тип: в части с if — had + третья форма.', {
      'studied': 'Past Simple — это второй тип.',
      'has studied': 'Present Perfect в условных предложениях такого типа не используют.',
      'would study': 'после if would не ставят.',
    }],
    'Третий тип: had left, would not have been.',
  ],
  'b2-u2-l3': [
    ['Сожаление о настоящем: I wish + Past Simple.', {
      'I wish I don’t know': 'после wish настоящее время не ставят.',
      'I wish I didn’t know': 'смысл обратный: «жаль, что я знаю».',
      'I wish I know': 'после wish нужно прошедшее время.',
    }],
    ['Сожаление о прошлом: I wish + Past Perfect.', {
      'I wish I didn’t say that': 'Past Simple после wish — сожаление о настоящем, а сказано было в прошлом.',
      'I wish I don’t say that': 'после wish настоящее время не ставят.',
      'I wish I haven’t said that': 'Present Perfect после wish не используют.',
    }],
    ['I wish I had — «жаль, что нет».', {
      'У меня есть время': 'wish — сожаление о том, чего нет.',
      'У меня было время': 'had здесь не о прошлом, а о нереальности.',
      'Я найду время': 'это I will find time.',
    }],
    'wish + would — недовольство чужим поведением: I wish he would stop.',
    'wish + were — для всех лиц: I wish I were taller.',
  ],
  'b2-u3-l1': [
    ['В косвенной речи время сдвигается назад: am → was, а I → he.', {
      'He said he is tired': 'после said время обычно сдвигается назад.',
      'He said he had been tired': 'am сдвигается на одну ступень, а не на две.',
      'He said I was tired': 'местоимение не изменено: говорил он о себе.',
    }],
    ['will → would.', {
      'will': 'после said will меняется.',
      'was': 'was — сдвиг для am/is.',
      'had': 'had — сдвиг для has/have.',
    }],
    ['Past Simple → Past Perfect: «I saw» → he said he had seen.', {
      'Present Perfect': 'это время в косвенной речи само сдвигается дальше в прошлое.',
      'Past Simple': 'в разговоре так бывает, но по правилу время сдвигается.',
      'Present Simple': 'это сдвиг вперёд, а нужен назад.',
    }],
    ['tomorrow → the next day (или the following day).', {
      'that day': 'that day — сдвиг для today.',
      'the day before': 'the day before — сдвиг для yesterday.',
      'then': 'then — сдвиг для now.',
    }],
    'works → worked, here → there.',
  ],
  'b2-u3-l2': [
    ['В косвенном вопросе порядок прямой и без do: where I lived.', {
      'He asked where did I live': 'в косвенном вопросе нет did и обратного порядка.',
      'He asked where do I live': 'в косвенном вопросе нет do и обратного порядка, и время не сдвинуто.',
      'He asked where I did live': 'did здесь лишний.',
    }],
    ['Вопрос «да/нет» → if/whether + прямой порядок: if I was ready.', {
      'He asked was I ready': 'нужен if или whether и прямой порядок слов.',
      'He asked am I ready': 'нужны if, прямой порядок и сдвиг времени.',
      'He asked if was I ready': 'после if порядок прямой.',
    }],
    ['Просьба → tell + кому + to + глагол.', {
      'She told me close the door': 'пропущено to.',
      'She said me to close the door': 'say не берёт «кому» без to: said to me.',
      'She told to close the door': 'после told нужно сказать, кому.',
    }],
    ['tell — с «кому»: told me; say — без: said that.', {
      'He told that…': 'после told нужно сказать, кому.',
      'He said me that…': 'say не берёт «кому» напрямую.',
      'He asked me that…': 'ask — для вопросов, после него не ставят that.',
    }],
    'Отрицательная просьба: told me not to + глагол.',
  ],
  'b2-u4-l1': [
    ['Устойчивое сочетание: make a decision.', {
      'do a decision': 'с decision используют другой глагол.',
      'take a decision now': 'take a decision встречается в британском английском, но универсальное сочетание другое.',
      'give a decision': 'give a decision — «вынести решение» (о суде), а не «принять».',
    }],
    ['do — для работы и обязанностей: do homework, do the dishes.', {
      'make homework': 'make — «создавать», а с homework нужен другой глагол.',
      'take homework': 'take homework — «взять задание с собой».',
      'give homework': 'give homework — «задать» (учитель), а не «делать».',
    }],
    ['Сильный дождь — heavy rain. Сочетания надо запоминать целиком.', {
      'strong rain': 'strong сочетается с ветром, но не с дождём.',
      'big rain': 'big rain — дословный перевод.',
      'hard rain': 'hard rain встречается редко, обычное сочетание другое.',
    }],
    ['Крепкий кофе — strong coffee.', {
      'heavy coffee': 'heavy сочетается с дождём и трафиком, но не с кофе.',
      'hard coffee': 'hard с кофе не сочетается.',
      'thick coffee': 'thick — «густой», это о консистенции.',
    }],
    ['«Сделать фото» — take a photo.', {
      'make a photo': 'дословный перевод с русского; говорят по-другому.',
      'do a photo': 'do с photo не сочетается.',
      'give a photo': 'give a photo — «дать фото».',
    }],
    'make sense — «иметь смысл»: That makes sense.',
  ],
  'b2-u4-l2': [
    ['a piece of cake — «проще простого», идиома.', {
      'кусок торта': 'это дословный перевод, а идиома значит другое.',
      'вкусно': 'о вкусе идиома не говорит.',
      'мало': 'о количестве идиома не говорит.',
    }],
    ['under the weather — «неважно себя чувствовать».', {
      'на улице плохая погода': 'это дословное прочтение; идиома не про погоду.',
      'грустно от дождя': 'идиома не про настроение и не про дождь.',
      'холодно': 'идиома не про температуру.',
    }],
    ['cost an arm and a leg — «стоить очень дорого».', {
      'быть опасным': 'об опасности идиома не говорит, хотя упоминает руку и ногу.',
      'требовать усилий': 'об усилиях идиома не говорит — речь о цене.',
      'стоить дёшево': 'смысл обратный.',
    }],
    ['«Как дела?» — How are you? или How’s it going?', {
      'How are your deals?': 'дословный перевод «дел»: deals — сделки.',
      'How is your business?': '«как твой бизнес?» — о работе, а не о жизни.',
      'What are your things?': 'дословный перевод, так не говорят.',
    }],
    ['on the same page — «одинаково понимать ситуацию».', {
      'читать одну книгу': 'это дословный перевод.',
      'быть рядом': 'о расстоянии идиома не говорит.',
      'соглашаться формально': 'идиома — о настоящем понимании, а не о формальности.',
    }],
    'call it a day — «закончить (работу) на сегодня».',
  ],
  'c1-u1-l1': [
    ['После never в начале — инверсия: Never + have + I + третья форма.', {
      'Never I have seen such a thing': 'после отрицательного наречия в начале нужна инверсия.',
      'Never seen I have such a thing': 'вспомогательный глагол стоит сразу после never, а смысловой — после подлежащего.',
      'Never I saw such a thing': 'нужна инверсия, а для опыта — Present Perfect.',
    }],
    ['В Present Simple для инверсии нужен do: Rarely do we go there.', {
      'Rarely we go there': 'после rarely в начале нужна инверсия.',
      'Rarely go we there': 'смысловой глагол не выносят — нужен вспомогательный.',
      'Rarely we do go there': 'вспомогательный глагол должен стоять перед подлежащим.',
    }],
    ['Без вспомогательного глагола инверсию строят через do/does/did.', {
      'be': 'be не подставляют к обычному глаголу.',
      'have': 'have — вспомогательный только для перфекта.',
      'ничего': 'без вспомогательного глагола инверсия невозможна.',
    }],
    ['Инверсия звучит книжно и эмфатично — она для письма и ораторской речи.', {
      'в любом разговоре': 'в обычном разговоре она звучит слишком пафосно.',
      'только в вопросах': 'это инверсия в утверждениях.',
      'только в прошедшем времени': 'инверсия возможна в любом времени.',
    }],
    'Hardly + had + подлежащее + третья форма: Hardly had he arrived (when…).',
    'Rarely + have + I + been: инверсия с Present Perfect.',
  ],
  'c1-u1-l2': [
    ['It was + выделяемое + who/that + остальное.', {
      'John it was broke the window': 'порядок неверный: начинается с It was.',
      'Was John who broke the window': 'пропущено It.',
      'It is John broke the window': 'пропущено who, и время не то.',
    }],
    ['What + подлежащее + глагол + is + выделяемое.', {
      'That I need is time': 'для выделения нужно what — «то, что».',
      'It is what I need time': 'конструкции смешаны.',
      'What is I need time': 'порядок неверный: сначала часть «что мне нужно», потом is.',
    }],
    ['В английском порядок слов жёсткий, и выделять приходится конструкцией, а не перестановкой.', {
      'сократить предложение': 'такие конструкции длиннее обычных.',
      'заменить пассив': 'с пассивом они не связаны.',
      'избежать местоимений': 'местоимения в них остаются.',
    }],
    'It was + время + that + остальное.',
    'What he wants is respect — выделение через what.',
  ],
  'c1-u2-l1': [
    ['После suggest, demand, insist (that) — начальная форма для всех лиц: he go.', {
      'I suggest that he goes': 'в subjunctive -s у третьего лица не ставят (в разговорном британском так допустимо).',
      'I suggest that he going': '-ing здесь невозможен.',
      'I suggest him to go': 'после suggest не используют конструкцию «кого + to».',
    }],
    ['После essential that — начальная форма be.', {
      'It is essential that she is present': 'в subjunctive нужна начальная форма (is допустимо в разговорном британском).',
      'It is essential that she will be present': 'will в subjunctive не ставят.',
      'It is essential she being present': '-ing здесь невозможен.',
    }],
    ['Отрицание в subjunctive: not + начальная форма, без do.', {
      'that he doesn’t leave': 'в subjunctive do не используют.',
      'that he not leaves': 'в subjunctive -s у третьего лица не ставят.',
      'that he don’t leave': 'в subjunctive do не используют, а don’t с he невозможно.',
    }],
    ['В subjunctive глагол стоит в начальной форме, -s пропадает: that he go.', {
      'сохраняется': 'в subjunctive глагол в начальной форме.',
      'меняется на -es': '-es — это тоже окончание третьего лица.',
      'заменяется на -ing': '-ing здесь невозможен.',
    }],
    'demand that + начальная форма: that we pay.',
  ],
  'c1-u2-l2': [
    ['Инверсия вместо if в третьем типе: Had I known = If I had known.', {
      'Did I know…': 'did не заменяет if.',
      'Knew I…': 'смысловой глагол не выносят вперёд.',
      'Have I known…': 'это Present Perfect, а нужен Past Perfect.',
    }],
    ['If you should need → Should you need: формально и вежливо.', {
      'Would you need help…': 'would не заменяет if — это вопрос.',
      'Need you help…': 'смысловой глагол не выносят вперёд.',
      'Do you need help…': 'это обычный вопрос.',
    }],
    ['Инверсия вместо if возможна только с had, were, should.', {
      'do, did, does': 'с do инверсия вместо if невозможна.',
      'have, has, had': 'have и has так не используют.',
      'will, would, can': 'с этими глаголами инверсия вместо if невозможна.',
    }],
    ['Отрицание при инверсии: Had I not… — сокращать нельзя.', {
      'Hadn’t I seen it': 'сокращённое hadn’t превращает фразу в вопрос.',
      'Had not I seen it': 'not ставят после подлежащего.',
      'I had not seen it': 'это обычное утверждение без инверсии.',
    }],
    'Were I you = If I were you.',
  ],
  'c1-u3-l1': [
    ['must have + третья форма — уверенный вывод о прошлом.', {
      'He must leave': '«он должен уйти» — обязанность, а не вывод о прошлом.',
      'He should have left': '«ему следовало уйти» — упрёк, а не вывод.',
      'He can have left': 'can have в утверждениях не используют.',
    }],
    ['should have + третья форма — упрёк: надо было, но не сделал.', {
      'Ты позвонил, и правильно': 'should have говорит, что этого не было.',
      'Тебе нужно позвонить': 'это настоящее: You should call.',
      'Ты можешь позвонить': 'это You can call.',
    }],
    ['needn’t have + третья форма — сделал зря.', {
      'Ты не готовил и правильно': 'это didn’t need to cook.',
      'Тебе не надо готовить': 'это настоящее: You needn’t cook.',
      'Ты должен был приготовить': 'это should have cooked.',
    }],
    ['can’t have + третья форма — «не может быть, чтобы…».', {
      'He mustn’t have known': 'mustn’t не используют для выводов.',
      'He couldn’t know': 'без перфекта это о способности в прошлом, а не вывод.',
      'He didn’t can know': 'с can не используют do.',
    }],
    ['should have + третья форма. should of — ошибка на слух.', {
      'should of done': 'of — ошибка на слух: сокращение should’ve звучит похоже.',
      'should had done': 'после should глагол в начальной форме.',
      'should have did': 'нужна третья форма, а did — вторая.',
    }],
    'might have + третья форма — «возможно, (уже) забыла».',
  ],
  'c1-u3-l2': [
    ['Смягчение: suggest, indicate вместо prove.', {
      'This absolutely proves that…': 'это ещё категоричнее.',
      'This is proof that…': 'это так же категорично.',
      'This must prove that…': 'must усиливает уверенность.',
    }],
    ['tend to — «склонны»: обобщение без категоричности.', {
      'People are very lazy': 'это ещё категоричнее.',
      'All people are lazy': 'all делает утверждение абсолютным.',
      'People are always lazy': 'always делает утверждение абсолютным.',
    }],
    ['Хеджирование показывает честность автора: у выводов есть пределы.', {
      'Сделать текст длиннее': 'цель не в длине.',
      'Скрыть незнание': 'цель — точность, а не маскировка.',
      'Соблюсти грамматику': 'грамматика тут ни при чём.',
    }],
    ['Слишком много смягчений подряд — и мысль исчезает: could, arguably, somewhat, possible.', {
      'This appears to be true.': 'одно смягчение — нормально.',
      'The results suggest a link.': 'одно смягчение — нормально.',
      'This is arguably the best option.': 'одно смягчение — нормально.',
    }],
    'appear to — смягчение: «по-видимому».',
  ],
  'c1-u3-l3': [
    ['could + possibly — очень вежливая просьба.', {
      'Help me.': 'это приказ.',
      'You must help me.': 'это требование.',
      'I want you to help me.': 'звучит как требование.',
    }],
    ['I’d like…, please — вежливый заказ.', {
      'I want a coffee': 'I want звучит требовательно.',
      'Give me a coffee': 'это приказ.',
      'Coffee now': 'это грубо.',
    }],
    ['Would you mind…? = «Вы не против?»; согласие — No, not at all («нет, не против»).', {
      'Yes, of course': 'yes здесь значит «да, я против» — частая ловушка.',
      'Yes, I mind': '«да, я против» — это отказ.',
      'No, I don’t want': '«я не хочу» — это отказ.',
    }],
    ['Вежливое несогласие: признай точку зрения собеседника, потом возрази.', {
      'You are wrong': 'это резко.',
      'That is not true': 'это резко.',
      'No, absolutely not': 'это резко.',
    }],
    'I’m afraid… — вежливое смягчение отказа.',
  ],
  'c1-u4-l1': [
    ['find out → determine, establish, ascertain.', {
      'get out': 'get out — «выйти, выбраться».',
      'look up': 'look up — «найти в справочнике», и это тоже разговорное.',
      'figure': 'figure out — тоже разговорное, а figure без out — «фигура, цифра».',
    }],
    ['go up → increase, rise.', {
      'grow up': 'grow up — «взрослеть».',
      'raise up': 'raise — «поднимать что-то», и up здесь лишний.',
      'lift': 'lift — «поднять» физически.',
    }],
    ['В формальном письме сокращения не используют: do not, it is.', {
      'пассивный залог': 'пассив в формальном письме обычен.',
      'длинные предложения': 'длинные предложения допустимы.',
      'ссылки на источники': 'ссылки на источники обязательны.',
    }],
    ['so → therefore, thus, consequently.', {
      'and so': 'and so — разговорное.',
      'that is why so': 'так не говорят.',
      'because': 'because — «потому что»: это причина, а не следствие.',
    }],
    ['Безличная формулировка вместо I think: It can be argued that…', {
      'I really think that…': 'это личное и разговорное.',
      'In my opinion I think…': 'тавтология и разговорный тон.',
      'Everybody knows that…': 'необоснованное обобщение.',
    }],
    'requires further study — формальная формула.',
  ],
  'c1-u4-l2': [
    ['consequently — «следовательно».', {
      'furthermore': 'furthermore — «более того», добавление.',
      'whereas': 'whereas — «тогда как», противопоставление.',
      'namely': 'namely — «а именно», уточнение.',
    }],
    ['despite + существительное или -ing: despite the rain, despite working.', {
      'целое предложение': 'целое предложение ставят после although.',
      'глагол в начальной форме': 'начальная форма после despite невозможна.',
      'вопрос': 'вопрос после despite невозможен.',
    }],
    ['although + подлежащее + глагол: although it rained.', {
      'существительное': 'существительное ставят после despite.',
      'только -ing': '-ing ставят после despite.',
      'инфинитив': 'инфинитив после although невозможен.',
    }],
    ['However в начале предложения отделяют запятой.', {
      'However the results differ.': 'после however в начале нужен знак препинания.',
      'However; the results differ.': 'точку с запятой ставят перед however, а не после.',
      'However: the results differ.': 'двоеточие после however не ставят.',
    }],
    'Furthermore — «более того»; в письме после него ставят запятую.',
    'nevertheless — «тем не менее».',
  ],
  'c1-u4-l3': [
    ['Безличный пассив: It was found that…', {
      'I have found that…': 'это всё ещё личное «я».',
      'We all found that…': '«мы все» — тоже лично.',
      'Finding was that…': 'нужен артикль и другая конструкция.',
    }],
    ['assume → assumption (-tion).', {
      'assuming': 'это форма на -ing.',
      'assumement': 'такого слова нет.',
      'assumance': 'такого слова нет.',
    }],
    ['grow → growth.', {
      'growing': 'это форма на -ing.',
      'grownness': 'такого слова нет.',
      'growment': 'такого слова нет.',
    }],
    ['Номинализация в избытке делает текст тяжёлым: получаются цепочки существительных.', {
      'появляются ошибки в артиклях': 'это не главный риск.',
      'теряется прошедшее время': 'время не теряется.',
      'нарушается порядок слов': 'порядок слов не нарушается.',
    }],
    'It should be noted that — безличная формула.',
    'to some extent — «в какой-то мере».',
  ],
};
