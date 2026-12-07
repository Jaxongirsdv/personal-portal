// «Рабочий центр» в портале: задачи, материалы и тренажёры. Его экран живёт на сервере
// этого компьютера (/center/) и открывается во фрейме — со своими стилями, не задевая портал.
// Материалы центра личные и лежат вне портала, поэтому раздел появляется, только если сервер их нашёл.
import './section.css';

export async function createCenterSection() {
  let available = false;
  try {
    const response = await fetch('/api/center/status', { cache: 'no-store' });
    available = response.ok && (await response.json()).available === true;
  } catch { /* сервера нет — нет и раздела */ }
  if (!available) return null;

  const frame = document.createElement('iframe');
  frame.className = 'center-frame';
  frame.title = 'Рабочий центр';
  return {
    id: 'center',
    icon: '🗂️',
    label: 'Рабочий центр',
    render: () => '',
    mount(container) {
      // Центру нужна вся ширина: у него своя сетка карточек
      container.closest('.main')?.classList.add('main--center');
      if (!frame.getAttribute('src')) frame.src = '/center/';
      container.append(frame);
    },
  };
}
