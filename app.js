'use strict';

/* Ever saddle - итерация 5: реальные данные канала.
   Прочерк (поля нет в JSON) - строка скрыта в карточке и не матчится фильтрами.
   В Телеграме - нативная BackButton и CloudStorage,
   в обычном браузере - свои элементы управления и localStorage. */

const TG = (window.Telegram && window.Telegram.WebApp) || null;
const DM_URL = 'https://t.me/zabudte_menya';
const BOT_URL = 'https://t.me/ever_saddle_bot'; // ?startapp=<id> открывает мини-апп сразу на карточке
const isTelegram = !!(TG && TG.platform && TG.platform !== 'unknown');

const fmtPrice = new Intl.NumberFormat('ru-RU');
let saddles = [];

const HEART_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';

const SHARE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

function plural(n) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'седло';
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'седла';
  return 'сёдел';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ---------- Избранное ---------- */

let favorites = new Set();
let favoritesMode = false;

const storage = {
  load() {
    if (isTelegram) {
      if (!TG.CloudStorage || !TG.CloudStorage.getItem) return Promise.resolve([]);
      return new Promise(resolve => {
        try {
          TG.CloudStorage.getItem('favorites', (err, value) => {
            resolve(err || !value ? [] : value.split(',').filter(Boolean));
          });
        } catch (e) { resolve([]); }
      });
    }
    const v = localStorage.getItem('favorites');
    return Promise.resolve(v ? v.split(',').filter(Boolean) : []);
  },
  save() {
    const data = [...favorites].join(',');
    try {
      if (isTelegram) TG.CloudStorage?.setItem('favorites', data, () => {});
      else localStorage.setItem('favorites', data);
    } catch (e) { console.warn('Избранное не сохранено', e); }
  }
};

/* Общее хранилище настроек (брейншторм 04.11): Телеграм - CloudStorage, браузер - localStorage.
   Избранное читает своим объектом storage выше - не трогаем */
function kvGet(key) {
  if (isTelegram) {
    if (!TG.CloudStorage || !TG.CloudStorage.getItem) return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        TG.CloudStorage.getItem(key, (err, value) => resolve(err ? null : (value ?? null)));
      } catch (e) { resolve(null); }
    });
  }
  try { return Promise.resolve(localStorage.getItem(key)); } catch (e) { return Promise.resolve(null); }
}

function kvSet(key, value) {
  try {
    if (isTelegram) TG.CloudStorage?.setItem(key, value, () => {});
    else localStorage.setItem(key, value);
  } catch (e) { console.warn('Не сохранено: ' + key, e); }
}

function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  storage.save();
  haptic('tap');
  toast(favorites.has(id) ? 'Добавлено в избранное' : 'Убрано из избранного');
  renderHeaderFav();
  const cardBtn = document.getElementById('favCardBtn');
  if (!cardBtn.hidden && cardBtn.dataset.id === id) syncFavBtn(cardBtn, id); // открыта карточка
  else renderCatalog();
}

/* Семантичная хаптика (официальные рекомендации Telegram): 'tap' - нажатие
   (impactOccurred, на старых клиентах - selectionChanged), без аргумента -
   смена выбора в пикерах (чипы, сортировка) */
function haptic(kind) {
  if (!isTelegram || !TG.HapticFeedback) return;
  if (kind === 'tap' && TG.HapticFeedback.impactOccurred) TG.HapticFeedback.impactOccurred('light');
  else TG.HapticFeedback.selectionChanged();
}

/* Toast (итерация 25): короткое подтверждение внизу экрана, исчезает само.
   role="status" - чтобы экранные дикторы читали подтверждения (паттерн MD3/ARIA) */
let toastTimer = null;
function toast(text) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function renderHeaderFav() {
  const btn = document.getElementById('favToggle');
  btn.setAttribute('aria-pressed', favoritesMode ? 'true' : 'false');
  btn.classList.toggle('is-on', favoritesMode);
  const badge = document.getElementById('favBadge');
  badge.textContent = favorites.size;
  badge.hidden = favorites.size === 0;
}

function syncFavBtn(btn, id) {
  const on = favorites.has(id);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', on ? 'Убрать из избранного' : 'Добавить в избранное');
  btn.classList.toggle('is-on', on);
}

/* ---------- Фильтры ---------- */

const filters = {
  type: new Set(),
  sizeRider: new Set(),
  color: new Set(),
  priceFrom: null,
  priceTo: null,
  inStock: false
};

// Материал убран по просьбе Анны (передана Павлом 09.11): почти все сёдла кожаные, покупателю не важно
const GROUPS = [
  { key: 'type', label: 'Тип', field: 'type' },
  { key: 'sizeRider', label: 'Размер всаднику', field: 'sizeRider' },
  { key: 'color', label: 'Цвет', field: 'color' }
];

function chipValues(s, field) {
  if (field === 'sizeRider') {
    return (s.sizeRiderValues || (s.sizeRider !== undefined ? [s.sizeRider] : [])).map(String);
  }
  if (field === 'color') {
    // двухцветное (черно-коричневое) матчится и с «черное», и с «коричневое»
    return (s.colorValues || (s.color !== undefined ? [s.color] : [])).map(String);
  }
  const v = s[field];
  return (v === undefined || v === null || v === '') ? [] : [String(v)];
}

function displayKey(v, field) {
  return field === 'sizeRider' ? v.replace('.', ',') : v;
}

/* f - состояние фильтров (по умолчанию текущее); сохраненный поиск матчит своей копией */
function matchesExcept(s, skipKey, f) {
  f = f || filters;
  for (const g of GROUPS) {
    if (g.key === skipKey) continue;
    if (f[g.key].size) {
      const vals = chipValues(s, g.field); // пусто = поле-прочерк, не матчится ни с чем
      if (!vals.some(v => f[g.key].has(v))) return false;
    }
  }
  if (f.inStock && (s.status === 'sold' || s.status === 'reserved')) return false; // прочерк статуса = не продано = в наличии; забронированное тоже недоступно
  if (f.priceFrom !== null || f.priceTo !== null) {
    if (s.price === undefined) return false;
    if (f.priceFrom !== null && s.price < f.priceFrom) return false;
    if (f.priceTo !== null && s.price > f.priceTo) return false;
  }
  return true;
}

function visibleSaddles() {
  return saddles.filter(s => matchesExcept(s, null));
}

function countFor(groupKey, value) {
  const g = GROUPS.find(x => x.key === groupKey);
  return saddles.filter(s => matchesExcept(s, groupKey) && chipValues(s, g.field).includes(value)).length;
}

function activeFilterCount() {
  let n = GROUPS.reduce((sum, g) => sum + filters[g.key].size, 0);
  if (filters.priceFrom !== null || filters.priceTo !== null) n++;
  if (filters.inStock) n++;
  return n;
}

/* ---------- Сохранение фильтров между визитами (брейншторм 04.11, п.4) ----------
   Телеграм - CloudStorage, браузер - localStorage. Чипы, исчезнувшие из каталога,
   отбрасываются при восстановлении - иначе невидимый фильтр прячет сёдла, и снять
   его из шторки нельзя. */

let savedFilters = null; // JSON прошлого визита; применяется один раз после загрузки каталога

function filtersToJSON(f) {
  const data = {};
  GROUPS.forEach(g => { data[g.key] = [...f[g.key]]; });
  data.priceFrom = f.priceFrom;
  data.priceTo = f.priceTo;
  data.inStock = f.inStock;
  return data;
}

/* restrict=true - выкинуть значения чипов, которых нет в текущем каталоге */
function filtersFromJSON(data, restrict) {
  const out = {};
  GROUPS.forEach(g => {
    const vals = Array.isArray(data[g.key]) ? data[g.key].map(String) : [];
    if (restrict) {
      const allowed = new Set(groupOptions(g.field));
      out[g.key] = new Set(vals.filter(v => allowed.has(v)));
    } else out[g.key] = new Set(vals);
  });
  const num = v => (typeof v === 'number' && isFinite(v) && v >= 0) ? v : null;
  out.priceFrom = num(data.priceFrom);
  out.priceTo = num(data.priceTo);
  out.inStock = !!data.inStock;
  return out;
}

function saveFilters() {
  kvSet('filters', JSON.stringify(filtersToJSON(filters)));
}

function applySavedFilters(data) {
  if (!data) return;
  Object.assign(filters, filtersFromJSON(data, true));
}

/* ---------- Шторка фильтров ---------- */

function groupOptions(field) {
  const counts = new Map();
  saddles.forEach(s => {
    chipValues(s, field).forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
  });
  let keys = [...counts.keys()];
  if (field === 'sizeRider') keys.sort((a, b) => Number(a) - Number(b));
  else keys.sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, 'ru'));
  return keys;
}

