'use strict';
// db.js 的 IndexedDB 数据层测试：CRUD、索引查询、设置读写、多账户数据隔离。
// 运行：node --test test/

const test = require('node:test');
const assert = require('node:assert');
const { resetAll } = require('./helpers');

test.beforeEach(async () => { await resetAll(); });

test('put/get/del/all 基本 CRUD', async () => {
    const DB = global.window.DB;
    const id = await DB.put('weightRecords', { recordDate: '2026-12-09', weightKg: 60 });
    assert.ok(id != null, '应返回自增主键');

    const got = await DB.get('weightRecords', id);
    assert.strictEqual(got.weightKg, 60);
    assert.strictEqual(got.id, id, 'keyPath 主键应写入记录');

    assert.strictEqual((await DB.all('weightRecords')).length, 1);
    await DB.del('weightRecords', id);
    assert.strictEqual((await DB.all('weightRecords')).length, 0);
});

test('allByIndex：按索引筛选记录', async () => {
    const DB = global.window.DB;
    await DB.put('foodDiaries', { recordDate: '2026-12-09', mealType: '早餐', calories: 300 });
    await DB.put('foodDiaries', { recordDate: '2026-12-09', mealType: '午餐', calories: 600 });
    await DB.put('foodDiaries', { recordDate: '2026-12-10', mealType: '早餐', calories: 320 });

    assert.strictEqual((await DB.allByIndex('foodDiaries', 'recordDate', '2026-12-09')).length, 2);
    assert.strictEqual((await DB.allByIndex('foodDiaries', 'mealType', '早餐')).length, 2);
});

test('getSetting/setSetting：设置持久化与默认值', async () => {
    const DB = global.window.DB;
    await DB.setSetting('k', 'v');
    assert.strictEqual(await DB.getSetting('k', null), 'v');
    assert.strictEqual(await DB.getSetting('missing', 'fallback'), 'fallback');
});

test('多账户数据隔离：不同账户互不可见', async () => {
    const DB = global.window.DB;
    const acc = DB.createAccount('账户B');

    // 默认账户写入一条
    await DB.put('weightRecords', { recordDate: '2026-12-09', weightKg: 60 });

    // 切到账户 B，应为空库
    await DB.switchAccount(acc.id);
    assert.strictEqual((await DB.all('weightRecords')).length, 0);
    await DB.put('weightRecords', { recordDate: '2026-12-09', weightKg: 70 });
    assert.strictEqual((await DB.all('weightRecords')).length, 1);

    // 切回默认账户，原数据仍在，且与 B 互不影响
    await DB.switchAccount('default');
    const rows = await DB.all('weightRecords');
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].weightKg, 60);
});