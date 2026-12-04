/*
 * BMW Assistant — хранилище.
 * Здесь хранится состояние автомобиля и история обслуживания.
 * В будущем этот слой можно заменить запросами к API C# / ASP.NET Core.
 */

// Не меняем ключи: старые записи из предыдущих версий остаются доступными.
const CAR_STORAGE_KEY = 'ba-car-v1';
const HISTORY_STORAGE_KEY = 'ba-history-v1';

// LocalStorage хранит строки. JSON.parse превращает строку обратно в объект.
function load(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        // Например, данные повреждены или браузер запретил хранилище.
        return fallback;
    }
}

// Поля по умолчанию обеспечивают совместимость со старым профилем.
let car = {
    bodyType: '',
    transmission: '',
    color: '',
    trim: '',
    ...load(CAR_STORAGE_KEY, { ...DEFAULT_CAR })
};

// Копируем демонстрационные записи, чтобы не изменять исходный массив.
let records = load(
    HISTORY_STORAGE_KEY,
    DEFAULT_RECORDS.map(record => ({ ...record }))
);

// JSON.stringify преобразует объекты и массивы в строки для LocalStorage.
function save() {
    try {
        localStorage.setItem(CAR_STORAGE_KEY, JSON.stringify(car));
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
        return true;
    } catch {
        // Интерфейс работает и при недоступном хранилище,
        // но изменения не переживут перезагрузку страницы.
        return false;
    }
}