/* buildSheet вызывается после загрузки каталога (чипы строятся из данных) и может
   повториться при «Попробовать еще раз» - слушатели статичных элементов вешаем один раз */
let sheetWired = false;
function buildSheet() {
  const root = document.getElementById('filterGroups');
  let html = '';
  for (const g of GROUPS) {
    const opts = groupOptions(g.field);
    if (opts.length === 0) continue; // группа без единого значения (все прочерки) не показывается
    html += '<div class="group-label">' + esc(g.label) + '</div><div class="chips">';
    for (const v of opts) {
      html += '<button type="button" class="chip" data-group="' + g.key + '" data-value="' + esc(v) + '">' +
        esc(displayKey(v, g.field)) + ' <small></small></button>';
    }
    html += '</div>';
    // вход в мини-гайд - рядом с выбором своего размера (инсайт 16, п.1)
    if (g.key === 'sizeRider') {
      html += '<button type="button" class="guide-link" id="guideBtn">Как понять свой размер?</button>';
    }
  }
  html +=
    '<div class="group-label">Цена, руб</div>' +
    '<div class="price-row">' +
      '<input type="number" inputmode="numeric" min="0" placeholder="от" id="priceFrom" aria-label="Цена от">' +
      '<span>-</span>' +
      '<input type="number" inputmode="numeric" min="0" placeholder="до" id="priceTo" aria-label="Цена до">' +
    '</div>' +
    '<div class="switch-row">' +
      '<span class="switch-label">Только в наличии</span>' +
      '<label class="switch">' +
        '<input type="checkbox" id="inStock">' +
        '<span class="knob"></span>' +
      '</label>' +
    '</div>' +
    // чек-лист покупки - рядом с гайдом по размеру (брейншторм 04.11, п.7)
    '<button type="button" class="guide-link" id="checklistBtn">Как купить б/у седло?</button>' +
    // сохраненный поиск - снапшот выдачи и «N новых» (брейншторм 04.11, п.6), содержимое рисует renderSavedSearch
    '<div class="saved-search" id="savedSearchBox"></div>';
  root.innerHTML = html;

  if (!sheetWired) {
    sheetWired = true;
    root.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const set = filters[chip.dataset.group];
      const v = chip.dataset.value;
      if (set.has(v)) set.delete(v); else set.add(v);
      haptic(); // смена выбора - selectionChanged (официальная семантика)
      refreshAfterFilterChange();
    });
    document.getElementById('applyBtn').addEventListener('click', closeSheets);
    document.getElementById('resetBtn').addEventListener('click', resetFilters);
    document.getElementById('filterBtn').addEventListener('click', openSheet);
    document.getElementById('sheetOverlay').addEventListener('click', closeSheets);
  }
  // Общий обработчик полей цены: обрезаем ввод длиннее 7 цифр (maxlength на type=number не работает)
  const onPriceInput = (e) => {
    if (e.target.value.length > 7) e.target.value = e.target.value.slice(0, 7);
    filters[e.target.id === 'priceFrom' ? 'priceFrom' : 'priceTo'] =
      e.target.value === '' ? null : Number(e.target.value);
    refreshAfterFilterChange();
  };
  // эти элементы пересоздаются вместе с innerHTML - слушатели нужны при каждой сборке
  document.getElementById('priceFrom').addEventListener('input', onPriceInput);
  document.getElementById('priceTo').addEventListener('input', onPriceInput);
  document.getElementById('inStock').addEventListener('change', (e) => {
    filters.inStock = e.target.checked;
    refreshAfterFilterChange();
  });
  // кнопки может не быть: при пустом каталоге группа «Размер всаднику» не собирается
  const guideBtn = document.getElementById('guideBtn');
  if (guideBtn) guideBtn.addEventListener('click', () => {
    closeSheets();
    document.getElementById('sheetOverlay').classList.add('open');
    document.getElementById('guideSheet').classList.add('open');
  });
  // чек-лист «Как купить б/у седло» (брейншторм 04.11, п.7); кнопка пересоздается с innerHTML - слушатель каждый раз
  const checklistBtn = document.getElementById('checklistBtn');
  if (checklistBtn) checklistBtn.addEventListener('click', () => {
    closeSheets();
    document.getElementById('sheetOverlay').classList.add('open');
    document.getElementById('checklistSheet').classList.add('open');
  });
  // восстановленные фильтры показываем в полях шторки (брейншторм 04.11, п.4)
  syncFilterInputs();
}

/* Поля цены и тумблер наличия - из объекта filters в DOM шторки */
function syncFilterInputs() {
  document.getElementById('priceFrom').value = filters.priceFrom === null ? '' : String(filters.priceFrom);
  document.getElementById('priceTo').value = filters.priceTo === null ? '' : String(filters.priceTo);
  document.getElementById('inStock').checked = filters.inStock;
}

function updateSheet() {
  document.querySelectorAll('#filterGroups .chip').forEach(chip => {
    const on = filters[chip.dataset.group].has(chip.dataset.value);
    chip.classList.toggle('on', on);
    chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    chip.querySelector('small').textContent = countFor(chip.dataset.group, chip.dataset.value);
  });
}

function openSheet() {
  updateSheet();
  refreshApplyBtn();
  renderSavedSearch();
  document.getElementById('sheetOverlay').classList.add('open');
  document.getElementById('filterSheet').classList.add('open');
}

function refreshApplyBtn() {
  const n = favoritesMode ? favoritesList().length : visibleSaddles().length;
  document.getElementById('applyBtn').textContent = 'Показать ' + n + ' ' + plural(n);
}

function refreshAfterFilterChange() {
  updateSheet();
  refreshApplyBtn();
  renderCatalog();
  saveFilters(); // фильтры переживают перезапуск (брейншторм 04.11, п.4)
}

/* Полный сброс фильтров: кнопка в шторке и пустая выдача каталога (паттерн
   no-results из Baymard: пустое состояние - развилка, а не тупик) */
function resetFilters() {
  GROUPS.forEach(g => filters[g.key].clear());
  filters.priceFrom = filters.priceTo = null;
  filters.inStock = false;
  document.getElementById('priceFrom').value = '';
  document.getElementById('priceTo').value = '';
  document.getElementById('inStock').checked = false;
  refreshAfterFilterChange();
}

/* ---------- Сохраненный поиск (брейншторм 04.11, п.6) ----------
   Один поиск: снапшот выдачи по текущим фильтрам + сами фильтры. При следующем визите
   считаем, сколько подходящих сёдел появилось сверх снапшота («пришло N сёдел»),
   тост на старте + статус в шторке фильтров. */

let savedSearch = null; // { filters: <форма filters с Set>, ids: [...], date: 'дд.мм.гггг' }

function todayLabel() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return dd + '.' + mm + '.' + d.getFullYear();
}

function saveCurrentSearch() {
  // копия фильтров через JSON: Set-ы не должны быть общими с filters, иначе правки
  // каталога фильтров после сохранения молча меняли бы сохраненный поиск
  savedSearch = {
    filters: filtersFromJSON(filtersToJSON(filters), false),
    ids: visibleSaddles().map(s => s.id),
    date: todayLabel()
  };
  kvSet('savedSearch', JSON.stringify({
    filters: filtersToJSON(savedSearch.filters),
    ids: savedSearch.ids,
    date: savedSearch.date
  }));
}

async function loadSavedSearch() {
  const raw = await kvGet('savedSearch');
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.ids)) return null;
    return {
      filters: filtersFromJSON(data.filters || {}, false),
      ids: data.ids,
      date: String(data.date || '')
    };
  } catch (e) { return null; }
}

function removeSavedSearch() {
  savedSearch = null;
  kvSet('savedSearch', ''); // пустая строка = записи нет (loadSavedSearch вернет null)
}

function savedSearchNewCount() {
  if (!savedSearch) return 0;
  const ids = new Set(savedSearch.ids);
  return saddles.filter(s => !ids.has(s.id) && matchesExcept(s, null, savedSearch.filters)).length;
}

