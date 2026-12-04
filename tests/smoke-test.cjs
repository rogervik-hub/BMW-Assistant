/*
 * Проверка логики приложения через Node.js.
 * Имитирует DOM и LocalStorage; не заменяет проверку в реальном браузере.
 * Запуск: node tests/smoke-test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const dist = path.join(__dirname, '../dist');
const elements = new Map();

function makeElement(id = '') {
    return {
        id,
        innerHTML: '',
        textContent: '',
        value: '',
        hidden: false,
        open: false,
        dataset: {},
        children: [],
        listeners: {},
        elements: Object.fromEntries([
            'model', 'body', 'year', 'engine', 'mileage', 'bodyType',
            'transmission', 'color', 'trim', 'date', 'work', 'cost', 'note'
        ].map(name => [name, { value: '' }])),
        reset() {},
        showModal() { this.open = true; },
        close() { this.open = false; this.listeners.close?.(); },
        addEventListener(event, listener) { this.listeners[event] = listener; },
        append(child) { this.children.push(child); },
        classList: { toggle() {} },
        setAttribute() {},
        removeAttribute() {}
    };
}

function get(id) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
}

const screenIds = ['dashboard', 'garage', 'history', 'knowledge', 'assistant'];
const navButtons = screenIds.map(view => ({ ...makeElement(), dataset: { view } }));
const document = {
    listeners: {},
    getElementById: get,
    querySelectorAll(selector) {
        if (selector === '.view') return screenIds.map(get);
        if (selector === '#nav button') return navButtons;
        return [];
    },
    createElement() { return makeElement(); },
    addEventListener(event, listener) { this.listeners[event] = listener; }
};

// Simulate a saved car from version 1 (before additional fields existed).
const saved = new Map([
    ['ba-car-v1', JSON.stringify({
        model: 'My BMW', body: 'E90', year: 2010,
        engine: 'N52', mileage: 121000
    })]
]);

const context = vm.createContext({
    document,
    localStorage: {
        getItem: key => saved.get(key),
        setItem: (key, value) => saved.set(key, value)
    },
    window: { scrollTo() {} },
    setTimeout() { return 1; },
    clearTimeout() {},
    FormData: function (target) { return Object.entries(target.values); },
    Intl,
    Date,
    console,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }
});

for (const file of ['data.js', 'storage.js', 'receipts.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(dist, 'js', file), 'utf8'), context);
}
const evaluate = code => vm.runInContext(code, context);
const click = dataset => document.listeners.click({
    target: { closest: () => ({ dataset }) }
});
const submit = (id, values) => get(id).listeners.submit({
    preventDefault() {},
    target: { values }
});

assert.equal(evaluate('car.model'), 'My BMW');
assert.equal(evaluate('car.transmission'), '');
assert.equal(get('total').textContent, '30\u00a0700 ₽');
assert(get('fullHistory').innerHTML.includes('data-id="1"'));

click({ action: 'navigate', view: 'history' });
assert.equal(get('title').textContent, 'История обслуживания');
assert.equal(get('history').hidden, false);
assert.equal(get('dashboard').hidden, true);

click({ action: 'delete-record', id: '1' });
assert.equal(get('deleteDialog').open, true);
click({ action: 'close-dialog', dialog: 'deleteDialog' });
assert.equal(evaluate('records.length'), 3);

click({ action: 'delete-record', id: '1' });
get('confirmDelete').listeners.click();
assert.equal(evaluate('records.length'), 2);
assert.equal(get('total').textContent, '21\u00a0000 ₽');
assert.equal(evaluate('oilDue()'), null);
assert.equal(JSON.parse(saved.get('ba-history-v1')).length, 2);
assert.equal(evaluate('car.mileage'), 121000);

click({ action: 'edit-car' });
assert.equal(get('carDialog').open, true);
assert.equal(get('carForm').elements.model.value, 'My BMW');

submit('carForm', {
    model: 'BMW 330i', body: 'G20', year: '2021', engine: 'B48',
    mileage: '120000', bodyType: 'Седан',
    transmission: 'Автоматическая (АКПП)', color: 'Black Sapphire',
    trim: 'M Sport'
});
assert.equal(evaluate('car.trim'), 'M Sport');
assert(get('carDetails').innerHTML.includes('Black Sapphire'));
assert.equal(JSON.parse(saved.get('ba-car-v1')).transmission, 'Автоматическая (АКПП)');

click({ action: 'add-record' });
assert.equal(get('recordDialog').open, true);
assert.match(get('recordForm').elements.date.value, /^\d{4}-\d{2}-\d{2}$/);
submit('recordForm', {
    work: 'Замена масла', date: '2026-12-01', mileage: '122000',
    cost: '8500', note: '<script>Тест</script>'
});
assert.equal(evaluate('records.length'), 3);
assert.equal(evaluate('oilDue().remaining'), 8000);
assert.equal(evaluate('car.mileage'), 122000);
assert.equal(get('total').textContent, '29\u00a0500 ₽');
assert(get('fullHistory').innerHTML.includes('&lt;script&gt;Тест&lt;/script&gt;'));

click({ action: 'filter', category: 'Диагностика' });
assert(get('articles').innerHTML.includes('OBD'));
assert(!get('articles').innerHTML.includes('Разумный бюджет'));
get('search').value = 'Check Engine';
get('search').listeners.input();
assert(get('articles').innerHTML.includes('Check Engine'));
assert(!get('articles').innerHTML.includes('Что такое OBD'));

click({ action: 'article', index: '2' });
assert.equal(get('articleDialog').open, true);
assert.equal(get('articleTitle').textContent, 'Что такое OBD-диагностика');

click({ action: 'ask', question: 'Когда мне менять масло?' });
assert.equal(get('assistant').hidden, false);
assert.match(get('messages').children.at(-1).textContent, /8\s000 км/);
click({ action: 'send', question: 'Какая история ТО?' });
assert.match(get('messages').children.at(-1).textContent, /29\s500 ₽/);
click({ action: 'send', question: 'Что такое OBD?' });
assert.match(get('messages').children.at(-1).textContent, /адаптер не подключён/);

async function testEditingAndPhotos() {
    // Здесь проверяем поведение интерфейса и связь ID с фото.
    // Реальные транзакции IndexedDB проверены отдельно в Chrome.
    const filesById = new Map();
    context.mockGet = async id => filesById.get(id) || [];
    context.mockWrite = async (id, files) => {
        if (files.length) filesById.set(id, files);
        else filesById.delete(id);
    };
    evaluate('getReceiptFiles = mockGet; writeReceiptFiles = mockWrite');

    const id = evaluate('records.find(r => r.work === "Замена масла").id');
    await click({ action: 'edit-record', id: String(id) });
    assert.equal(get('recordForm').elements.work.value, 'Замена масла');
    assert.equal(get('recordTitle').textContent, 'Редактировать запись ТО');

    const photo = { name: 'receipt.png', type: 'image/png', size: 20 };
    get('receiptInput').listeners.change({ target: { files: [photo], value: '' } });
    assert.match(get('receiptCounter').textContent, /1 \/ 8/);
    await submit('recordForm', {
        work: 'Замена масла', date: '2026-12-01',
        mileage: '122000', cost: '9900', note: 'Редактирование'
    });
    assert.equal(evaluate('records.length'), 3);
    assert.equal(evaluate('records.find(r => r.id === ' + id + ').receiptsCount'), 1);
    assert.equal(filesById.get(id)[0].name, 'receipt.png');
    assert.match(get('total').textContent, /30\s900 ₽/);
    assert(get('fullHistory').innerHTML.includes('Фото чеков · 1'));

    await click({ action: 'view-receipts', id: String(id) });
    assert(get('receiptDialog').open);
    assert(get('receiptGallery').innerHTML.includes('receipt.png'));
    click({ action: 'close-dialog', dialog: 'receiptDialog' });

    await click({ action: 'edit-record', id: String(id) });
    assert.equal(evaluate('draftReceipts.length'), 1);
    click({ action: 'remove-photo', index: '0' });
    click({ action: 'close-dialog', dialog: 'recordDialog' });
    assert.equal(filesById.get(id).length, 1); // Отмена не удаляет фото.

    await click({ action: 'edit-record', id: String(id) });
    click({ action: 'remove-photo', index: '0' });
    await submit('recordForm', {
        work: 'Замена масла', date: '2026-12-01',
        mileage: '122000', cost: '9900', note: 'Редактирование'
    });
    assert(!filesById.has(id));
    assert.equal(evaluate('records.find(r => r.id === ' + id + ').receiptsCount'), 0);
    assert(!get('fullHistory').innerHTML.includes('Фото чеков · 1'));

    console.log('PASS: navigation, migration, car, history, edit, receipts, cancel, storage, totals, reminders and consultant.');
}

testEditingAndPhotos().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
