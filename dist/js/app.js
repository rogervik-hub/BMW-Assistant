/*
 * BMW Assistant — логика интерфейса.
 * data.js    → начальные данные.
 * storage.js → car, records, load(), save().
 * app.js     → отображение и действия пользователя.
 *
 * HTML отвечает за структуру, CSS за внешний вид, этот файл за поведение.
 */

// ============================================================
// 01. ОБЩИЕ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================

// Короткая запись document.getElementById('...').
const $ = id => document.getElementById(id);

// Форматируем числа и деньги для российского интерфейса.
const fmt = number => new Intl.NumberFormat('ru-RU').format(number);
const rub = number => fmt(number) + ' ₽';

// Защищает HTML от специальных символов в пользовательских данных.
function esc(value) {
    const symbols = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    };
    return String(value ?? '').replace(/[&<>"']/g, char => symbols[char]);
}

// Собираем SVG-иконку по её имени из data.js.
function icon(name) {
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'
        + icons[name]
        + '</svg>';
}

function dateLabel(date) {
    return new Date(date + 'T12:00:00').toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
}

// Локальная дата в формате YYYY-MM-DD для поля input type="date".
function todayForInput() {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
}

// Всплывающее сообщение исчезает через 2,5 секунды.
let toastTimer;
function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        $('toast').hidden = true;
    }, 2500);
}

// ============================================================
// 02. НАВИГАЦИЯ МЕЖДУ ЭКРАНАМИ
// ============================================================

function renderNavigation() {
    $('nav').innerHTML = views.map(view => `
        <button data-action="navigate" data-view="${view.id}">
            ${icon(view.icon)}${view.label}
        </button>
    `).join('');
}