/* Содержимое блока в шторке фильтров; кнопки пересоздаются - слушатели при каждом рендере */
function renderSavedSearch() {
  const box = document.getElementById('savedSearchBox');
  if (!box) return;
  if (!savedSearch) {
    box.innerHTML = '<button type="button" class="ss-save" id="ssSave">Сохранить текущий поиск</button>';
  } else {
    const n = savedSearchNewCount();
    box.innerHTML =
      '<div class="ss-info">Поиск от ' + esc(savedSearch.date) + ' - ' +
        (n > 0 ? 'пришло ' + n + ' ' + plural(n) : 'новых нет') + '</div>' +
      '<div class="ss-actions">' +
        '<button type="button" class="ss-btn" id="ssShow">Показать</button>' +
        '<button type="button" class="ss-btn" id="ssUpdate">Обновить</button>' +
        '<button type="button" class="ss-remove" id="ssRemove" aria-label="Убрать сохраненный поиск">' + CLOSE_SVG + '</button>' +
      '</div>';
  }
  const onSave = () => {
    saveCurrentSearch();
    renderSavedSearch();
    toast('Поиск сохранен');
  };
  const save = document.getElementById('ssSave');
  if (save) save.addEventListener('click', onSave);
  const update = document.getElementById('ssUpdate');
  if (update) update.addEventListener('click', onSave);
  const show = document.getElementById('ssShow');
  if (show) show.addEventListener('click', () => {
    // применить сохраненные фильтры (чипы вне каталога отбрасываем, как при старте)
    Object.assign(filters, filtersFromJSON(filtersToJSON(savedSearch.filters), true));
    syncFilterInputs();
    refreshAfterFilterChange();
    closeSheets();
  });
  const remove = document.getElementById('ssRemove');
  if (remove) remove.addEventListener('click', () => {
    removeSavedSearch();
    renderSavedSearch();
    toast('Сохраненный поиск убран');
  });
}

/* Тост о новых сёлах по сохраненному поиссу - только когда стартовый вход в каталог */
function notifySavedSearch() {
  const n = savedSearchNewCount();
  if (n > 0) setTimeout(() => toast('По сохраненному поиссу пришло ' + n + ' ' + plural(n)), 600);
}

/* ---------- Сортировка каталога (идеи Ани №3 и №5) ---------- */

const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="check" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const SORTS = [
  { key: 'new', label: 'Новые' },   // по умолчанию: свежие посты сверху, как раньше
  { key: 'old', label: 'Старые' },
  { key: 'priceAsc', label: 'Дешевле' },
  { key: 'priceDesc', label: 'Дороже' }
];
let sortMode = 'new';

function soldLast(a, b) {
  // проданные - всегда в конце, между собой только от новых к старым (решение Павла, 26.10);
  // активная сортировка применяется только к непроданным
  const aSold = a.status === 'sold', bSold = b.status === 'sold';
  if (aSold && bSold) return b.post - a.post;
  if (aSold) return 1;
  if (bSold) return -1;
  return 0;
}

const SORT_COMPARE = {
  new: (a, b) => soldLast(a, b) || b.post - a.post,
  old: (a, b) => soldLast(a, b) || a.post - b.post,
  // без цены (среди непроданных) - в конец ценового порядка;
  // пост - запасной критерий при равных ценах
  priceAsc: (a, b) => soldLast(a, b) || (a.price ?? Infinity) - (b.price ?? Infinity) || b.post - a.post,
  priceDesc: (a, b) => soldLast(a, b) || (b.price ?? -Infinity) - (a.price ?? -Infinity) || b.post - a.post
};

function sortList(list) {
  return [...list].sort(SORT_COMPARE[sortMode]);
}

function buildSortSheet() {
  document.getElementById('sortOptions').innerHTML = SORTS.map(o =>
    '<button type="button" class="sort-row" data-sort="' + o.key + '">' + esc(o.label) + CHECK_SVG + '</button>'
  ).join('');
  document.getElementById('sortOptions').addEventListener('click', (e) => {
    const row = e.target.closest('.sort-row');
    if (!row) return;
    sortMode = row.dataset.sort;
    haptic();
    closeSheets();
    updateSortBtn();
    renderCatalog();
  });
  document.getElementById('sortBtn').addEventListener('click', openSortSheet);
}

function updateSortBtn() {
  document.getElementById('sortLabel').textContent = SORTS.find(o => o.key === sortMode).label;
  document.getElementById('sortBtn').classList.toggle('is-on', sortMode !== 'new');
}

function openSortSheet() {
  document.querySelectorAll('#sortOptions .sort-row').forEach(row =>
    row.classList.toggle('on', row.dataset.sort === sortMode));
  document.getElementById('sheetOverlay').classList.add('open');
  document.getElementById('sortSheet').classList.add('open');
}

function closeSheets() {
  document.getElementById('sheetOverlay').classList.remove('open');
  document.getElementById('filterSheet').classList.remove('open');
  document.getElementById('sortSheet').classList.remove('open');
  document.getElementById('requestSheet').classList.remove('open');
  document.getElementById('guideSheet').classList.remove('open');
  document.getElementById('checklistSheet').classList.remove('open');
  document.getElementById('homeSheet').classList.remove('open');
}

/* ---------- Заявки: выездная примерка и приём седла (итерация 22) ---------- */

/* Механизм без бэкенда: форма собирает текст -> t.me/zabudte_menya?text=<текст>,
   клиент жмет Send, фото пришлет следующим сообщением (в ссылку вложения не положить).
   Справочники - те же, что в таблице каталога (tools/catalog.py, DICTIONARIES). */
const REQUEST_DICTIONARIES = {
  type: ['выездковое', 'конкурное', 'конкурное/троеборное', 'универсальное'],
  color: ['черное', 'коричневое', 'двухцветное'],
  condition: ['новое', 'состояние нового', 'идеальное', 'отличное', 'хорошее', 'рабочее']
};

const REQUESTS = {
  sell: {
    title: 'Сдать седло на реализацию',
    sub: 'Заполните форму - заявка уйдет Анне в личные сообщения',
    photoNote: 'После отправки заявки пришлите, пожалуйста, фото седла в этот же чат - по ним проще оценить седло',
    submitLabel: 'Отправить заявку',
    outHeader: 'Заявка на прием седла на реализацию',
    outPhoto: 'Фото седла пришлю следующим сообщением.',
    fields: [
      { key: 'type', type: 'chips', label: 'Тип', out: 'Тип', options: REQUEST_DICTIONARIES.type, required: true },
      { key: 'brand', type: 'text', label: 'Бренд', out: 'Бренд', placeholder: 'Например, Stuebben или Kentaur', required: true },
      { key: 'model', type: 'text', label: 'Модель', out: 'Модель', placeholder: 'Если знаете' },
      { key: 'sizeRider', type: 'text', label: 'Размер всаднику', out: 'Размер всаднику', placeholder: 'Например, 17,5' },
      { key: 'sizeHorse', type: 'text', label: 'Размер лошади', out: 'Размер лошади', placeholder: 'Если знаете' },
      { key: 'color', type: 'chips', label: 'Цвет', out: 'Цвет', options: REQUEST_DICTIONARIES.color },
      { key: 'condition', type: 'chips', label: 'Состояние', out: 'Состояние', options: REQUEST_DICTIONARIES.condition },
      { key: 'price', type: 'text', label: 'Желаемая цена, руб', out: 'Желаемая цена', placeholder: 'Например, 50000', inputmode: 'numeric', format: 'price', required: true },
      { key: 'comment', type: 'textarea', label: 'Комментарий', out: 'Комментарий', placeholder: 'Что еще важно знать о седле' }
    ]
  },
  fitting: {
    title: 'Заказать выездную примерку',
    sub: 'Заполните форму - заявка уйдет Анне в личные сообщения, дату и время договоритесь в чате',
    photoNote: 'Фото спины лошади (сбоку и сверху) пришлите в этот же чат следующим сообщением - по ним подбирают размер седла',
    submitLabel: 'Отправить заявку',
    outHeader: 'Заявка на выездную примерку',
    outPhoto: 'Фото спины лошади пришлю следующим сообщением.',
    fields: [
      { key: 'saddles', type: 'textarea', label: 'Интересующие седла', out: 'Интересующие седла', placeholder: 'Артикул или название из каталога, например: EVER0098 - Конкурное седло GrandPrizo', required: true },
      { key: 'budget', type: 'text', label: 'Бюджет', out: 'Бюджет', placeholder: 'Например, до 250 000 руб' },
      { key: 'district', type: 'text', label: 'Район или адрес выезда', out: 'Район/адрес', placeholder: 'Москва или МО', required: true },
      { key: 'stable', type: 'text', label: 'Название конюшни', out: 'Конюшня', placeholder: 'Если знаете' },
      { key: 'name', type: 'text', label: 'Ваше имя', out: 'Имя', placeholder: 'Как к вам обращаться' },
      { key: 'horseBreed', type: 'text', label: 'Порода лошади', out: 'Порода лошади', placeholder: 'Если знаете' },
      { key: 'horseAge', type: 'text', label: 'Возраст лошади', out: 'Возраст лошади', placeholder: 'Например, 8 лет' },
      { key: 'riderSize', type: 'text', label: 'Размер по всаднику', out: 'Размер по всаднику', placeholder: 'Например, 17,5' },
      { key: 'riderHeight', type: 'text', label: 'Рост всадника', out: 'Рост всадника', placeholder: 'Например, 170 см' },
      { key: 'comment', type: 'textarea', label: 'Комментарий', out: 'Комментарий', placeholder: 'Что важно знать о лошади или примерке' }
    ]
  }
};

