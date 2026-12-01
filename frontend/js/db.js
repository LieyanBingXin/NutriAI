(function () {
    const DB_NAME = 'nutriai';
    const DB_VERSION = 1;
    const SCHEMA = {
        settings: { keyPath: 'key', autoIncrement: false, indexes: [] },
        weightRecords: { keyPath: 'id', autoIncrement: true, indexes: ['recordDate'] },
        waterIntakes: { keyPath: 'id', autoIncrement: true, indexes: ['recordDate'] },
        foodDiaries: { keyPath: 'id', autoIncrement: true, indexes: ['recordDate', 'mealType'] },
        favoriteRecipes: { keyPath: 'id', autoIncrement: true, indexes: ['recipeName'] },
        recipeBooks: { keyPath: 'id', autoIncrement: true, indexes: ['name'] },
        recommendationRecords: { keyPath: 'id', autoIncrement: true, indexes: [] },
        foodPreferences: { keyPath: 'id', autoIncrement: true, indexes: ['foodName'] },
        userAiPersonas: { keyPath: 'id', autoIncrement: true, indexes: ['tagName'] },
        fridgeItems: { keyPath: 'id', autoIncrement: true, indexes: ['ingredient'] },
        weeklyReports: { keyPath: 'id', autoIncrement: true, indexes: ['weekStart'] }
    };

    let dbPromise = null;

    function open() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(function (resolve, reject) {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function (e) {
                const db = e.target.result;
                Object.keys(SCHEMA).forEach(function (name) {
                    if (db.objectStoreNames.contains(name)) return;
                    const def = SCHEMA[name];
                    const store = db.createObjectStore(name, { keyPath: def.keyPath, autoIncrement: def.autoIncrement });
                    def.indexes.forEach(function (idx) { store.createIndex(idx, idx, { unique: false }); });
                });
            };
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
        });
        return dbPromise;
    }

    function reqP(req) {
        return new Promise(function (resolve, reject) {
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
        });
    }

    async function put(storeName, value) {
        const db = await open();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        return reqP(store.put(value));
    }

    async function get(storeName, key) {
        const db = await open();
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        return reqP(store.get(key));
    }

    async function del(storeName, key) {
        const db = await open();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        return reqP(store.delete(key));
    }

    async function all(storeName) {
        const db = await open();
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        return reqP(store.getAll());
    }

    async function allByIndex(storeName, indexName, value) {
        const db = await open();
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const index = store.index(indexName);
        return reqP(index.getAll(value));
    }

    async function clear(storeName) {
        const db = await open();
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        return reqP(store.clear());
    }

    async function getSetting(key, fallback) {
        const row = await get('settings', key);
        return row ? row.value : fallback;
    }

    async function setSetting(key, value) {
        return put('settings', { key: key, value: value });
    }

    window.DB = {
        open: open,
        put: put,
        get: get,
        del: del,
        all: all,
        allByIndex: allByIndex,
        clear: clear,
        getSetting: getSetting,
        setSetting: setSetting
    };
})();