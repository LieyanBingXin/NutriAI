'use strict';
// 回归测试：DOM dataset 取出来的 id 一定是字符串，
// 必须与 IndexedDB 自增数字主键等价，否则「推荐历史」详情打不开、删除无效。
// 运行：node --test test/

const test = require('node:test');
const assert = require('node:assert');
const { resetAll } = require('./helpers');

test.beforeEach(async () => { await resetAll(); });

test('推荐历史：字符串 id 也能查看详情（列表 → 详情）', async () => {
    const L = global.window.LocalApi;
    await L.saveHistory({ gender: 'MALE' }, { summary: '测试推荐摘要', recipes: [{ name: '菜A' }] }, 'deepseek');

    const list = await L.listHistory(0, 10);
    assert.strictEqual(list.code, 200);
    assert.strictEqual(list.data.content.length, 1);

    // 模拟 app.js：data-id="${h.id}" → dataset.id 永远是字符串
    const domId = String(list.data.content[0].id);
    const detail = await L.getHistoryDetail(domId);
    assert.strictEqual(detail.code, 200, '字符串 id 应该能取到详情，实际返回：' + JSON.stringify(detail));
    assert.ok(detail.data && detail.data.recommendation, '详情应包含推荐内容');
    assert.strictEqual(detail.data.recommendation.summary, '测试推荐摘要');
});

test('推荐历史：字符串 id 也能真正删除', async () => {
    const L = global.window.LocalApi;
    await L.saveHistory({ gender: 'MALE' }, { summary: '待删除', recipes: [] }, 'deepseek');
    const list = await L.listHistory(0, 10);
    const domId = String(list.data.content[0].id);

    const del = await L.deleteHistory(domId);
    assert.strictEqual(del.code, 200);

    const after = await L.listHistory(0, 10);
    assert.strictEqual(after.data.totalElements, 0, '删除后列表应为空，实际仍有 ' + after.data.totalElements + ' 条');
});

test('其它列表：字符串 id 删除同样生效（日记/体重/饮水/收藏/食谱本）', async () => {
    const L = global.window.LocalApi;
    const t = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();

    const diary = await L.addDiary({ recordDate: t, mealType: '午餐', foodName: '米饭', calories: 200 });
    await L.deleteDiary(String(diary.data.id));
    const daily = await L.diaryDaily(t);
    assert.strictEqual(daily.data.totalItems, 0, '日记删除应生效');

    const w = await L.addWeight({ recordDate: '2026-01-01', weightKg: 70 });
    await L.deleteWeight(String(w.data.id));
    const ws = await L.weightStats();
    assert.strictEqual(ws.data.totalRecords, 0, '体重删除应生效');

    const water = await L.addWater({ recordDate: '2026-01-02', amountMl: 300 });
    await L.deleteWater(String(water.data.id));
    const wstats = await L.waterStats();
    assert.strictEqual(wstats.data.totalRecords, 0, '饮水删除应生效');

    const fav = await L.addFavorite('番茄炒蛋', '{}', '测试收藏');
    await L.removeFavorite(String(fav.data.id));
    const favs = await L.listFavorites(0, 10);
    assert.strictEqual(favs.data.totalElements, 0, '收藏删除应生效');

    const rb = await L.saveRecipeBook({ name: '番茄炒蛋', calories: 200 });
    await L.deleteRecipeBook(String(rb.data.id));
    const books = await L.listRecipeBook(0, 10);
    assert.strictEqual(books.data.totalElements, 0, '食谱本删除应生效');
});
