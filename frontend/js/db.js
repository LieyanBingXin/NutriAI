(function () {
    const DB_VERSION = 1;
    const ACCOUNTS_KEY = 'nutriai_accounts_v1';
    const CURRENT_ACCOUNT_KEY = 'nutriai_current_account_v1';
    const DEFAULT_ACCOUNT_ID = 'default';

    // 账户列表存 localStorage，跨数据库共享；默认账户沿用旧库名 nutrai，保证老用户升级后数据不丢
    function readAccounts() {
        try {
            const arr = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function writeAccounts(arr) {
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(arr));
    }
    function currentAccountId() {
        return localStorage.getItem(CURRENT_ACCOUNT_KEY) || '';
    }
    function setCurrentAccountId(id) {
        localStorage.setItem(CURRENT_ACCOUNT_KEY, id || '');
    }
    function dbNameFor(accountId) {
        return (accountId && accountId !== DEFAULT_ACCOUNT_ID) ? ('nutriai_' + accountId) : 'nutriai';
    }
    function listAccounts() {
        const cur = currentAccountId();
        return readAccounts().map(function (a) {
            return Object.assign({}, a, { current: a.id === cur });
        });
    }
    function currentAccount() {
        const cur = currentAccountId();
        return readAccounts().find(function (a) { return a.id === cur; }) || null;
    }
    function ensureDefaultAccount() {
        let accounts = readAccounts();
        if (accounts.length === 0) {
            accounts = [{ id: DEFAULT_ACCOUNT_ID, displayName: '我', createdAt: new Date().toISOString() }];
            writeAccounts(accounts);
        }
        let cur = currentAccountId();
        if (!cur || !accounts.some(function (a) { return a.id === cur; })) {
            cur = accounts[0].id;
            setCurrentAccountId(cur);
        }
        return cur;
    }
    function createAccount(displayName) {
        const name = String(displayName || '').trim();
        if (!name) return null;
        const accounts = readAccounts();
        const id = 'acc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const acc = { id: id, displayName: name, createdAt: new Date().toISOString() };
        accounts.push(acc);
        writeAccounts(accounts);
        return acc;
    }
    function updateAccountName(accountId, displayName) {
        const name = String(displayName || '').trim();
        if (!accountId || !name) return false;
        const accounts = readAccounts();
        const acc = accounts.find(function (a) { return a.id === accountId; });
        if (!acc) return false;
        acc.displayName = name;
        writeAccounts(accounts);
        return true;
    }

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
    let dbName = null;

    async function switchAccount(id) {
        if (!id) return;
        if (dbPromise) {
            try { const db = await dbPromise; db.close(); } catch (e) {}
            dbPromise = null;
        }
        dbName = null;
        setCurrentAccountId(id);
    }

    function open() {
        const name = dbNameFor(currentAccountId());
        if (dbPromise && dbName === name) return dbPromise;
        if (dbPromise) {
            dbPromise.then(function (db) { try { db.close(); } catch (e) {} });
            dbPromise = null;
        }
        dbName = name;
        dbPromise = new Promise(function (resolve, reject) {
            const req = indexedDB.open(name, DB_VERSION);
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
        setSetting: setSetting,
        switchAccount: switchAccount,
        ensureDefaultAccount: ensureDefaultAccount,
        listAccounts: listAccounts,
        currentAccountId: currentAccountId,
        currentAccount: currentAccount,
        createAccount: createAccount,
        updateAccountName: updateAccountName
    };
})();