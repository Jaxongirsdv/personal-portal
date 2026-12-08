/**
 * Банк заданий проверки уровня.
 *
 * Отдельно от уроков намеренно: проверка должна мерить умение работать
 * с незнакомым текстом, а не память на упражнения курса. Ни один текст
 * отсюда не используется в уроках, чтении или тренировках B2.
 *
 * Каждое задание привязано к дескриптору CEFR — что именно человек
 * должен уметь на этом уровне. Вариантов у уровня может быть несколько:
 * при пересдаче выдаётся следующий, чтобы ответы нельзя было запомнить.
 *
 * Тексты и вопросы написаны для портала.
 */

export const LEVEL_CHECK_VERSION = 1;

/** Доля верных ответов, с которой навык считается подтверждённым на уровне. */
export const LEVEL_CHECK_PASS = 60;

/** Через сколько дней после попытки можно пересдать тот же уровень. */
export const LEVEL_CHECK_COOLDOWN_DAYS = 14;

/** Сколько раз можно прослушать запись — как на экзамене. */
export const LISTENING_PLAYS = 2;

export const LEVEL_CHECK_SKILLS = ['Reading', 'Listening'];

export const LEVEL_CHECKS = [
  {
    code: 'B1',
    title: 'Подтвердить B1',
    minutes: { Reading: 20, Listening: 15 },
    variants: [
      {
        id: 'b1-a',
        Reading: [
          {
            id: 'b1-a-r1',
            title: 'Riverside Community Garden',
            descriptor: 'Находит нужную информацию в объявлениях и письмах на бытовые темы.',
            text: `Dear neighbours,

We are happy to tell you that the Riverside Community Garden will open again on Saturday, 4 April. Over the winter, volunteers built six new raised beds, so this year more families can grow their own vegetables.

Each bed costs £15 for the whole season. The money pays for water, tools and seeds. If you would like a bed, please send an email to the garden team before 25 March. Beds will be given out in the order we receive the emails, and we will keep two beds for the primary school.

You do not need any experience. On the first Saturday of every month, Maria, one of our volunteers, will run a free workshop for beginners. Last year many people told us that the workshops were the best part of the project.

Please remember that the garden gate is locked at 8 p.m. Dogs are welcome, but they must stay on a lead.

See you in the garden!
The Riverside team`,
            questions: [
              { q: 'Why can more families take part this year?', options: ['The garden has become bigger.', 'Volunteers made new beds.', 'The price has gone down.'], answer: 'Volunteers made new beds.' },
              { q: 'What does the £15 pay for?', options: ['Things the garden needs during the season.', 'The workshops for beginners.', 'A key to the garden gate.'], answer: 'Things the garden needs during the season.' },
              { q: 'How will the team decide who gets a bed?', options: ['By choosing people with experience.', 'By the time the emails arrive.', 'By asking the primary school.'], answer: 'By the time the emails arrive.' },
              { q: 'What did people like most last year?', options: ['The new raised beds.', 'The free vegetables.', 'The workshops.'], answer: 'The workshops.' },
              { q: 'What is true about dogs?', options: ['They are not allowed in the garden.', 'They can come if they are kept on a lead.', 'They can come only before 8 p.m.'], answer: 'They can come if they are kept on a lead.' },
            ],
          },
          {
            id: 'b1-a-r2',
            title: 'From the office to the kitchen',
            descriptor: 'Понимает главную мысль и важные детали короткой статьи о жизни человека.',
            text: `For eleven years, Tom Hale worked in a bank in the centre of the city. The job was safe and the money was good, but every evening he came home tired and a little bored. "I was good at my job," he says, "but I didn't really care about it."

Cooking had always been his hobby. At weekends he made dinner for friends, and they often joked that he should open a restaurant. Tom laughed at the idea for years. Then, when the bank decided to close his department, he was offered a job in another city. Instead of moving, he used the money he had saved to take a six-month cooking course.

The first year was difficult. Tom worked long hours in a small café and earned much less than before. "Some days I asked myself if I had made a terrible mistake," he remembers. But slowly the café became popular, and last spring the owner asked Tom to become her business partner.

Tom says he doesn't regret anything. "I work harder now, but I'm never bored. My advice is simple: don't wait for a perfect moment. It doesn't come."`,
            questions: [
              { q: 'How did Tom feel about his job at the bank?', options: ['He found it difficult.', 'He did it well but was not interested in it.', 'He hoped to get a better position there.'], answer: 'He did it well but was not interested in it.' },
              { q: 'What made Tom finally change his career?', options: ['His friends told him to open a restaurant.', 'His part of the bank was closing.', 'He lost all his savings.'], answer: 'His part of the bank was closing.' },
              { q: 'What did Tom do with his savings?', options: ['He paid for a cooking course.', 'He bought a small café.', 'He moved to another city.'], answer: 'He paid for a cooking course.' },
              { q: 'What was the first year like?', options: ['Easy, because the café was already popular.', 'Hard, and sometimes he had doubts.', 'Boring, like his old job.'], answer: 'Hard, and sometimes he had doubts.' },
              { q: 'What is Tom\'s main advice?', options: ['Keep a safe job if you can.', 'Save money before you change anything.', 'Don\'t wait for the ideal time to act.'], answer: 'Don\'t wait for the ideal time to act.' },
            ],
          },
        ],
        Listening: [
          {
            id: 'b1-a-l1',
            title: 'Сообщение на автоответчике',
            descriptor: 'Понимает основную информацию в коротком сообщении о смене планов.',
            script: `Hi Anna, it's Ben. I'm calling about our meeting tomorrow. I'm really sorry, but I can't come at ten o'clock, because my train has been cancelled and the next one only arrives at half past eleven. Could we meet at twelve instead? We could have lunch at the Italian place near the station, the one with the green door, and talk about the project there. I'll bring the photos for the presentation. If twelve doesn't work for you, just send me a message this evening and we'll find another day. Thanks, bye!`,
            questions: [
              { q: 'Why can\'t Ben come at ten o\'clock?', options: ['He has another meeting.', 'His train has been cancelled.', 'He is ill.'], answer: 'His train has been cancelled.' },
              { q: 'What time does Ben suggest?', options: ['11:30', '12:00', '10:30'], answer: '12:00' },
              { q: 'Where does Ben want to meet?', options: ['At the station.', 'At a restaurant near the station.', 'At Anna\'s office.'], answer: 'At a restaurant near the station.' },
              { q: 'What will Ben bring?', options: ['Photos for the presentation.', 'A green folder.', 'Lunch for Anna.'], answer: 'Photos for the presentation.' },
              { q: 'What should Anna do if the new time is bad for her?', options: ['Call Ben in the morning.', 'Send Ben a message tonight.', 'Come at ten as planned.'], answer: 'Send Ben a message tonight.' },
            ],
          },
          {
            id: 'b1-a-l2',
            title: 'Разговор о поездке',
            descriptor: 'Следит за разговором двух людей и понимает, о чём они договорились.',
            script: `Woman: So, are we still going to the mountains next weekend?
Man: I'd love to, but have you seen the weather forecast? It says it's going to rain all Saturday.
Woman: Oh no. What about Sunday?
Man: Sunday looks better. Dry and sunny in the afternoon.
Woman: Then why don't we just go on Sunday? We could leave early, at about seven, and be back by the evening.
Man: Seven is a bit early for me, but OK. Should we take the car or the bus?
Woman: The bus is cheaper, but it only goes twice a day. Let's take my car. You can pay for the petrol.
Man: Fair enough. And I'll make sandwiches, so we don't have to buy expensive food up there.
Woman: Perfect. Don't forget a warm jacket. Even when it's sunny, it gets cold at the top.`,
            questions: [
              { q: 'Why do they change their plan?', options: ['The man is busy on Saturday.', 'Bad weather is expected on Saturday.', 'The bus doesn\'t run on Saturday.'], answer: 'Bad weather is expected on Saturday.' },
              { q: 'What does the man think about leaving at seven?', options: ['It is too late.', 'It is a little early, but he agrees.', 'It is the perfect time.'], answer: 'It is a little early, but he agrees.' },
              { q: 'How will they travel?', options: ['By bus.', 'In the woman\'s car.', 'In the man\'s car.'], answer: 'In the woman\'s car.' },
              { q: 'What will the man do?', options: ['Pay for the petrol and make food.', 'Buy lunch in the mountains.', 'Book the bus tickets.'], answer: 'Pay for the petrol and make food.' },
              { q: 'Why does the woman mention a jacket?', options: ['It may rain on Sunday.', 'It is cold at the top of the mountain.', 'They will stay overnight.'], answer: 'It is cold at the top of the mountain.' },
            ],
          },
        ],
      },
    ],
  },
  {
    code: 'B2',
    title: 'Подтвердить B2',
    minutes: { Reading: 25, Listening: 15 },
    variants: [
      {
        id: 'b2-a',
        Reading: [
          {
            id: 'b2-a-r1',
            title: 'The hidden cost of working from home',
            descriptor: 'Понимает статью на общественную тему, различает факты и позицию автора.',
            text: `When offices emptied in 2020, many people discovered that they could do their jobs perfectly well from the kitchen table. Commuting disappeared, and with it, hours of wasted time each week. Several surveys since then have shown that most employees who are allowed to work remotely would rather not give it up, and some would even accept a lower salary to keep that freedom.

Yet a growing number of researchers argue that the picture is less simple than it first appeared. The benefits of remote work are easy to measure: time saved, money saved on travel, fewer interruptions. The costs, by contrast, tend to be invisible, and they often fall on people who are just starting their careers. A junior employee who never sits near more experienced colleagues misses the countless small lessons that are rarely written down: how a difficult client is handled on the phone, how a manager reacts when a project goes wrong.

None of this means that the office should return in its old form. What it does suggest is that companies need to be more deliberate. Some firms now ask teams to meet in person on the same two days each week, not to check that people are working, but to make sure that this informal learning still happens. Others pair every new employee with a mentor who is expected to spend real time with them.

Perhaps the most useful lesson of the last few years is that the question "office or home?" was never the right one. The more important question is what kind of work benefits from being together, and what kind is better done alone.`,
            questions: [
              { q: 'What do the surveys mentioned in the first paragraph show?', options: ['Remote workers earn more than office workers.', 'Many people value remote work highly.', 'Most companies want staff back in the office.', 'Commuting has become cheaper.'], answer: 'Many people value remote work highly.' },
              { q: 'According to the writer, why are the costs of remote work easy to miss?', options: ['They are not visible in the same way as the benefits.', 'Researchers have not studied them yet.', 'They only affect managers.', 'Companies hide them from employees.'], answer: 'They are not visible in the same way as the benefits.' },
              { q: 'Who is most affected by these costs?', options: ['Experienced managers.', 'People early in their careers.', 'Employees who talk to clients.', 'Workers with long commutes.'], answer: 'People early in their careers.' },
              { q: 'Why do some firms ask teams to meet on fixed days?', options: ['To check that people are really working.', 'To save money on office space.', 'To keep informal learning going.', 'To reduce the number of meetings.'], answer: 'To keep informal learning going.' },
              { q: 'What is the writer\'s main conclusion?', options: ['Offices should return to how they were before.', 'Remote work should be stopped for new employees.', 'We should ask which tasks need people to be together.', 'Mentors are more important than offices.'], answer: 'We should ask which tasks need people to be together.' },
            ],
          },
          {
            id: 'b2-a-r2',
            title: 'Should museums be free?',
            descriptor: 'Следит за аргументацией в тексте-мнении и понимает отношение автора.',
            text: `Every few years, the debate returns: should national museums charge for entry? Supporters of free admission make a strong case. Museums, they say, hold collections that belong to the public, and putting a price on the door turns a shared heritage into a product. When several large museums in Britain dropped their fees in 2001, visitor numbers rose sharply, which seemed to prove the point.

Critics, however, note that the increase was not spread evenly. Much of it came from people who were already regular museum-goers and simply visited more often. Families on low incomes, the group the policy was meant to attract, grew in number far more slowly. Free entry, it turns out, removes one barrier, but not the most important one. For many people, the real obstacle is not the price but the feeling that museums are "not for people like us".

I find this argument convincing, but I don't think it leads where critics usually take it. Bringing back fees would hardly make museums feel more welcoming. What the evidence really shows is that free entry is a starting point, not a solution. Museums that have genuinely widened their audience have done so by working with local schools, community groups and families over many years, and by allowing those groups to shape what is shown.

So yes, keep the doors free. But let us stop pretending that an open door is the same thing as an invitation.`,
            questions: [
              { q: 'What happened after some British museums stopped charging in 2001?', options: ['Visitor numbers went up a lot.', 'Many museums had to close.', 'Only tourists visited more.', 'Families stopped visiting.'], answer: 'Visitor numbers went up a lot.' },
              { q: 'What do critics say about the increase in visitors?', options: ['It was smaller than reported.', 'It mainly came from people who already visited museums.', 'It caused problems for the collections.', 'It only lasted a few months.'], answer: 'It mainly came from people who already visited museums.' },
              { q: 'According to the text, what is the biggest obstacle for many people?', options: ['The cost of tickets.', 'The distance to the museum.', 'The feeling that museums are not meant for them.', 'The lack of information about exhibitions.'], answer: 'The feeling that museums are not meant for them.' },
              { q: 'What is the writer\'s opinion of the critics\' argument?', options: ['They reject it completely.', 'They accept it but reach a different conclusion.', 'They think it proves fees should return.', 'They think it is not supported by evidence.'], answer: 'They accept it but reach a different conclusion.' },
              { q: 'What does the final sentence suggest?', options: ['Museums should open for longer hours.', 'Free entry alone is not enough to make people feel welcome.', 'Museums should send invitations to every family.', 'Free museums are mostly empty.'], answer: 'Free entry alone is not enough to make people feel welcome.' },
            ],
          },
        ],
        Listening: [
          {
            id: 'b2-a-l1',
            title: 'Интервью о сне',
            descriptor: 'Понимает интервью на радио: главную мысль, мнение говорящего и детали.',
            script: `Presenter: With me today is Dr Laura Kent, who studies sleep. Laura, we're always told to get eight hours. Is that still the advice?
Laura: It's a reasonable average, but what surprised us in our latest study was how much variation there is. Some people function perfectly well on seven hours, while others genuinely need nine. The number matters less than how regular your sleep is.
Presenter: Regular in what sense?
Laura: Going to bed and getting up at roughly the same time, including at weekends. People who sleep eight hours but at completely different times every night actually reported feeling more tired than people who slept a little less but kept a steady routine.
Presenter: That's interesting, because many of us try to catch up at the weekend.
Laura: Exactly, and it doesn't really work. A long lie-in on Sunday makes it harder to fall asleep that night, so you start the week already short of sleep. If you must catch up, a short nap in the early afternoon is far less disruptive.
Presenter: And what about phones in the bedroom?
Laura: The light from screens does play a part, but honestly, I think the bigger issue is what we're looking at. Reading work emails at eleven at night keeps the brain alert in a way that a dim screen alone wouldn't.`,
            questions: [
              { q: 'What surprised Laura in her latest study?', options: ['Most people sleep more than eight hours.', 'People\'s sleep needs differ a lot.', 'Nobody needs more than seven hours.'], answer: 'People\'s sleep needs differ a lot.' },
              { q: 'According to Laura, what matters most?', options: ['Sleeping exactly eight hours.', 'Keeping regular sleep times.', 'Sleeping longer at weekends.'], answer: 'Keeping regular sleep times.' },
              { q: 'What is the problem with a long lie-in on Sunday?', options: ['It makes falling asleep on Sunday night harder.', 'It makes people feel guilty.', 'It reduces the time for exercise.'], answer: 'It makes falling asleep on Sunday night harder.' },
              { q: 'What does Laura recommend instead?', options: ['Going to bed earlier on Saturday.', 'A short nap in the early afternoon.', 'Sleeping nine hours every night.'], answer: 'A short nap in the early afternoon.' },
              { q: 'What does Laura think about phones at night?', options: ['The light is the only real problem.', 'The content, such as work emails, matters more than the light.', 'They have no effect on sleep.'], answer: 'The content, such as work emails, matters more than the light.' },
            ],
          },
          {
            id: 'b2-a-l2',
            title: 'Совещание по проекту',
            descriptor: 'Понимает обсуждение на работе: проблему, позиции участников и решение.',
            script: `Man: Right, the main thing I wanted to discuss is the timing of the project. The client has asked us to bring the launch forward by two weeks.
Woman: Two weeks? Honestly, that worries me more than anything else. The design is almost finished, but testing always takes longer than we plan.
Man: I know. I'm not saying we should just agree. But if we say no outright, we might lose them as a client.
Woman: What if we offered them a smaller first version on their date, and the full version on the original one? That way they get something to show, and we don't cut the testing.
Man: That could work. Cost-wise it shouldn't make much difference either, because the extra work is mainly on our side, not on materials.
Woman: Exactly. And to be fair, the team has more experience with this kind of product than last time, so the first version wouldn't be risky.
Man: OK. Can you prepare a short proposal by Thursday? I'll call the client on Friday morning.
Woman: Sure. I'll ask Sam to check the testing plan first.`,
            questions: [
              { q: 'What is the woman mainly concerned about?', options: ['The timing of the project.', 'The cost of the materials.', 'The team\'s experience.'], answer: 'The timing of the project.' },
              { q: 'Why doesn\'t the man want to refuse the client directly?', options: ['The client might go to another company.', 'The design is not ready.', 'He has already agreed.'], answer: 'The client might go to another company.' },
              { q: 'What does the woman suggest?', options: ['Cutting the time for testing.', 'Delivering a smaller version first.', 'Asking for more money.'], answer: 'Delivering a smaller version first.' },
              { q: 'What does the man say about the cost of her idea?', options: ['It will be much more expensive.', 'It won\'t change the cost much.', 'The client will have to pay extra.'], answer: 'It won\'t change the cost much.' },
              { q: 'What will happen next?', options: ['The man will call the client on Thursday.', 'The woman will write a proposal by Thursday.', 'Sam will meet the client on Friday.'], answer: 'The woman will write a proposal by Thursday.' },
            ],
          },
        ],
      },
    ],
  },
];

export function findLevelCheck(code) {
  return LEVEL_CHECKS.find((item) => item.code === code) || null;
}
