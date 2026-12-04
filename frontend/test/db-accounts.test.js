'use strict';
// 多账户核心逻辑测试（db.js 的 localStorage 层）
// 运行：node --test test/
// 说明：db.js 是 IIFE，通过 window.DB 暴露；这里 mock localStorage 与 window，
//       只测账户管理逻辑，不触达 IndexedDB（数据隔离由真实库名映射保证，见 dbNameFor）。

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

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

function loadDb() {
    const ls = makeLocalStorage();
    global.window = {};
    global.localStorage = ls;
    const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'db.js'), 'utf8');
    vm.runInThisContext(code, { filename: 'db.js' });
    return { DB: global.window.DB, ls };
}

test('ensureDefaultAccount：无账户时创建默认账户「我」', () => {
    const { DB } = loadDb();
    const id = DB.ensureDefaultAccount();
    assert.strictEqual(id, 'default');
    const list = DB.listAccounts();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].id, 'default');
    assert.strictEqual(list[0].displayName, '我');
    assert.strictEqual(list[0].current, true);
});

test('ensureDefaultAccount：已有账户时不重复创建', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    DB.ensureDefaultAccount();
    assert.strictEqual(DB.listAccounts().length, 1);
});

test('createAccount：创建新账户并加入列表', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    const acc = DB.createAccount('测试账户');
    assert.ok(acc && acc.id);
    assert.ok(acc.id !== 'default');
    assert.strictEqual(acc.displayName, '测试账户');
    assert.strictEqual(DB.listAccounts().length, 2);
});

test('createAccount：空名称/纯空白返回 null', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    assert.strictEqual(DB.createAccount(''), null);
    assert.strictEqual(DB.createAccount('   '), null);
    assert.strictEqual(DB.listAccounts().length, 1);
});

test('switchAccount：切换后 currentAccountId 更新、current 标记迁移', async () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    const acc = DB.createAccount('账户B');
    await DB.switchAccount(acc.id);
    assert.strictEqual(DB.currentAccountId(), acc.id);
    const list = DB.listAccounts();
    assert.strictEqual(list.find(a => a.id === acc.id).current, true);
    assert.strictEqual(list.find(a => a.id === 'default').current, false);
});

test('updateAccountName：重命名成功', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    const acc = DB.createAccount('旧名');
    assert.strictEqual(DB.updateAccountName(acc.id, '新名'), true);
    assert.strictEqual(DB.listAccounts().find(a => a.id === acc.id).displayName, '新名');
});

test('updateAccountName：空名称或不存在的账户返回 false', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    assert.strictEqual(DB.updateAccountName('default', '   '), false);
    assert.strictEqual(DB.updateAccountName('not_exist', 'x'), false);
});

test('listAccounts：current 标记只落在当前账户上', () => {
    const { DB } = loadDb();
    DB.ensureDefaultAccount();
    const acc = DB.createAccount('账户B');
    const before = DB.listAccounts();
    assert.strictEqual(before.filter(a => a.current).length, 1);
    assert.strictEqual(before.find(a => a.current).id, 'default');
    DB.switchAccount(acc.id);
    const after = DB.listAccounts();
    assert.strictEqual(after.filter(a => a.current).length, 1);
    assert.strictEqual(after.find(a => a.current).id, acc.id);
});