function buildRequestSheet() {
  document.getElementById('requestBtn').addEventListener('click', () => {
    document.getElementById('sheetOverlay').classList.add('open');
    document.getElementById('requestSheet').classList.add('open');
  });
  document.getElementById('requestOptions').addEventListener('click', (e) => {
    const row = e.target.closest('.req-row');
    if (!row) return;
    haptic();
    closeSheets();
    openRequest(row.dataset.request);
  });
}

const R_BACK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>';

function requestFieldHtml(f, prefill) {
  const star = f.required ? '<span class="r-star" aria-hidden="true"> *</span>' : '';
  const err = '<div class="r-err" hidden></div>';
  if (f.type === 'chips') {
    return '<div class="r-field" data-key="' + f.key + '">' +
      '<div class="r-label">' + esc(f.label) + star + '</div>' +
      '<div class="chips">' + f.options.map(v =>
        '<button type="button" class="chip" aria-pressed="false" data-value="' + esc(v) + '">' + esc(v) + '</button>'
      ).join('') + '</div>' + err + '</div>';
  }
  const id = 'rf-' + f.key;
  const val = esc(prefill[f.key] || '');
  if (f.type === 'textarea') {
    return '<div class="r-field" data-key="' + f.key + '">' +
      '<label class="r-label" for="' + id + '">' + esc(f.label) + star + '</label>' +
      '<textarea id="' + id + '" rows="3" placeholder="' + esc(f.placeholder || '') + '">' + val + '</textarea>' + err + '</div>';
  }
  return '<div class="r-field" data-key="' + f.key + '">' +
    '<label class="r-label" for="' + id + '">' + esc(f.label) + star + '</label>' +
    '<input id="' + id + '" type="text" inputmode="' + (f.inputmode || 'text') + '" placeholder="' + esc(f.placeholder || '') + '" value="' + val + '">' + err + '</div>';
}

function requestHtml(cfg, prefill) {
  return '<div class="r-inner">' +
    '<div class="r-head">' +
      (isTelegram ? '' : '<button type="button" class="back-btn" id="rBack">' + R_BACK_SVG + 'Назад</button>') +
    '</div>' +
    '<h2 class="r-title">' + esc(cfg.title) + '</h2>' +
    '<p class="r-sub">' + esc(cfg.sub) + '</p>' +
    '<p class="r-star-note">* - обязательные поля</p>' +
    cfg.fields.map(f => requestFieldHtml(f, prefill)).join('') +
    '<div class="r-photo">' + esc(cfg.photoNote) + '</div>' +
    '<button type="button" class="r-send" id="rSend">' + esc(cfg.submitLabel) + '</button>' +
  '</div>';
}

function clearFieldError(field) {
  field.classList.remove('r-invalid');
  const err = field.querySelector('.r-err');
  if (err) { err.hidden = true; err.textContent = ''; }
}

function notify(kind) {
  if (isTelegram && TG.HapticFeedback && TG.HapticFeedback.notificationOccurred) {
    TG.HapticFeedback.notificationOccurred(kind);
  }
}

/* Подтверждение закрытия аппа (Bot API 6.2): набранный в заявке текст не
   потеряется при случайном свайпе вниз или закрытии мини-аппа */
function setClosingConfirm(on) {
  if (!isTelegram) return;
  try {
    if (on && TG.enableClosingConfirmation) TG.enableClosingConfirmation();
    if (!on && TG.disableClosingConfirmation) TG.disableClosingConfirmation();
  } catch (e) { /* старые клиенты */ }
}

/* Вертикальные свайпы Телеграма (закрыть/свернуть) не должны перехватывать
   жесты просмотра фото: зум и панорамирование (Bot API 7.7) */
function setVerticalSwipes(on) {
  if (!isTelegram || !TG.isVersionAtLeast || !TG.isVersionAtLeast('7.7')) return;
  try {
    if (on && TG.enableVerticalSwipes) TG.enableVerticalSwipes();
    if (!on && TG.disableVerticalSwipes) TG.disableVerticalSwipes();
  } catch (e) { /* старые клиенты */ }
}

function collectRequestValues(root, cfg) {
  const values = {};
  cfg.fields.forEach(f => {
    const field = root.querySelector('.r-field[data-key="' + f.key + '"]');
    if (f.type === 'chips') {
      const on = field.querySelector('.chip.on');
      values[f.key] = on ? on.dataset.value : '';
    } else {
      values[f.key] = field.querySelector('input, textarea').value.trim();
    }
  });
  return values;
}

// Возвращает первое невалидное поле (null - все в порядке), ошибки рисует на месте
function validateRequest(root, cfg, values) {
  let firstBad = null;
  cfg.fields.forEach(f => {
    const field = root.querySelector('.r-field[data-key="' + f.key + '"]');
    const err = field.querySelector('.r-err');
    const v = values[f.key];
    let msg = '';
    if (f.required && !v) msg = f.type === 'chips' ? 'Выберите значение' : 'Заполните поле';
    else if (f.key === 'price' && v) {
      const n = Number(v);
      if (!n || n <= 0) msg = 'Укажите цену цифрами';
    }
    field.classList.toggle('r-invalid', !!msg);
    err.hidden = !msg;
    err.textContent = msg;
    if (msg && !firstBad) firstBad = field;
  });
  return firstBad;
}

function requestText(cfg, values) {
  const lines = [cfg.outHeader, ''];
  cfg.fields.forEach(f => {
    let v = (values[f.key] || '').trim();
    if (!v) return; // незаполненное поле в заявку не попадает
    if (f.format === 'price') v = fmtPrice.format(Number(v)) + ' руб';
    lines.push(f.out + ': ' + v);
  });
  return lines.concat(['', cfg.outPhoto, '', 'Из каталога Ever saddle']).join('\n');
}

// Общие обработчики контейнера живут один раз: форма переоткрывается через
// innerHTML, а слушатели на самом контейнере при каждом openRequest копились бы
// и чип переключался по два раза (вкл и тут же выкл)
function wireRequestStatics(root) {
  if (root.dataset.wired) return;
  root.dataset.wired = '1';
  // чипы - единичный выбор, повторный тап снимает выбор
  root.addEventListener('click', (e) => {
    const chip = e.target.closest('.r-field .chip');
    if (!chip) return;
    const field = chip.closest('.r-field');
    const wasOn = chip.classList.contains('on');
    field.querySelectorAll('.chip').forEach(c => {
      c.classList.remove('on');
      c.setAttribute('aria-pressed', 'false');
    });
    if (!wasOn) {
      chip.classList.add('on');
      chip.setAttribute('aria-pressed', 'true');
    }
    clearFieldError(field);
    haptic();
  });
  root.addEventListener('input', (e) => {
    const field = e.target.closest('.r-field');
    if (field) clearFieldError(field);
    // цена - только цифры, не длиннее 8 (как фильтр цены в шторке)
    if (field && field.dataset.key === 'price') {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8);
    }
  });
}

function wireRequest(root, cfg) {
  wireRequestStatics(root);
  const back = document.getElementById('rBack');
  if (back) back.addEventListener('click', closeRequest);
  document.getElementById('rSend').addEventListener('click', () => {
    const values = collectRequestValues(root, cfg);
    const firstBad = validateRequest(root, cfg, values);
    if (firstBad) {
      notify('error');
      firstBad.scrollIntoView({ block: 'center' });
      return;
    }
    const url = DM_URL + '?text=' + encodeURIComponent(requestText(cfg, values));
    if (isTelegram) TG.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
    notify('success');
    closeRequest();
  });
}

function isRequestOpen() {
  return document.getElementById('requestView').classList.contains('open');
}

function openRequest(kind, prefill) {
  const cfg = REQUESTS[kind];
  if (!cfg) return;
  const root = document.getElementById('requestView');
  root.innerHTML = requestHtml(cfg, prefill || {});
  root.scrollTop = 0;
  root.classList.add('open');
  document.body.classList.add('no-scroll');
  wireRequest(root, cfg);
  setClosingConfirm(true); // защита набранного текста от случайного закрытия
  showBackButton(closeRequest);
  haptic('tap');
}

