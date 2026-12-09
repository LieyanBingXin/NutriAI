'use strict';
// localApi.js 单机版核心业务逻辑测试：
// 体重覆盖、饮水累加、餐别归一化、营养汇总、偏好、目标计算、收藏、冰箱、食谱本、推荐历史。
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

test('体重：同一天重复记录覆盖而非新增', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    const w1 = await L.addWeight({ recordDate: t, weightKg: 60 });
    const w2 = await L.addWeight({ recordDate: t, weightKg: 62 });
    assert.strictEqual(w1.code, 200);
    assert.strictEqual(w2.data.weightKg, 62);
    assert.strictEqual(w1.data.id, w2.data.id, '同一天应更新同一条记录');

    const stats = await L.weightStats();
    assert.strictEqual(stats.data.totalRecords, 1);
    assert.strictEqual(stats.data.currentWeight, 62);
});

test('饮水：同一天多次记录累加', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    const r1 = await L.addWater({ recordDate: t, amountMl: 500 });
    const r2 = await L.addWater({ recordDate: t, amountMl: 300 });
    assert.strictEqual(r1.data.id, r2.data.id, '同一天应累加到同一条');
    assert.strictEqual(r2.data.amountMl, 800);

    const stats = await L.waterStats();
    assert.strictEqual(stats.data.todayAmountMl, 800);
    assert.strictEqual(stats.data.totalRecords, 1);
});

test('饮食日记：餐别归一化与每日营养汇总', async () => {
    const L = global.window.LocalApi;
    const t = localToday();
    await L.saveProfile({ dailyCalorieGoal: 2000 });
    await L.addDiary({ recordDate: t, mealType: '早', calories: 300, protein: 10, carbs: 40, fat: 5 });

    const daily = await L.diaryDaily(t);
    assert.strictEqual(daily.data.items[0].mealType, '早餐');
    assert.strictEqual(daily.data.totalItems, 1);
    assert.strictEqual(daily.data.totalCalories, 300);
    assert.strictEqual(daily.data.caloriePercent, 15);

    const week = await L.diaryWeekly();
    assert.strictEqual(week.data.length, 7);
});

test('偏好：LIKE 写入、NEUTRAL 删除、非法值拒绝', async () => {
    const L = global.window.LocalApi;
    await L.setPreference('西兰花', '蔬菜', 'LIKE');
    let ctx = await L.buildPreferenceContext();
    assert.ok(ctx.includes('西兰花'));

    await L.setPreference('西兰花', '蔬菜', 'NEUTRAL');
    ctx = await L.buildPreferenceContext();
    assert.strictEqual(ctx, '', '删除后应无偏好上下文');

    const bad = await L.setPreference('x', '', 'FOO');
    assert.strictEqual(bad.code, 500);
});

test('目标计算：Mifflin-St Jeor 男女公式与减脂调整', async () => {
    const L = global.window.LocalApi;
    const base = { age: 30, heightCm: 180, weightKg: 70, activityLevel: 'MODERATE' };

    const male = await L.calculateGoals({ ...base, gender: 'MALE', healthGoal: 'MAINTAIN' });
    assert.strictEqual(male.data.bmr, 1680);
    assert.strictEqual(male.data.recommendedCalories, 2604);

    const female = await L.calculateGoals({ ...base, gender: 'FEMALE', healthGoal: 'MAINTAIN' });
    assert.strictEqual(female.data.bmr, 1514);

    const lose = await L.calculateGoals({ ...base, gender: 'MALE', healthGoal: 'LOSE_WEIGHT' });
    assert.strictEqual(lose.data.recommendedCalories, 2104);
});

test('收藏：重复收藏返回失败', async () => {
    const L = global.window.LocalApi;
    const a = await L.addFavorite('番茄炒蛋', '{}', '好吃');
    assert.strictEqual(a.code, 200);

    const dup = await L.addFavorite('番茄炒蛋', '{}', '好吃');
    assert.strictEqual(dup.code, 500);

    assert.strictEqual((await L.checkFavorite('番茄炒蛋')).data, true);
});

test('冰箱：去重、解析数量、过滤噪音', async () => {
    const L = global.window.LocalApi;
    const added = await L.fridgeRemember(['西红柿', '西红柿', '500g 牛肉', '帮我推荐几个菜']);
    assert.strictEqual(added.data, 2);

    const items = await L.fridgeListItems();
    assert.strictEqual(items.data.length, 2);
    const beef = items.data.find((i) => i.ingredient === '500g 牛肉');
    assert.strictEqual(beef.amountGram, 500);
    assert.strictEqual(beef.unit, 'g');
});

test('食谱本：空名校验、餐别归一化、一键记入日记', async () => {
    const L = global.window.LocalApi;
    const empty = await L.saveRecipeBook({ name: '   ' });
    assert.strictEqual(empty.code, 500);

    const saved = await L.saveRecipeBook({ name: ' 番茄炒蛋 ', mealType: '午餐', calories: 300 });
    assert.strictEqual(saved.data.name, '番茄炒蛋');
    assert.strictEqual(saved.data.mealType, 'lunch');

    const used = await L.useRecipe(saved.data.id);
    assert.strictEqual(used.data.foodName, '番茄炒蛋');

    const page = await L.diaryPage(null, 0, 20);
    assert.strictEqual(page.data.totalElements, 1);
});

test('推荐历史：落库、摘要解析、详情读取', async () => {
    const L = global.window.LocalApi;
    const rec = await L.saveHistory({ foo: 1 }, { summary: '摘要', recipes: [{ a: 1 }, { a: 2 }] }, 'deepseek');

    const list = await L.listHistory(0, 10);
    assert.strictEqual(list.data.totalElements, 1);
    assert.strictEqual(list.data.content[0].summary, '摘要');
    assert.strictEqual(list.data.content[0].recipesCount, 2);

    const detail = await L.getHistoryDetail(rec.id);
    assert.strictEqual(detail.data.recommendation.summary, '摘要');
});