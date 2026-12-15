// Здесь легко поменять списки и поля, не трогая остальной код.
window.APP_CONFIG = {
  companyName: 'Торговая команда',

  // Модели холодильников для Visibility (попадают в «Тип запрашиваемого оборудования»)
  fridgeModels: [
    { id: 'm1', name: 'Baby Cooler 2020', icon: '🧊', img: 'img/fridge-1.webp' },
    { id: 'm2', name: 'Branded Small', icon: '🥤', img: 'img/fridge-2.webp' },
    { id: 'm3', name: 'Branded Medium', icon: '❄️', img: 'img/fridge-3.webp' },
  ],

  // Модели холодильников для Visibility в разделе Musketeer team.
  // Чтобы добавить фото: положите файл в public/img и допишите img: 'img/имя.webp'
  musketeerFridgeModels: [
    { id: 'm1', name: 'Baby Cooler 2020', icon: '🧊', img: 'img/fridge-1.webp' },
    { id: 'm2', name: 'Branded Small', icon: '🥤', img: 'img/fridge-2.webp' },
    { id: 'm3', name: 'Branded Medium', icon: '❄️', img: 'img/fridge-3.webp' },
    { id: 'k1', name: '360 Branded Cooler Small', icon: '🧊', img: 'img/musk-360-small.webp' },
    { id: 'k2', name: '360 Branded Cooler Medium', icon: '❄️', img: 'img/musk-360-medium.webp' },
    { id: 'k3', name: 'Shelf Cooler', icon: '🥤', img: 'img/musk-shelf.webp' },
    { id: 'k4', name: 'BBC', icon: '🧊', img: 'img/musk-bbc.webp' },
    { id: 'k5', name: 'Vertical BBC', icon: '🗄️', img: 'img/musk-vertical-bbc.webp' },
    { id: 'k6', name: 'Big Gastro Cooler', icon: '🧊', img: 'img/musk-big-gastro.webp' },
  ],

  // Go to Point: запросы со скидками (сумма скидок показывается внизу)
  goToPointOffers: [
    { id: 'key3', name: 'KEY3', discount: 2, img: 'img/gtp-key3.webp', confirm: 'Утвердить добавление KEY3 со скидкой −2%?' },
    { id: 'fridge', name: 'Запрос на установку холодильника', discount: 2, img: 'img/musk-big-gastro.webp' },
    { id: 'posm', name: 'Запрос на установку POSM', discount: 2, img: 'img/icon-posm.png' },
    { id: 'combo', name: 'Запрос на комбо предложение или коктейли', discount: 4, img: 'img/gtp-combo.webp' },
  ],

  // Вопросы «что в наличии» при проверке точки (id должны совпадать с PRESENCE в lib/outlets.js)
  checkPresence: [
    { id: 'key3', name: 'KEY3' },
    { id: 'fridge', name: 'Холодильник на месте' },
    { id: 'cocktail', name: 'Коктейль' },
    { id: 'combo', name: 'Комбо на месте' },
    { id: 'posm', name: 'POSM на месте' },
  ],

  // Поля анкеты Visibility. Они заполняют Excel-шаблон «Запрос на получение POS оборудования».
  // Названия полей должны совпадать с VISIBILITY_CELLS в server.js.
  visibilityFields: [
    { key: 'Ф.И.О.', type: 'text', required: true, prefill: 'userName' },
    { key: 'Название точки', type: 'text', required: true, placeholder: 'Например, LEMONFIT MIROBAD' },
    { key: 'Юридическое название', type: 'text', required: true, placeholder: 'ИП или ООО' },
    { key: 'Район', type: 'text', required: true, placeholder: 'Район, адрес' },
    { key: 'Торговый агент или страйкер', type: 'text' },
    { key: 'Условия размещения', type: 'text', value: 'Согласно стандартам компании Red Bull' },
  ],

  // Анкета «Забрать холодильник» (бланк «Запрос на СНЯТИЕ POS оборудования»)
  removalFields: [
    { key: 'Ф.И.О.', type: 'text', required: true, prefill: 'userName' },
    { key: 'Название точки', type: 'text', required: true, placeholder: 'Например, SPLETNI BAR' },
    { key: 'Юридическое название', type: 'text', required: true, placeholder: 'ИП, ООО или MCHJ' },
    { key: 'Район', type: 'text', required: true, placeholder: 'Район, адрес' },
    { key: 'Торговый агент или страйкер', type: 'text' },
    { key: 'Условия размещения', type: 'text', value: 'Согласно стандартам компании Red Bull' },
    { key: 'Причина снятия', type: 'textarea', placeholder: 'Например, точка закрылась' },
  ],

  // Материалы POSM
  posmMaterials: [
    { id: 'p1', name: 'Multiserving Tool', icon: '🍾', img: 'img/posm-multiserving-tool.webp', cover: true,
      // Перед анкетой выбирается оборудование и количество
      equipment: [
        { id: 'e1', name: 'Icebreaker', icon: '🧊', img: 'img/equip-icebreaker.webp' },
        { id: 'e2', name: 'V6', icon: '🧊', img: 'img/equip-v6.webp' },
        { id: 'e3', name: 'LED Bucket', icon: '🧊', img: 'img/equip-led-bucket.webp' },
        { id: 'e4', name: 'The Boat', icon: '🧊', img: 'img/equip-the-boat.webp' },
      ] },
    { id: 'p2', name: 'Consumption Activation Platform', icon: '📱', img: 'img/posm-consumption-activation-platform.webp', cover: true,
      equipment: [
        { id: 'c1', name: 'Table Stand (Metal)', icon: '🪧', img: 'img/equip-table-stand-metal.webp' },
        { id: 'c2', name: 'Table Stand (Menu Card Holder Concrete)', icon: '🪧', img: 'img/equip-table-stand-concrete.webp' },
        { id: 'c3', name: 'Flip Flap', icon: '🪧', img: 'img/equip-flip-flap.webp' },
        { id: 'c4', name: 'Blackboard Style', icon: '🪧', img: 'img/equip-blackboard-style.webp' },
        { id: 'c5', name: 'Acrylic Table Stand', icon: '🪧', img: 'img/equip-acrylic-table-stand.webp' },
        { id: 'c6', name: 'A3 Illuminated Poster Frame', icon: '🖼️', img: 'img/equip-a3-illuminated-frame.webp' },
      ] },
    { id: 'p3', name: 'Digital Poster', icon: '🖼️', img: 'img/posm-digital-poster.webp', cover: true },
    { id: 'p4', name: 'Off Premise POS', icon: '🧊', img: 'img/posm-off-premise-pos.webp', cover: true },
    { id: 'p5', name: 'Visibility Items', icon: '✨', img: 'img/posm-visibility-items.webp', cover: true },
    { id: 'p6', name: 'Functional Hardware', icon: '🥤', img: 'img/posm-functional-hardware.webp', cover: true },
  ],

  // Поля анкеты POSM
  posmFields: [
    { key: 'Торговая точка', type: 'text', required: true, placeholder: 'Название магазина' },
    { key: 'Адрес', type: 'text', required: true, placeholder: 'Город, улица, дом' },
    { key: 'Количество', type: 'number', required: true, placeholder: 'шт.' },
    { key: 'Комментарий', type: 'textarea' },
  ],
  // Оборудование для бронирования в Event (stock — сколько всего есть)
  eventEquipment: [
    { id: 'e1', name: 'Paper cup', stock: 30000 },
    { id: 'e2', name: 'Разделительные стойки', stock: 12 },
    { id: 'e3', name: 'Mega cooler 2', stock: 8 },
    { id: 'e4', name: 'DJ desk', stock: 5 },
    { id: 'e5', name: 'DJ desk XL', stock: 2 },
    { id: 'e6', name: 'Small fire bar 2', stock: 1 },
    { id: 'e7', name: 'Small fire bar 1', stock: 1 },
    { id: 'e8', name: 'Live music bar', stock: 1, isNew: true },
    { id: 'e9', name: 'Back bar unit', stock: 1 },
    { id: 'e10', name: 'Peach station', stock: 3 },
    { id: 'e11', name: 'Metal table', stock: 25 },
    { id: 'e12', name: 'The rack', stock: 3 },
    { id: 'e13', name: 'The event rack', stock: 6 },
    { id: 'e14', name: 'Dipo stand', stock: 4 },
    { id: 'e15', name: 'Baby cooler 2020', stock: 15 },
    { id: 'e16', name: 'Branded cooler medium', stock: 15 },
    { id: 'e17', name: 'DJ cooler', stock: 2 },
    { id: 'e18', name: 'Can cooler', stock: 8 },
    { id: 'e19', name: 'BIG Neon LOGO ONP', stock: 1 },
    { id: 'e20', name: 'Bar mat big', stock: 10 },
    { id: 'e21', name: 'DIPO S5', stock: 3 },
    { id: 'e22', name: 'DIPO S4', stock: 10 },
    { id: 'e23', name: 'Удлинители', stock: 12 },
    { id: 'e24', name: 'Звук комплект', stock: 1 },
    { id: 'e25', name: 'Pioneer DJ 3000', stock: 1 },
    { id: 'e26', name: 'Катушка', stock: 1 },
    { id: 'e27', name: 'Wavebreaker bar', stock: 1 },
    { id: 'e28', name: 'ICE TANK', stock: 2 },
    { id: 'e29', name: 'LED Neon Sign', stock: 6 },
    { id: 'e30', name: 'Event parasol blue 3x4', stock: 10 },
    { id: 'e31', name: 'WIG WAM', stock: 2 },
  ],

  eventBookFields: [
    { key: 'Название мероприятия', type: 'text', required: true, placeholder: 'Например, City Fest 2027' },
    { key: 'Дата начала', type: 'date', required: true },
    { key: 'Дата окончания', type: 'date', required: true },
    { key: 'Место проведения', type: 'text', required: true, placeholder: 'Город, площадка, адрес' },
    { key: 'Количество гостей', type: 'number', placeholder: 'примерно' },
    { key: 'Организатор и контакт', type: 'text', required: true, placeholder: 'Имя, телефон' },
    { key: 'Комментарий', type: 'textarea' },
  ],
};
