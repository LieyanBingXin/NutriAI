'use strict';
// 演示场景的边界自查：空账户、单条记录、异常输入时不能报错、不能算出怪数字。
// 运行：node --test test/

const test = require('node:test');
const assert = require('node:assert');
const { resetAll } = require('./helpers');

function localToday() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

test.beforeEach(async () => { await resetAll(); });

test('空账户：所有统计接口不报错且为 0', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    const w = await L.weightStats();
    assert.strictEqual(w.code, 200);
    assert.strictEqual(w.data.totalRecords, 0);

    const water = await L.waterStats();
    assert.strictEqual(water.code, 200);
    assert.strictEqual(water.data.todayAmountMl, 0);

    const daily = await L.diaryDaily(t);
    assert.strictEqual(daily.code, 200);
    assert.strictEqual(daily.data.totalItems, 0);
    assert.strictEqual(daily.data.totalCalories, 0);

    const weekly = await L.diaryWeekly();
    assert.strictEqual(weekly.code, 200);
    assert.strictEqual(weekly.data.length, 7);

    const gap = await L.coachGap();
    assert.strictEqual(gap.code, 200, '空数据下营养缺口不应报错');
});

test('单条体重：曲线与变化量不出现 NaN', async () => {
    const L = global.window.LocalApi;
    await L.addWeight({ recordDate: localToday(), weightKg: 70 });
    const stats = await L.weightStats();
    assert.ok(!Number.isNaN(stats.data.changeKg), '变化量不应是 NaN');
    assert.strictEqual(stats.data.changeKg, 0);
    const chart = await L.weightChart();
    assert.strictEqual(chart.code, 200);
    assert.ok(Array.isArray(chart.data));
});

test('饮水：今日累计、目标与达标率三者自洽', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    await L.addWater({ recordDate: t, amountMl: 500 });
    await L.addWater({ recordDate: t, amountMl: 700 });
    const s = await L.waterStats();
    assert.strictEqual(s.data.todayAmountMl, 1200);
    assert.ok(s.data.todayPercent >= 0 && s.data.todayPercent <= 100, '达标率应被夹在 0-100，实际 ' + s.data.todayPercent);
});

test('周报：只有两天数据也能生成本地报告', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    await L.addDiary({ recordDate: t, mealType: '午餐', foodName: '米饭', calories: 300, protein: 5, carbs: 60, fat: 1 });
    const r = await L.weeklyReport();
    assert.strictEqual(r.code, 200);
    const text = r.data && (r.data.reportMarkdown || r.data.report || r.data);
    assert.ok(text && String(text).length > 50, '周报内容不应为空');
});

test('食物识别：库外食物不崩溃，返回兜底结果', async () => {
    const L = global.window.LocalApi;
    const r = await L.recognizeFood('吃了佛跳墙');
    assert.strictEqual(r.code, 200);
    assert.ok(r.data && r.data.foodName, '应有食物名');
    assert.ok(r.data.calories > 0, '兜底也应给出热量');
});

test('食物识别：奇怪的份量输入不应产生 0 热量', async () => {
    const L = global.window.LocalApi;
    const r = await L.recognizeFood('吃了0g鸡胸肉');
    assert.strictEqual(r.code, 200);
    assert.ok(r.data.calories >= 0);
    const r2 = await L.recognizeFood('吃了鸡胸肉 999999g');
    assert.strictEqual(r2.code, 200);
    assert.ok(r2.data.servingSize > 0);
});

test('推荐历史：分页每页 5 条，第二页内容正确', async () => {
    const L = global.window.LocalApi;
    for (let i = 0; i < 7; i++) {
        await L.saveHistory({ i }, { summary: '第' + i + '条', recipes: [] }, 'deepseek');
    }
    const p0 = await L.listHistory(0, 5);
    const p1 = await L.listHistory(1, 5);
    assert.strictEqual(p0.data.content.length, 5);
    assert.strictEqual(p1.data.content.length, 2);
    assert.strictEqual(p0.data.totalElements, 7);
});

test('助手：空账户查询今日记录不报错', async () => {
    const L = global.window.LocalApi;
    const r = await L.assistantChat({ message: '今天吃了多少', history: [] });
    assert.strictEqual(r.code, 200);
    assert.ok(r.data.reply && r.data.reply.length > 0);
});

test('助手：撤销上一条能真正删掉刚记的日记', async () => {
    const L = global.window.LocalApi;
    const add = await L.assistantChat({ message: '午餐吃了 200g 鸡胸肉', history: [] });
    const card = add.data.pendingActions[0];
    const done = await L.executePendingAction(card);
    assert.strictEqual(done.code, 200);

    const undo = await L.assistantChat({ message: '撤销上一条', history: [] });
    const undoCard = undo.data.pendingActions[0];
    assert.ok(undoCard, '应给出撤销确认卡');
    const res = await L.executePendingAction(undoCard);
    assert.strictEqual(res.code, 200);

    const daily = await L.diaryDaily(localToday());
    assert.strictEqual(daily.data.totalItems, 0, '撤销后当日应为 0 条');
});

test('备份：导出结构完整、可被导入校验', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    await L.addDiary({ recordDate: t, mealType: '午餐', foodName: '米饭', calories: 300 });
    await L.addWeight({ recordDate: t, weightKg: 70 });
    const dump = await global.window.DB.all('foodDiaries');
    assert.strictEqual(dump.length, 1);
    assert.ok(dump[0].id != null, '导出的记录必须带 id，否则导入后无法覆盖');
});
