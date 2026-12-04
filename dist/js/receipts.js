/*
 * BMW Assistant — фотографии чеков.
 * IndexedDB умеет хранить двоичные файлы (Blob) без преобразования в текст.
 * Фотографии остаются на устройстве, а не отправляются на сервер.
 */

const MAX_RECEIPTS = 8;
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const RECEIPT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

let receiptDatabase;

// База создаётся при первом обращении к фотографиям.
function openReceiptDatabase() {
    if (!receiptDatabase) {
        receiptDatabase = new Promise((resolve, reject) => {
            if (!globalThis.indexedDB) {
                reject(new Error('IndexedDB недоступна'));
                return;
            }

            const request = indexedDB.open('bmw-assistant-receipts', 1);

            request.onupgradeneeded = () => {
                request.result.createObjectStore('receipts', { keyPath: 'recordId' });
            };
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => {
                    db.close();
                    receiptDatabase = null;
                };
                resolve(db);
            };
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('База занята другой вкладкой'));
        }).catch(error => {
            receiptDatabase = null;
            throw error;
        });
    }
    return receiptDatabase;
}

// Читаем все фото, относящиеся к одной записи ТО.
async function getReceiptFiles(recordId) {
    const db = await openReceiptDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('receipts', 'readonly');
        const request = transaction.objectStore('receipts').get(recordId);
        request.onsuccess = () => resolve(request.result?.files || []);
        request.onerror = () => reject(request.error);
        transaction.onabort = () => reject(transaction.error);
    });
}

// Одной транзакцией заменяем список фотографий или удаляем его целиком.
async function writeReceiptFiles(recordId, files) {
    const db = await openReceiptDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('receipts', 'readwrite');
        const store = transaction.objectStore('receipts');

        if (files.length) {
            store.put({ recordId, files });
        } else {
            store.delete(recordId);
        }

        // Ждём завершения транзакции, а не только отдельного запроса.
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });
}

function receiptFileProblem(file) {
    if (!RECEIPT_TYPES.has(file.type)) return 'Нужен JPG, PNG, WebP, GIF или AVIF.';
    if (!file.size) return 'Файл пуст.';
    if (file.size > MAX_RECEIPT_BYTES) return 'Размер файла больше 10 МБ.';
    return '';
}