function closeRequest() {
  const root = document.getElementById('requestView');
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('no-scroll');
  setClosingConfirm(false); // форма закрыта - можно закрывать апп без диалога
  if (document.querySelector('.saddle-view')) setupTelegramButtons(); // карточка под формой
  else hideBackButton();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isRequestOpen()) closeRequest();
});

/* ---------- Полноэкранный просмотр фото (идея Ани №6) ---------- */

const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

let viewerState = null; // { photos, index, scale, tx, ty, pinch, pan, lastTap }

function isViewerOpen() {
  return document.getElementById('photoViewer').classList.contains('open');
}

function transformSlide(img, scale, tx, ty) {
  img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
}

// Зум вокруг точки экрана (px, py): точка фото под пальцами/курсором остается на месте.
// from* - состояние «до» (у pinch это база жеста, чтобы не дрейфовать от дрожания midpoint)
function zoomAround(img, fromScale, fromTx, fromTy, toScale, px, py) {
  const st = viewerState;
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const wx = (px - cx - fromTx) / fromScale;
  const wy = (py - cy - fromTy) / fromScale;
  toScale = Math.min(4, Math.max(1, toScale));
  const maxX = (toScale - 1) * window.innerWidth / 2;
  const maxY = (toScale - 1) * window.innerHeight / 2;
  st.scale = toScale;
  st.tx = Math.min(maxX, Math.max(-maxX, px - cx - wx * toScale));
  st.ty = Math.min(maxY, Math.max(-maxY, py - cy - wy * toScale));
  transformSlide(img, st.scale, st.tx, st.ty);
}

function viewerImg() {
  return document.querySelectorAll('#pTrack .p-slide img')[viewerState.index];
}

function resetViewerZoom() {
  const st = viewerState;
  st.scale = 1; st.tx = 0; st.ty = 0;
  const img = viewerImg();
  if (img) transformSlide(img, 1, 0, 0);
}

function updateViewerCounter() {
  const st = viewerState;
  document.getElementById('pCounter').textContent = (st.index + 1) + ' / ' + st.photos.length;
}

function openPhotoViewer(s, startIdx) {
  const root = document.getElementById('photoViewer');
  const slides = s.photos.map((p, i) =>
    '<div class="p-slide"><img src="' + esc(p) + '" alt="' + esc(s.title) + ' - фото ' + (i + 1) + '" draggable="false"></div>'
  ).join('');
  root.innerHTML =
    '<div class="p-top">' +
      '<span class="p-counter" id="pCounter"></span>' +
      '<button type="button" class="p-close" id="pClose" aria-label="Закрыть просмотр">' + CLOSE_SVG + '</button>' +
    '</div>' +
    '<div class="p-track" id="pTrack">' + slides + '</div>';
  viewerState = { photos: s.photos, index: startIdx, scale: 1, tx: 0, ty: 0 };
  root.classList.add('open'); // до scrollLeft: при display:none ширина трека 0
  document.body.classList.add('no-scroll');
  const track = document.getElementById('pTrack');
  track.scrollLeft = startIdx * track.clientWidth; // прыжок к фото без прокрутки
  updateViewerCounter();
  document.getElementById('pClose').addEventListener('click', closeViewer);
  wireViewerTrack(track);
  releaseTelegramButtons(); // нативные кнопки не должны висеть поверх фото
  showBackButton(backToCatalog); // первый «назад» закрывает просмотр
  setVerticalSwipes(false); // свайп вниз при зуме не должен сворачивать апп
  haptic('tap');
}

function wireViewerTrack(track) {
  const slides = [...track.querySelectorAll('.p-slide')];

  const pinchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const pinchMid = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });

  track.addEventListener('touchstart', (e) => {
    const st = viewerState;
    if (e.touches.length === 2) {
      st.pinch = { dist: pinchDist(e.touches), scale: st.scale, tx: st.tx, ty: st.ty };
    } else if (e.touches.length === 1 && st.scale > 1) {
      st.pan = { x: e.touches[0].clientX, y: e.touches[0].clientY, tx: st.tx, ty: st.ty };
    }
  }, { passive: true });

  track.addEventListener('touchmove', (e) => {
    const st = viewerState;
    if (!st) return;
    if (e.touches.length === 2 && st.pinch) {
      e.preventDefault(); // зум важнее прокрутки между фото
      const m = pinchMid(e.touches);
      const k = pinchDist(e.touches) / st.pinch.dist;
      zoomAround(viewerImg(), st.pinch.scale, st.pinch.tx, st.pinch.ty, st.pinch.scale * k, m.x, m.y);
    } else if (e.touches.length === 1 && st.pan) {
      e.preventDefault(); // при scale > 1 один палец - панорамирование, не свайп
      const p = st.pan;
      st.tx = p.tx + (e.touches[0].clientX - p.x);
      st.ty = p.ty + (e.touches[0].clientY - p.y);
      const maxX = (st.scale - 1) * window.innerWidth / 2;
      const maxY = (st.scale - 1) * window.innerHeight / 2;
      st.tx = Math.min(maxX, Math.max(-maxX, st.tx));
      st.ty = Math.min(maxY, Math.max(-maxY, st.ty));
      transformSlide(viewerImg(), st.scale, st.tx, st.ty);
    }
  }, { passive: false });

  track.addEventListener('touchend', (e) => {
    const st = viewerState;
    if (!st) return;
    if (e.touches.length === 0) {
      st.pinch = null; st.pan = null;
      if (st.scale < 1.05) resetViewerZoom(); // слабый щипок - просто вернуться
    } else if (e.touches.length === 1) {
      st.pinch = null;
      st.pan = st.scale > 1
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY, tx: st.tx, ty: st.ty }
        : null;
    }
  });

  // Переключение фото скроллом трека: сброс зума, обновление счетчика
  const syncIndex = () => {
    const st = viewerState;
    if (!st) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    if (idx === st.index) return;
    st.index = idx;
    st.scale = 1; st.tx = 0; st.ty = 0;
    slides.forEach((sl, i) => {
      if (i !== idx) transformSlide(sl.querySelector('img'), 1, 0, 0);
    });
    updateViewerCounter();
  };
  track.addEventListener('scroll', syncIndex, { passive: true });
  // Поллинг позиции: в части WebView (iOS Телеграма) scroll-события не доходят
  viewerState.pollTimer = setInterval(syncIndex, 150);

  // Колесо мыши (браузер на ПК): зум к позиции курсора
  track.addEventListener('wheel', (e) => {
    e.preventDefault();
    const st = viewerState;
    if (!st) return;
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    zoomAround(viewerImg(), st.scale, st.tx, st.ty, st.scale * factor, e.clientX, e.clientY);
  }, { passive: false });

  // Двойной тап/клик: приближение в точке и возврат
  track.addEventListener('click', (e) => {
    const st = viewerState;
    if (!st) return;
    const now = Date.now();
    const t = st.lastTap;
    st.lastTap = { t: now, x: e.clientX, y: e.clientY };
    if (!t || now - t.t > 500 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 40) return;
    st.lastTap = null;
    if (st.scale > 1) resetViewerZoom();
    else zoomAround(viewerImg(), 1, 0, 0, 2.5, e.clientX, e.clientY);
  });
}

function wireViewerStatics() {
  const root = document.getElementById('photoViewer');
  // Тап по пустому месту (не по фото) - закрыть
  root.addEventListener('click', (e) => {
    if (e.target.closest('.p-close') || e.target.tagName === 'IMG') return;
    closeViewer();
  });
  // Штатный pinch Safari не должен зумить страницу
  root.addEventListener('gesturestart', (e) => e.preventDefault());
  root.addEventListener('gesturechange', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isViewerOpen()) closeViewer();
  });
}

function closeViewer() {
  if (viewerState && viewerState.pollTimer) clearInterval(viewerState.pollTimer);
  viewerState = null;
  const root = document.getElementById('photoViewer');
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('no-scroll');
  setVerticalSwipes(true); // возвращаем жесты Телеграма
  if (document.querySelector('.saddle-view')) setupTelegramButtons(); // карточка под вьювером
}
/* ---------- Каталог ---------- */

const EMPTY_SEARCH_SVG = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
const EMPTY_FAV_SVG = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';

function favoritesList() {
  return saddles.filter(s => favorites.has(s.id) && matchesExcept(s, null));
}

function priceHtml(s, cls) {
  if (s.price !== undefined) return '<div class="' + cls + '">' + fmtPrice.format(s.price) + ' руб</div>';
  return s.status === 'sold' ? '' : '<div class="' + cls + '">Цена по запросу</div>';
}

