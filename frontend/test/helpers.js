'use strict';
// 单机版前端测试环境引导。
// 补齐浏览器三件套（window / localStorage / indexedDB），再用 vm 加载
// db.js 与 localApi.js 两个 IIFE，暴露 window.DB / window.LocalApi。
// 注意：localStorage 用 Map 垫片，indexedDB 用 fake-indexeddb 纯内存实现。

const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { indexedDB, IDBKeyRange } = require('fake-indexeddb');

// db.js SCHEMA 里声明的全部对象仓库，resetAll 时统一清空
const STORES = [
    'settings', 'weightRecords', 'waterIntakes', 'foodDiaries',
    'favoriteRecipes', 'recipeBooks', 'recommendationRecords',
    'foodPreferences', 'userAiPersonas', 'fridgeItems', 'weeklyReports'
];

function makeLocalStorage() {
    const store = new Map();
    return {
        getItem(k) { return store.has(k) ? store.get(k) : null; },
        setItem(k, v) { store.set(k, String(v)); },
        removeItem(k) { store.delete(k); },
        clear() { store.clear(); },
        key(i) { const ks = Array.from(store.keys()); return i < ks.length ? ks[i] : null; },
        get length() { return store.size; }
    };
}

let bootstrapped = false;

function loadEnv() {
    if (bootstrapped) return;
    global.window = global;
    global.localStorage = makeLocalStorage();
    global.indexedDB = indexedDB;
    global.IDBKeyRange = IDBKeyRange;
    // localApi.js 用 fetch 读取本地食物库；测试环境里把相对路径映射到磁盘文件
    global.fetch = async function (url) {
        const file = path.join(__dirname, '..', String(url));
        if (!fs.existsSync(file)) {
            return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
        }
        const text = fs.readFileSync(file, 'utf8');
        return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
    };

    const dbCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8');
    vm.runInThisContext(dbCode, { filename: 'db.js' });
    const apiCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'localApi.js'), 'utf8');
    vm.runInThisContext(apiCode, { filename: 'localApi.js' });
    bootstrapped = true;
}

// 每个用例前调用：重置 localStorage 账户表、切回默认账户、清空所有仓库、
// 并重跑 LocalApi.init() 把默认画像/模型设置补齐。
async function resetAll() {
    loadEnv();
    const DB = global.window.DB;
    const LocalApi = global.window.LocalApi;

    global.localStorage.clear();
    DB.ensureDefaultAccount();
    await DB.switchAccount('default');
    for (const s of STORES) {
        try { await DB.clear(s); } catch (e) { /* 空仓库首次打开即可 */ }
    }
    await LocalApi.init();
}

module.exports = { loadEnv, resetAll, makeLocalStorage, STORES };