function openView(id) {
    const view = views.find(item => item.id === id);
    if (!view) return;

    // Показываем нужную секцию HTML и скрываем остальные.
    document.querySelectorAll('.view').forEach(element => {
        element.hidden = element.id !== id;
    });

    document.querySelectorAll('#nav button').forEach(button => {
        const active = button.dataset.view === id;
        button.classList.toggle('active', active);

        // aria-current помогает программам чтения с экрана.
        if (active) {
            button.setAttribute('aria-current', 'page');
        } else {
            button.removeAttribute('aria-current');
        }
    });

    $('title').textContent = view.title;
    window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================
// 03. БИЗНЕС-ЛОГИКА — ИСТОРИЯ И РАСЧЁТЫ
// Такие функции в дальнейшем можно перенести на сервер C#.
// ============================================================

// Копируем массив, чтобы сортировка не меняла оригинальную историю.
function sorted() {
    return [...records].sort((a, b) =>
        b.date.localeCompare(a.date) || b.id - a.id
    );
}

// Суммируем стоимость всех работ.
function totalExpenses() {
    return records.reduce((sum, record) => sum + Number(record.cost), 0);
}

// Ищем последнюю запись, в которой есть слово «масло».
function oilDue() {
    const oil = sorted().find(record => /масл/i.test(record.work));
    if (!oil) return null;

    // Пробег следующего обслуживания минус текущий пробег.
    return {
        oil,
        remaining: oil.mileage + DEMO_OIL_INTERVAL - car.mileage
    };
}

// ============================================================
// 04. ОТОБРАЖЕНИЕ ГАРАЖА И ГЛАВНОГО ЭКРАНА
// ============================================================

function renderCar() {
    // textContent безопасно вставляет текст вместо HTML.
    $('heroModel').textContent = car.model;
    $('heroDesc').textContent = [car.body, car.year, car.trim]
        .filter(Boolean)
        .join(' · ');
    $('heroMileage').textContent = fmt(car.mileage) + ' км';
    $('heroEngine').textContent = car.engine;
    $('heroYear').textContent = car.year;

    // Каждый элемент массива — название поля и его значение.
    const details = [
        ['Модель', car.model],
        ['Код кузова', car.body],
        ['Год выпуска', car.year],
        ['Двигатель', car.engine],
        ['Пробег', fmt(car.mileage) + ' км'],
        ['Тип кузова', car.bodyType || 'Не указан'],
        ['Коробка передач', car.transmission || 'Не указана'],
        ['Цвет', car.color || 'Не указан'],
        ['Комплектация', car.trim || 'Не указана']
    ];

    $('carDetails').innerHTML = `
        <div class="grid2">
            ${details.map(([label, value]) => `
                <div class="maint">
                    <div class="muted">${label}</div>
                    <b>${esc(value)}</b>
                </div>
            `).join('')}
        </div>
        <p class="muted">
            Это профиль для демонстрации, а не результат проверки VIN.
        </p>
    `;
}

// ============================================================
// 05. ОТОБРАЖЕНИЕ ИСТОРИИ ТО, НАПОМИНАНИЙ И БЫСТРЫХ ДЕЙСТВИЙ
// ============================================================

// Шаблон одной строки ТО. full=true добавляет комментарий, чеки и действия.
function row(record, full = false) {
    const note = full && record.note
        ? `<div class="muted">${esc(record.note)}</div>`
        : '';

    const receiptButton = full && record.receiptsCount > 0 ? `
        <button class="receipt-badge" type="button" data-action="view-receipts"
                data-id="${Number(record.id)}">
            Фото чеков · ${Number(record.receiptsCount)}
        </button>
    ` : '';

    const actionButtons = full ? `
        <div class="record-actions">
        <button class="edit-record" type="button"
                data-action="edit-record" data-id="${Number(record.id)}"
                aria-label="Редактировать запись: ${esc(record.work)}"
                title="Редактировать запись">
            ${icon('edit')}
        </button>
        <button class="delete-record" type="button"
                data-action="delete-record" data-id="${Number(record.id)}"
                aria-label="Удалить запись: ${esc(record.work)}"
                title="Удалить запись">
            ${icon('trash')}
        </button>
        </div>
    ` : '';

    // Template literal (обратные кавычки) позволяет удобно собирать HTML.
    return `
        <div class="row">
            <div class="row-icon">${icon('tool')}</div>
            <div class="row-info">
                <b>${esc(record.work)}</b>
                <span class="muted">
                    ${dateLabel(record.date)} · ${fmt(record.mileage)} км
                </span>
                ${note}
                ${receiptButton}
            </div>
            <span class="price">${rub(record.cost)}</span>
            ${actionButtons}
        </div>
    `;
}

function renderHistory() {
    const history = sorted();

    // slice(0, 3) берёт только первые три элемента массива.
    $('recent').innerHTML = history.slice(0, 3).map(record => row(record)).join('')
        || '<div class="empty">Нет записей</div>';

    $('fullHistory').innerHTML = history.map(record => row(record, true)).join('')
        || '<div class="empty">Добавь первую запись</div>';

    $('historyCount').textContent = records.length + ' записей';
    $('total').textContent = rub(totalExpenses());
}

function renderReminders() {
    const due = oilDue();
    let oilReminder;

    if (due) {
        const remaining = due.remaining;
        // Ограничиваем шкалу прогресса диапазоном от 0 до 100%.
        const percent = Math.max(0, Math.min(
            100, 100 - remaining / DEMO_OIL_INTERVAL * 100
        ));

        const label = remaining > 0
            ? 'через ' + fmt(remaining) + ' км'
            : 'пора проверить';

        oilReminder = `
            <div class="maint">
                <div class="line">
                    <b>Замена масла</b>
                    <span class="reminder-oil">${label}</span>
                </div>
                <div class="bar"><i style="width:${percent}%"></i></div>
            </div>
        `;
    } else {
        oilReminder = '<div class="note">Добавь запись о замене масла, чтобы появился расчёт.</div>';
    }

    // Напоминание о тормозах пока статическое (демонстрация).
    $('reminders').innerHTML = oilReminder + `
        <div class="maint">
            <div class="line">
                <b>Проверка тормозов</b>
                <span class="reminder-brakes">Плановая</span>
            </div>
            <div class="bar green"><i></i></div>
        </div>
    `;
}

function renderQuickActions() {
    const actions = [
        { icon: 'plus', title: 'Добавить запись', subtitle: 'Пополнить историю', action: 'add-record' },
        { icon: 'history', title: 'История ТО', subtitle: records.length + ' записей', action: 'navigate', view: 'history' },
        { icon: 'book', title: 'База знаний', subtitle: 'Материалы и инструкции', action: 'navigate', view: 'knowledge' }
    ];

    $('quick').innerHTML = actions.map(item => `
        <button class="quick-card" data-action="${item.action}"
                ${item.view ? 'data-view="' + item.view + '"' : ''}>
            <span class="tile">${icon(item.icon)}</span>
            <span><b>${item.title}</b><small>${item.subtitle}</small></span>
        </button>
    `).join('');
}

// Обновляем все связанные участки интерфейса после изменения данных.
function render() {
    renderCar();
    renderHistory();
    renderReminders();
    renderQuickActions();
}

// ============================================================
// 06. ФОРМЫ — РЕДАКТИРОВАНИЕ И ДОБАВЛЕНИЕ
// ============================================================

function editCar() {
    const form = $('carForm');
    form.reset();

    // Заполняем форму текущими данными. name поля = ключ объекта car.
    Object.entries(car).forEach(([key, value]) => {
        if (form.elements[key]) {
            form.elements[key].value = value ?? '';
        }
    });

    $('carDialog').showModal();
}

function saveCar(event) {
    event.preventDefault(); // Не даём браузеру перезагрузить страницу.
    const formData = Object.fromEntries(new FormData(event.target));

    // Поля HTML-формы возвращают строки; год и пробег нужны как числа.
    car = {
        ...formData,
        year: Number(formData.year),
        mileage: Number(formData.mileage)
    };

    save();
    render();
    $('carDialog').close();
    toast('Данные автомобиля обновлены');
}

// Один диалог используется и для создания записи, и для её изменения.
let editingRecordId = null;
let draftReceipts = [];
let originalReceipts = [];
let attachmentsDirty = false;
let recordBusy = false;
let galleryUrls = [];

function showRecordError(message) {
    $('recordError').textContent = message;
    $('recordError').hidden = !message;
}

// URL для предварительного просмотра создаётся из Blob.
// Удаляем его после закрытия диалога, чтобы освободить память.
function clearDraftReceipts() {
    draftReceipts.forEach(item => URL.revokeObjectURL(item.url));
    draftReceipts = [];
}

function renderReceiptDraft() {
    $('receiptCounter').textContent = draftReceipts.length + ' / ' + MAX_RECEIPTS;
    $('receiptDraft').innerHTML = draftReceipts.map((item, index) => `
        <div class="receipt-item">
            <img src="${esc(item.url)}" alt="Фото чека ${index + 1}">
            <span class="receipt-filename">${esc(item.name)}</span>
            <button type="button" class="delete-record" data-action="remove-photo"
                    data-index="${index}" aria-label="Убрать фото: ${esc(item.name)}"
                    title="Убрать фото">
                ${icon('trash')}
            </button>
        </div>
    `).join('');
}

function setRecordBusy(busy) {
    recordBusy = busy;
    $('recordSave').disabled = busy;
    $('receiptInput').disabled = busy;
}

function prepareRecordForm(record = null) {
    clearDraftReceipts();
    originalReceipts = [];
    attachmentsDirty = false;
    editingRecordId = record?.id ?? null;

    const form = $('recordForm');
    form.reset();
    $('recordTitle').textContent = record
        ? 'Редактировать запись ТО'
        : 'Новая запись обслуживания';

    if (record) {
        // Заполняем прежними значениями, чтобы пользователь мог их исправить.
        for (const key of ['work', 'date', 'mileage', 'cost', 'note']) {
            form.elements[key].value = record[key] ?? '';
        }
    } else {
        form.elements.date.value = todayForInput();
        form.elements.mileage.value = car.mileage;
    }

    $('receiptInput').value = '';
    showRecordError('');
    renderReceiptDraft();
    $('recordDialog').showModal();
}

function addRecord() {
    if (recordBusy) return;
    prepareRecordForm();
}

async function editRecord(id) {
    if (recordBusy) return;
    const record = records.find(item => item.id === id);
    if (!record) return;

    prepareRecordForm(record);

    // Для старых записей без фотографий обращаться к IndexedDB не нужно.
    if (!record.receiptsCount) return;

    setRecordBusy(true);
    try {
        originalReceipts = await getReceiptFiles(id);
        if (originalReceipts.length !== record.receiptsCount) {
            throw new Error('Список фотографий неполный');
        }
        draftReceipts = originalReceipts.map(file => ({
            ...file,
            url: URL.createObjectURL(file.blob)
        }));
        renderReceiptDraft();
        setRecordBusy(false);
    } catch {
        // Не позволяем случайно перезаписать недоступные фотографии.
        showRecordError('Не удалось загрузить фото. Закрой окно и попробуй снова.');
        setRecordBusy(false);
        $('recordSave').disabled = true;
        $('receiptInput').disabled = true;
    }
}

function addReceiptPhotos(event) {
    if (recordBusy) return;
    const input = event.target;
    const errors = [];

    for (const file of Array.from(input.files || [])) {
        if (draftReceipts.length >= MAX_RECEIPTS) {
            errors.push('К одной записи можно прикрепить не более 8 фото.');
            break;
        }

        const problem = receiptFileProblem(file);
        if (problem) {
            errors.push(file.name + ': ' + problem);
            continue;
        }
        draftReceipts.push({
            name: file.name,
            blob: file,
            url: URL.createObjectURL(file)
        });
        attachmentsDirty = true;
    }

    // Одинаковый файл можно выбрать заново после его удаления.
    input.value = '';
    showRecordError(errors.join(' '));
    renderReceiptDraft();
}

function removeReceiptPhoto(index) {
    if (recordBusy || !draftReceipts[index]) return;
    URL.revokeObjectURL(draftReceipts[index].url);
    draftReceipts.splice(index, 1);
    attachmentsDirty = true;
    showRecordError('');
    renderReceiptDraft();
}

async function saveRecord(event) {
    event.preventDefault();
    if (recordBusy || $('recordSave').disabled) return;

    const formData = Object.fromEntries(new FormData(event.target));
    const isEditing = editingRecordId !== null;
    const existing = isEditing ? records.find(item => item.id === editingRecordId) : null;
    if (isEditing && !existing) return;

    // ID существующей записи сохраняется. Новая запись получает отдельный ID.
    let id = existing?.id ?? Date.now();
    while (!isEditing && records.some(record => record.id === id)) id += 1;

    const updated = {
        ...(existing || {}),
        ...formData,
        id,
        cost: Number(formData.cost),
        mileage: Number(formData.mileage),
        receiptsCount: draftReceipts.length
    };

    setRecordBusy(true);
    showRecordError('');
    const previousRecords = records;
    const previousCar = car;
    let photosWritten = false;

    try {
        if (attachmentsDirty) {
            // Сохраняем только данные файла, без временных URL предпросмотра.
            await writeReceiptFiles(id, draftReceipts.map(({ name, blob }) => ({ name, blob })));
            photosWritten = true;
        }

        records = isEditing
            ? records.map(record => record.id === id ? updated : record)
            : [...records, updated];

        // Пробег увеличиваем при необходимости, но не откатываем автоматически.
        car = { ...car, mileage: Math.max(car.mileage, updated.mileage) };

        if (!save()) throw new Error('LocalStorage недоступен');

        render();
        $('recordDialog').close();
        toast(isEditing ? 'Запись обновлена' : 'Запись добавлена');
        openView('history');
    } catch {
        records = previousRecords;
        car = previousCar;

        // При ошибке сохранения текста возвращаем прежние фото (если меняли).
        if (photosWritten) {
            try { await writeReceiptFiles(id, originalReceipts); } catch { /* Хранилище недоступно. */ }
        }
        save();
        showRecordError('Не удалось сохранить запись или фото. Проверь свободное место в браузере и попробуй снова.');
    } finally {
        setRecordBusy(false);
    }
}

// Просмотр прикреплённых фотографий в отдельном окне.
async function viewReceipts(id) {
    const record = records.find(item => item.id === id);
    if (!record || !record.receiptsCount || $('receiptDialog').open) return;

    $('receiptTitle').textContent = 'Фото чеков · ' + record.work;
    $('receiptGallery').innerHTML = '<div class="empty">Загрузка фотографий…</div>';
    $('receiptDialog').showModal();

    try {
        const files = await getReceiptFiles(id);
        if (!$('receiptDialog').open) return;
        galleryUrls = files.map(file => URL.createObjectURL(file.blob));
        $('receiptGallery').innerHTML = files.map((file, index) => `
            <figure>
                <img src="${esc(galleryUrls[index])}" alt="Фото чека ${index + 1}">
                <figcaption>${esc(file.name)}</figcaption>
            </figure>
        `).join('') || '<div class="empty">Фото не найдено в этом браузере.</div>';
    } catch {
        if ($('receiptDialog').open) {
            $('receiptGallery').innerHTML = '<div class="receipt-error">Не удалось загрузить фотографии.</div>';
        }
    }
}

// ============================================================
// 07. УДАЛЕНИЕ ЗАПИСИ ТО
// ============================================================

// ID выбранной записи до подтверждения; null = ничего не выбрано.
let pendingDelete = null;

function requestDelete(id) {
    const record = records.find(item => item.id === id);
    if (!record) return;

    pendingDelete = id;
    $('deleteSummary').textContent =
        record.work + ' · ' + dateLabel(record.date) + ' · ' + rub(record.cost);
    $('deleteDialog').showModal();
}

async function confirmDelete() {
    if (pendingDelete === null || $('confirmDelete').disabled) return;
    const id = pendingDelete;
    const record = records.find(item => item.id === id);
    if (!record) return;

    $('confirmDelete').disabled = true;
    const before = records;
    let oldPhotos = [];
    let photosDeleted = false;

    try {
        if (record.receiptsCount) {
            oldPhotos = await getReceiptFiles(id);
            await writeReceiptFiles(id, []);
            photosDeleted = true;
        }
        records = records.filter(record => record.id !== id);

        // Пробег автомобиля намеренно не откатывается.
        if (!save()) throw new Error('LocalStorage недоступен');
        render();
        $('deleteDialog').close();
        toast('Запись удалена');
    } catch {
        records = before;
        if (photosDeleted) {
            try { await writeReceiptFiles(id, oldPhotos); } catch { /* Хранилище недоступно. */ }
        }
        save();
        $('deleteDialog').close();
        toast('Не удалось удалить запись. Попробуй снова.');
    } finally {
        $('confirmDelete').disabled = false;
    }
}

// ============================================================
// 08. БАЗА ЗНАНИЙ — ПОИСК, КАТЕГОРИИ И СТАТЬИ
// ============================================================

let filter = 'Все';

function renderArticles() {
    // Set убирает повторяющиеся категории.
    const categories = ['Все', ...new Set(articles.map(article => article.cat))];

    $('filters').innerHTML = categories.map(category => `
        <button class="chip ${filter === category ? 'on' : ''}"
                data-action="filter" data-category="${esc(category)}">
            ${esc(category)}
        </button>
    `).join('');

    const query = $('search').value.trim().toLowerCase();

    // Запоминаем исходный индекс статьи; после фильтрации он не меняется.
    const matching = articles
        .map((article, index) => ({ ...article, index }))
        .filter(article => {
            const matchesCategory = filter === 'Все' || article.cat === filter;
            const text = (article.title + ' ' + article.desc + ' ' + article.cat).toLowerCase();
            return matchesCategory && (!query || text.includes(query));
        });

    $('articles').innerHTML = matching.map(article => `
        <button class="article" data-action="article" data-index="${article.index}">
            <span class="tag">${article.cat}</span>
            <h3>${article.title}</h3>
            <p>${article.desc}</p>
            <span class="read">Читать материал</span>
        </button>
    `).join('') || '<div class="empty">Материал не найден. Попробуй другой запрос.</div>';
}

function setFilter(category) {
    filter = category;
    renderArticles();
}

function showArticle(index) {
    const article = articles[index];
    if (!article) return;
    $('articleTitle').textContent = article.title;
    $('articleBody').textContent = article.body;
    $('articleDialog').showModal();
}

// ============================================================
// 09. КОНСУЛЬТАНТ — ДЕМОНСТРАЦИОННЫЕ СЦЕНАРИИ, НЕ НАСТОЯЩИЙ ИИ
// В будущем здесь будет обращение к серверу и RAG.
// ============================================================

function bubble(text, who, source) {
    const message = document.createElement('div');
    message.className = 'bubble ' + (who === 'user' ? 'user' : '');
    message.textContent = text;

    if (source) {
        const label = document.createElement('small');
        label.textContent = source;
        message.append(label);
    }

    $('messages').append(message);
    // Прокручиваем чат к последнему сообщению.
    $('messages').scrollTop = $('messages').scrollHeight;
}

function send(text) {
    text = text.trim();
    if (!text) return;

    bubble(text, 'user');
    $('query').value = '';

    // Регулярные выражения выбирают сценарий по ключевым словам.
    const query = text.toLowerCase();
    let answer;
    let source = 'Демо-ответ · профиль гаража и локальные материалы';

    if (/масл/.test(query)) {
        const due = oilDue();
        if (due) {
            const interval = due.remaining > 0
                ? 'до следующей замены ' + fmt(due.remaining) + ' км.'
                : 'интервал уже пройден.';

            answer = 'По истории твоего ' + car.model
                + ' последняя замена масла была ' + dateLabel(due.oil.date)
                + ' на ' + fmt(due.oil.mileage) + ' км. Текущий пробег — '
                + fmt(car.mileage) + ' км.\n\nПри условном демо-интервале 8 000 км '
                + interval + ' Уточни реальный регламент в документации для своего двигателя.';
        } else {
            answer = 'В истории нет записи о замене масла. Добавь её с датой и пробегом.';
        }
        source = 'Источник: история ТО · условный демо-интервал';
    } else if (/истори|делали|обслужив|расход|стоимост|то\b/.test(query)) {
        const summary = sorted().map(record =>
            '• ' + record.work + ' — ' + fmt(record.mileage) + ' км, ' + rub(record.cost)
        ).join('\n');

        answer = 'В журнале ' + car.model + ' сейчас ' + records.length
            + ' записей на сумму ' + rub(totalExpenses()) + '.\n\n' + summary;
        source = 'Источник: твоя локальная история ТО';
    } else if (/obd|обд|ошиб|check|чек|диагност/.test(query)) {
        answer = articles[2].body + '\n\nВ этом прототипе OBD-адаптер не подключён.';
        source = 'Источник: демонстрационная база знаний · Диагностика';
    } else if (/модел|двигател|пробег|гараж|машин/.test(query)) {
        answer = 'В твоём гараже: ' + car.model + ', ' + car.body + ', ' + car.year + ' г.'
            + '\nДвигатель: ' + car.engine
            + '\nКоробка: ' + (car.transmission || 'Не указана')
            + '\nТип кузова: ' + (car.bodyType || 'Не указан')
            + '\nЦвет: ' + (car.color || 'Не указан')
            + '\nКомплектация: ' + (car.trim || 'Не указана')
            + '\nПробег: ' + fmt(car.mileage) + ' км.'
            + '\n\nДанные можно изменить в разделе «Гараж».';
    } else {
        answer = 'Пока я работаю по демонстрационным сценариям и не могу достоверно ответить на этот вопрос. '
            + 'Могу показать историю ТО, рассчитанный пример напоминания о масле, профиль автомобиля или материал об OBD. '
            + 'В полноценном MVP здесь будет ИИ с доступом к проверенной документации.';
    }

    bubble(answer, 'assistant', source);
}

function ask(text) {
    openView('assistant');
    send(text);
}

// ============================================================
// 10. ОБРАБОТЧИКИ СОБЫТИЙ — СВЯЗЬ HTML И JS
// ============================================================

// Все кнопки используют data-action. Один обработчик работает даже с
// кнопками, которые были добавлены в HTML позднее через innerHTML.
function handleClick(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const data = button.dataset; // data-view превращается в data.view.

    switch (data.action) {
        case 'navigate': openView(data.view); break;
        case 'edit-car': editCar(); break;
        case 'add-record': addRecord(); break;
        case 'edit-record': return editRecord(Number(data.id));
        case 'view-receipts': return viewReceipts(Number(data.id));
        case 'remove-photo': removeReceiptPhoto(Number(data.index)); break;
        case 'delete-record': requestDelete(Number(data.id)); break;
        case 'filter': setFilter(data.category); break;
        case 'article': showArticle(Number(data.index)); break;
        case 'ask': ask(data.question); break;
        case 'send': send(data.question); break;
        case 'close-dialog':
            if ((data.dialog === 'recordDialog' && recordBusy) ||
                (data.dialog === 'deleteDialog' && $('confirmDelete').disabled)) break;
            $(data.dialog).close();
            break;
    }
}

// Событие submit вызывается при отправке формы, input — при вводе текста.
document.addEventListener('click', handleClick);
$('carForm').addEventListener('submit', saveCar);
$('recordForm').addEventListener('submit', saveRecord);
$('receiptInput').addEventListener('change', addReceiptPhotos);
$('recordDialog').addEventListener('cancel', event => {
    if (recordBusy) event.preventDefault();
});
$('recordDialog').addEventListener('close', () => {
    clearDraftReceipts();
    originalReceipts = [];
    editingRecordId = null;
    attachmentsDirty = false;
    setRecordBusy(false);
});
$('receiptDialog').addEventListener('close', () => {
    galleryUrls.forEach(url => URL.revokeObjectURL(url));
    galleryUrls = [];
    $('receiptGallery').innerHTML = '';
});
$('deleteDialog').addEventListener('cancel', event => {
    if ($('confirmDelete').disabled) event.preventDefault();
});
$('search').addEventListener('input', renderArticles);

$('confirmDelete').addEventListener('click', confirmDelete);
$('deleteDialog').addEventListener('close', () => {
    pendingDelete = null; // Отмена и Esc также сбрасывают выбор.
});

$('chatForm').addEventListener('submit', event => {
    event.preventDefault();
    send($('query').value);
});

// ============================================================
// 11. ЗАПУСК ПРИЛОЖЕНИЯ
// defer в index.html гарантирует, что все элементы уже существуют.
// ============================================================

renderNavigation();
render();
renderArticles();
openView('dashboard');
bubble(
    'Привет, Ильсур! Я твой демо-помощник. Вижу профиль автомобиля и журнал обслуживания. С чего начнём?',
    'assistant'
);