/* Похожие сёдла (инсайт 16): кандидаты - только в наличии, тот же тип обязателен
   (размер по лошаде не сравниваем - шкалы производителей несравнимы, инсайт 12).
   Ранжирование: размер по всаднику +3, цвет +1, цена в пределах 30% +1;
   при равенстве баллов новее (по посту) выше. Материал не сравниваем - убран
   из каталога по просьбе Анны (05.11) */
function similarSaddles(s, limit = 4) {
  const rider = new Set(s.sizeRiderValues || []);
  return saddles
    .filter(x => x.status === 'available' && x.id !== s.id && x.type === s.type)
    .map(x => {
      let score = 0;
      if ((x.sizeRiderValues || []).some(v => rider.has(v))) score += 3;
      if (x.color === s.color) score += 1;
      if (x.price && s.price && Math.abs(x.price - s.price) / Math.max(x.price, s.price) < .3) score += 1;
      return [score, x];
    })
    .sort((a, b) => b[0] - a[0] || b[1].post - a[1].post)
    .slice(0, limit)
    .map(p => p[1]);
}

function simCardHtml(s) {
  return (
    '<button type="button" class="sim-card" data-id="' + esc(s.id) + '">' +
      '<span class="sim-photo"><img src="' + esc(s.photos[0]) + '" alt="' + esc(s.title) + '" loading="lazy"></span>' +
      '<span class="sim-name">' + esc(s.title) + '</span>' +
      '<span class="sim-meta">' +
        (typeof s.sizeRider === 'number' ? 'Всаднику ' + String(s.sizeRider).replace('.', ',') + ' - ' : '') +
        (s.price !== undefined ? fmtPrice.format(s.price) + ' руб' : 'цена по запросу') +
      '</span>' +
    '</button>'
  );
}

function similarHtml(s) {
  const list = similarSaddles(s);
  if (list.length < 2) return '';
  return (
    '<section class="s-similar"><h3>Похожие в наличии</h3><div class="sim-list">' +
      list.map(simCardHtml).join('') +
    '</div></section>'
  );
}

function cardHtml(s) {
  const sold = s.status === 'sold';
  const reserved = s.status === 'reserved';
  const fav = favorites.has(s.id);
  const statusTag = sold ? '<span class="sold-tag">Продано</span>'
    : reserved ? '<span class="sold-tag reserved-tag">Забронировано</span>' : '';
  return (
    '<article class="card' + (sold ? ' sold' : '') + (reserved ? ' reserved' : '') + '" data-id="' + esc(s.id) + '">' +
      '<div class="photo"><img src="' + esc(s.photos[0]) + '" alt="' + esc(s.title) + '" loading="lazy"></div>' +
      statusTag +
      '<button type="button" class="fav-btn" data-fav="' + esc(s.id) + '" aria-label="' +
        (fav ? 'Убрать из избранного' : 'Добавить в избранное') + '" aria-pressed="' + (fav ? 'true' : 'false') + '">' +
        HEART_SVG + '</button>' +
      '<h2 class="name">' + esc(s.title) + '</h2>' +
      priceHtml(s, 'price') +
    '</article>'
  );
}

function renderCatalog() {
  releaseTelegramButtons();
  stopGalleryTracking();
  document.getElementById('favToggle').hidden = false;
  document.getElementById('favCardBtn').hidden = true;
  // В Телеграме из избранного ведет нативная «Назад», строка «Каталог» - только в браузере
  document.getElementById('favBack').hidden = !favoritesMode || isTelegram;
  const grid = document.getElementById('grid');
  grid.classList.remove('saddle-open');
  document.querySelector('.toolbar').style.display = '';
  let list, empty = null;
  if (favoritesMode) {
    list = sortList(favoritesList());
    if (list.length === 0) empty = EMPTY_FAV_SVG + '<h3>Пока пусто</h3><p>Нажмите на сердце у седла в каталоге - оно появится здесь</p>' +
      '<button type="button" class="empty-btn" data-action="to-catalog">Перейти в каталог</button>';
  } else {
    list = sortList(visibleSaddles());
    if (list.length === 0) empty = EMPTY_SEARCH_SVG + '<h3>Ничего не нашлось</h3><p>Попробуйте сбросить фильтры или выбрать другие значения</p>' +
      '<button type="button" class="empty-btn" data-action="reset-filters">Сбросить фильтры</button>';
  }
  grid.innerHTML = empty
    ? '<div class="empty">' + empty + '</div>'
    : list.map(cardHtml).join('');
  document.getElementById('count').textContent = list.length + ' ' + plural(list.length);

  const n = activeFilterCount();
  const badge = document.getElementById('filterBadge');
  badge.textContent = n;
  badge.hidden = n === 0;
  syncHomeBanner(); // баннер ярлыка - в каталоге, не в карточке и не в избранном (брейншторм 04.11, п.5)
  if (favoritesMode) showBackButton(exitFavorites); // «Назад» вместо «Закрыть» в fullscreen
}

/* ---------- Карточка седла ---------- */

function fieldRow(label, value) {
  if (value === undefined || value === null || value === '') return '';
  return '<div class="s-row"><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
}

/* Шеринг карточки (брейншторм 04.11, п.3): получатель открывает t.me/бот?startapp=ID
   и попадает сразу на карточку (start_param разбирается в loadCatalog) */
function shareLink(s) {
  return BOT_URL + '?startapp=' + encodeURIComponent(s.id);
}

function shareText(s) {
  let text = s.title;
  if (s.price !== undefined) text += ' - ' + fmtPrice.format(s.price) + ' руб';
  return text;
}

function shareSaddle(s) {
  haptic('tap');
  if (isTelegram) {
    // нативный экран «поделиться» Телеграма: получатель выбирает чат, уходит готовое сообщение
    TG.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(shareLink(s)) +
      '&text=' + encodeURIComponent(shareText(s)));
  } else if (navigator.share) {
    navigator.share({ title: s.title, text: shareText(s), url: shareLink(s) }).catch(() => {});
  } else {
    copyText(shareLink(s)).then(ok => toast(ok ? 'Ссылка скопирована' : 'Не удалось скопировать'));
  }
}

function saddleHtml(s) {
  const sold = s.status === 'sold';
  const reserved = s.status === 'reserved';
  const brandModel = [s.brand, s.model].filter(Boolean).join(', ');
  const slides = s.photos.map(p =>
    '<div class="g-slide"><img src="' + esc(p) + '" alt="' + esc(s.title) + '"></div>'
  ).join('');
  const dots = s.photos.map((_, i) =>
    '<span class="dot' + (i === 0 ? ' on' : '') + '"></span>'
  ).join('');
  const statusTag = sold ? '<span class="sold-tag sold-tag-big">Продано</span>'
    : reserved ? '<span class="sold-tag sold-tag-big reserved-tag">Забронировано</span>' : '';
  return (
    '<div class="saddle-view' + (sold ? ' sold' : '') + (reserved ? ' reserved' : '') + '">' +
      // сердце седла - в шапке приложения (итерация 16); строка «назад» нужна только в браузере
      (!isTelegram
        ? '<div class="s-head">' +
            '<button type="button" class="back-btn" id="backBtn">' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>' +
              'Каталог' +
            '</button>' +
          '</div>'
        : '') +
      '<div class="gallery">' +
        '<div class="g-track" id="gTrack">' + slides + '</div>' +
        statusTag +
      '</div>' +
      '<div class="dots" id="gDots">' + dots + '</div>' +
      '<h1 class="s-title">' + esc(s.title) + '</h1>' +
      '<div class="s-meta">' +
        '<button type="button" class="copy-article" id="copyArticle" aria-label="Скопировать артикул ' + esc(s.article || '') + '">' + esc(s.article || '') + '</button>' +
        (s.publishedAt ? '<span class="s-date">' + esc(s.publishedAt) + '</span>' : '') +
        '<button type="button" class="share-btn" id="shareBtn" aria-label="Поделиться ссылкой на седло">' + SHARE_SVG + '</button>' +
      '</div>' +
      priceHtml(s, 's-price') +
      '<dl class="s-rows">' +
        fieldRow('Тип', s.type) +
        fieldRow('Бренд и модель', brandModel) +
        fieldRow('Размер всаднику', typeof s.sizeRider === 'number' ? String(s.sizeRider).replace('.', ',') : s.sizeRider) +
        fieldRow('Размер лошади', s.sizeHorse) +
        fieldRow('Цвет', s.color) +
        fieldRow('Состояние', s.condition) +
      '</dl>' +
      (s.description
        ? '<div class="s-desc"><h3>Описание</h3><p>' + esc(s.description).replace(/\n/g, '<br>') + '</p></div>'
        : '') +
      // «На примерку» - только у доступных седел (итерация 22), предзаполняет форму
      '<div class="s-actions">' +
        '<a class="dm-btn" href="' + DM_URL + '"' +
          (isTelegram ? '' : ' target="_blank" rel="noopener"') + '>Написать</a>' +
        (sold || reserved ? '' :
          '<button type="button" class="fit-btn" id="fitBtn">На примерку</button>') +
      '</div>' +
      similarHtml(s) +
    '</div>'
  );
}

let galleryTimer = null;
let galleryObserver = null;

function stopGalleryTracking() {
  if (galleryTimer) { clearInterval(galleryTimer); galleryTimer = null; }
  if (galleryObserver) { galleryObserver.disconnect(); galleryObserver = null; }
}

/* Копирование в буфер с запасным путем для старых WebView Телеграма */
async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* WebView без разрешения */ }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
  ta.remove();
  return ok;
}

function wireCopyArticle() {
  const btn = document.getElementById('copyArticle');
  if (!btn || !btn.textContent) return;
  const article = btn.textContent;
  btn.addEventListener('click', async () => {
    const ok = await copyText(article);
    haptic();
    if (ok) {
      btn.textContent = 'Скопировано';
      setTimeout(() => { if (btn.isConnected) btn.textContent = article; }, 1200);
    }
  });
}

function wireGallery(s) {
  stopGalleryTracking();
  const track = document.getElementById('gTrack');
  const dots = [...document.querySelectorAll('#gDots .dot')];
  if (!track) return;
  // Тап по фото - полноэкранный просмотр с текущего снимка
  track.addEventListener('click', (e) => {
    const slide = e.target.closest('.g-slide');
    if (!slide) return;
    openPhotoViewer(s, [...track.querySelectorAll('.g-slide')].indexOf(slide));
  });
  if (!track || dots.length < 2) return;
  let current = 0;
  const update = (idx) => {
    if (idx === current || idx < 0 || idx >= dots.length) return;
    current = idx;
    dots.forEach((d, i) => d.classList.toggle('on', i === idx));
  };

  track.addEventListener('scroll', () => {
    update(Math.round(track.scrollLeft / track.clientWidth));
  }, { passive: true });

  if ('IntersectionObserver' in window) {
    const slides = [...track.querySelectorAll('.g-slide')];
    galleryObserver = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (en.isIntersecting) update(slides.indexOf(en.target));
      });
    }, { root: track, threshold: 0.6 });
    slides.forEach(s => galleryObserver.observe(s));
  }

  // Запасной путь для WebView без доставки scroll-событий (iOS Telegram и т.п.)
  galleryTimer = setInterval(() => {
    update(Math.round(track.scrollLeft / track.clientWidth));
  }, 150);
}

function setupTelegramButtons() {
  if (!isTelegram) return;
  showBackButton(backToCatalog);
  TG.MainButton.hide();
}

function releaseTelegramButtons() {
  if (!isTelegram) return;
  TG.MainButton.hide();
  hideBackButton();
}

// Нативная кнопка «Назад» (в fullscreen - верхняя левая вместо «Закрыть»):
// один обработчик за раз, у Телеграма onClick копится
function showBackButton(handler) {
  if (!isTelegram) return;
  TG.BackButton.offClick(backToCatalog);
  TG.BackButton.offClick(exitFavorites);
  TG.BackButton.offClick(closeRequest);
  TG.BackButton.onClick(handler);
  TG.BackButton.show();
}

function hideBackButton() {
  if (!isTelegram) return;
  TG.BackButton.offClick(backToCatalog);
  TG.BackButton.offClick(exitFavorites);
  TG.BackButton.offClick(closeRequest);
  TG.BackButton.hide();
}

function exitFavorites() {
  favoritesMode = false;
  renderHeaderFav();
  renderCatalog();
}

/* ---------- Ярлык на домашний экран (брейншторм 04.11, п.5) ----------
   Нативного «добавить на экран» у мини-аппов нет: после 3 визитов показываем баннер,
   он открывает шторку с шагами по платформе. Крестик прячет подсказку навсегда. */

let homeHint = { visits: 0, closed: false };
const HOME_HINT_AT = 3; // с какого визита показывать баннер («после 2-3 визита», брейншторм)

/* ios / android / other: платформа Телеграма точнее, userAgent - запасной путь (браузер) */
function platformOS() {
  const p = TG ? TG.platform : null;
  if (p === 'ios' || p === 'macos') return 'ios'; // macOS-Телеграм: в Safari тот же «На экран Домой»
  if (p === 'android') return 'android';
  if (p && p !== 'unknown') return 'other';
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'other';
}

/* Ссылка на каталог для внешнего браузера - адрес самого мини-аппа */
function siteLink() {
  return location.origin + location.pathname;
}

/* Очередной визит: +1 и сразу в хранилище, чтобы параллельные вкладки не потеряли счет */
async function countVisit() {
  let data = null;
  try { data = JSON.parse(await kvGet('homeHint')); } catch (e) { /* мусор в хранилище - считаем заново */ }
  homeHint = { visits: 0, closed: false, ...(data || {}) };
  homeHint.visits++;
  kvSet('homeHint', JSON.stringify(homeHint));
}

function syncHomeBanner() {
  const os = platformOS();
  const show = homeHint.visits >= HOME_HINT_AT && !homeHint.closed && os !== 'other' && !favoritesMode;
  document.getElementById('homeBanner').hidden = !show;
}

function openHomeSheet() {
  buildHomeSteps();
  document.getElementById('sheetOverlay').classList.add('open');
  document.getElementById('homeSheet').classList.add('open');
}

/* Шаги зависят от платформы; в Телеграме нужен лишний шаг - открыть каталог во внешнем браузере */
function buildHomeSteps() {
  const os = platformOS();
  const steps = [];
  if (isTelegram) steps.push('Нажмите «Открыть в браузере» ниже - каталог откроется в ' +
    (os === 'ios' ? 'Safari' : 'системном браузере'));
  if (os === 'ios') {
    steps.push('Кнопка «Поделиться» - квадрат со стрелкой вверх, внизу экрана');
    steps.push('Прокрутите список и нажмите «На экран “Домой”»');
    steps.push('Подтвердите - ярлык появится среди приложений');
  } else {
    steps.push('Меню браузера - три точки в правом верхнем углу');
    steps.push('«Добавить на главный экран» (или «Установить приложение»)');
    steps.push('Подтвердите - ярлык появится на рабочем столе');
  }
  document.getElementById('homeSteps').innerHTML =
    '<h3>Шаги</h3><ol>' + steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
    (isTelegram
      ? '<button type="button" class="fit-btn" id="homeOpenBtn">Открыть в браузере</button>'
      : '');
  const openBtn = document.getElementById('homeOpenBtn');
  if (openBtn) openBtn.addEventListener('click', () => {
    try { TG.openLink(siteLink()); } catch (e) { /* старые клиенты без openLink */ }
  });
}


/* ---------- Переходы ---------- */

function openSaddle(id, pushHistory = true) {
  const s = saddles.find(x => x.id === id);
  if (!s) return;
  closeSheets();
  document.querySelector('.toolbar').style.display = 'none';
  document.getElementById('homeBanner').hidden = true; // подсказка про ярлык не место в карточке
  document.getElementById('favToggle').hidden = true;
  document.getElementById('favBack').hidden = true;
  const favCard = document.getElementById('favCardBtn');
  favCard.dataset.id = id;
  syncFavBtn(favCard, id);
  favCard.hidden = false; // сердце седла - в шапке, на месте глобального
  const grid = document.getElementById('grid');
  grid.classList.add('saddle-open');
  grid.innerHTML = saddleHtml(s);
  if (isTelegram) {
    grid.querySelector('.dm-btn').addEventListener('click', (e) => {
      e.preventDefault();
      TG.openTelegramLink(DM_URL);
    });
  }
  const fitBtn = document.getElementById('fitBtn');
  if (fitBtn) fitBtn.addEventListener('click', () => {
    openRequest('fitting', { saddles: (s.article ? s.article + ' - ' : '') + s.title });
  });
  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) shareBtn.addEventListener('click', () => shareSaddle(s));
  const back = document.getElementById('backBtn');
  if (back) back.addEventListener('click', backToCatalog);
  wireCopyArticle();
  wireGallery(s);
  setupTelegramButtons();
  window.scrollTo(0, 0);
  if (pushHistory) history.pushState({ view: 'saddle', id }, '', '#' + encodeURIComponent(id));
}

function backToCatalog() {
  if (isViewerOpen()) { closeViewer(); return; } // первый «назад» закрывает только фото
  renderCatalog();
  history.pushState({ view: 'catalog' }, '', location.pathname);
}

window.addEventListener('popstate', () => {
  if (isViewerOpen()) closeViewer();
  if (isRequestOpen()) closeRequest();
  const hash = decodeURIComponent(location.hash.slice(1));
  const formMatch = /^form=(sell|fitting)$/.exec(hash);
  if (formMatch) {
    renderCatalog();
    openRequest(formMatch[1]);
  } else if (saddles.some(s => s.id === hash)) openSaddle(hash, false);
  else renderCatalog();
});

/* ---------- Старт ---------- */

/* Скелетон каталога (итерация 25): тот же разметке, что в index.html до загрузки данных */
function skeletonHtml() {
  let html = '';
  for (let i = 0; i < 6; i++) {
    html += '<div class="card skel"><div class="photo"></div><div class="skel-line w80"></div><div class="skel-line w50"></div></div>';
  }
  return html;
}

/* Слушатели навешиваются один раз; загрузка каталога - отдельно, чтобы «Нет сети»
   могло повторить ее без перезапуска аппа (итерация 25) */
function wireApp() {
  const grid = document.getElementById('grid');
  grid.addEventListener('click', (e) => {
    const emptyBtn = e.target.closest('.empty-btn');
    if (emptyBtn) { // пустая выдача: сбросить фильтры / вернуться в каталог
      if (emptyBtn.dataset.action === 'to-catalog') exitFavorites();
      else resetFilters();
      return;
    }
    const favBtn = e.target.closest('.fav-btn');
    if (favBtn && favBtn.dataset.fav) {
      e.stopPropagation();
      toggleFavorite(favBtn.dataset.fav);
      return;
    }
    const sim = e.target.closest('.sim-card');
    if (sim && sim.dataset.id) {
      openSaddle(sim.dataset.id);
      return;
    }
    const card = e.target.closest('.card');
    if (card) openSaddle(card.dataset.id);
  });

  document.getElementById('favToggle').addEventListener('click', () => {
    favoritesMode = !favoritesMode; // пустое избранное тоже открывается - с подсказкой
    renderHeaderFav();
    renderCatalog();
  });

  document.getElementById('favCardBtn').addEventListener('click', (e) => {
    const id = e.currentTarget.dataset.id;
    if (id) toggleFavorite(id);
  });

  document.getElementById('favBackBtn').addEventListener('click', exitFavorites); // браузер

  buildSortSheet();
  buildRequestSheet();
  // кнопка в мини-гайде размеров -> форма примерки (инсайт 16, п.1)
  document.getElementById('guideFitBtn').addEventListener('click', () => {
    closeSheets();
    openRequest('fitting');
  });
  // кнопка в чек-листе покупки -> форма примерки (брейншторм 04.11, п.7)
  document.getElementById('checklistFitBtn').addEventListener('click', () => {
    closeSheets();
    openRequest('fitting');
  });
  // баннер ярлыка на домашний экран (брейншторм 04.11, п.5)
  document.getElementById('homeHowBtn').addEventListener('click', openHomeSheet);
  document.getElementById('homeCloseBtn').addEventListener('click', () => {
    homeHint.closed = true;
    kvSet('homeHint', JSON.stringify(homeHint));
    document.getElementById('homeBanner').hidden = true;
    toast('Хорошо, больше не показываем');
  });
  wireViewerStatics();
}

/* Куда открыть апп на старте: #form=... (меню бота, ссылки из канала) -> карточка из hash
   (прямая ссылка на сайт) -> карточка из start_param (шеринг t.me/бот?startapp=ID); null - каталог */
function resolveEntry(hash, startParam) {
  const formMatch = /^form=(sell|fitting)$/.exec(hash);
  if (formMatch) return { form: formMatch[1] };
  const saddle = saddles.find(x => x.id === hash) || saddles.find(x => x.id === startParam);
  return { saddle: saddle || null };
}

async function loadCatalog() {
  const res = await fetch('data/saddles.json' + (window.ASSETS_V || ''));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  saddles = await res.json();
  saddles.sort((a, b) => b.post - a.post); // новые сверху
  const validIds = new Set(saddles.map(s => s.id));
  const stale = favorites.size;
  favorites = new Set([...favorites].filter(id => validIds.has(id))); // лайки исчезнувших сёдел
  if (favorites.size !== stale) storage.save();
  if (savedFilters) { // фильтры прошлого визита - один раз; повторная загрузка («Нет сети» -> «Попробовать еще раз») выбор не перезапишет
    applySavedFilters(savedFilters);
    savedFilters = null;
  }
  buildSheet(); // чипы фильтров строятся из данных каталога (после загрузки, не до)
  renderHeaderFav();
  const hash = decodeURIComponent(location.hash.slice(1));
  // start_param - параметр из ссылки t.me/бот?startapp=ID (шеринг карточки, брейншторм 04.11)
  const startParam = (TG && TG.initDataUnsafe && TG.initDataUnsafe.start_param) ? String(TG.initDataUnsafe.start_param) : '';
  const entry = resolveEntry(hash, startParam);
  if (entry.form) {
    renderCatalog();
    openRequest(entry.form);
  } else if (entry.saddle) openSaddle(entry.saddle.id, false);
  else {
    renderCatalog();
    notifySavedSearch(); // новые сёдла по сохраненному поиссу - тост, только когда вход в каталог
  }
}

function showLoadError() {
  // Экран «Нет сети» (итерация 25): кнопка повторяет загрузку, не перезагружая апп
  notify('error'); // тактильный сигнал неудачи (паттерн error-haptic из MD3/TMA)
  const grid = document.getElementById('grid');
  grid.innerHTML = '<div class="state">' +
    '<p class="state-title">Нет сети</p>' +
    '<p class="state-sub">Каталог не загрузился. Проверьте подключение и попробуйте еще раз.</p>' +
    '<button type="button" class="retry-btn" id="retryBtn">Попробовать еще раз</button></div>';
  document.getElementById('retryBtn').addEventListener('click', async () => {
    grid.innerHTML = skeletonHtml();
    try { await loadCatalog(); }
    catch (e) { console.error(e); showLoadError(); }
  });
}

async function init() {
  if (TG) {
    TG.ready();
    TG.expand();
    // Светлая тема (брейншторм 04.11): шапка и фон клиента Телеграма - под цвет аппа
    try {
      if (TG.setHeaderColor) TG.setHeaderColor('#F3F4F6');
      if (TG.setBackgroundColor) TG.setBackgroundColor('#F3F4F6');
    } catch (e) { /* старые клиенты без этих методов */ }
    // Полноэкранный режим (Bot API 8.0): прячет шапку Телеграма с крестиком и точками,
    // как в топовых мини-аппах. Отступ контента сверху считает CSS в .app из четырех
    // источников (env, переменная Телеграма, --safe-top, --fs-top): часть клиентов
    // в fullscreen отдает нулевой contentSafeAreaInset, поэтому держим и фикс-запас.
    if (TG.requestFullscreen && TG.contentSafeAreaInset) {
      try {
        const applySafeTop = () => {
          const root = document.documentElement.style;
          root.setProperty('--safe-top', (TG.contentSafeAreaInset.top || 0) + 'px');
          root.setProperty('--fs-top', TG.isFullscreen ? '52px' : '0px');
        };
        TG.requestFullscreen();
        applySafeTop();
        TG.onEvent('fullscreenChanged', applySafeTop);
        TG.onEvent('contentSafeAreaChanged', applySafeTop);
        setTimeout(applySafeTop, 500); // страховка: если fullscreenChanged не пришел, --fs-top останется 0
      } catch (e) { console.warn('Полноэкранный режим недоступен', e); }
    }
  }
  try { favorites = new Set(await storage.load()); }
  catch (e) { console.warn('Избранное не загружено', e); }
  try { savedFilters = JSON.parse(await kvGet('filters')); } // JSON.parse(null) = null - сохраненных нет
  catch (e) { console.warn('Фильтры не загружены', e); savedFilters = null; }
  await countVisit(); // счетчик визитов для баннера ярлыка (брейншторм 04.11, п.5)
  try { savedSearch = await loadSavedSearch(); }
  catch (e) { console.warn('Сохраненный поиск не загружен', e); savedSearch = null; }
  wireApp();
  try {
    await loadCatalog();
  } catch (e) {
    console.error(e);
    showLoadError();
  }
}

init();
