'use strict';
// 回归测试：AI 助手/日记里的「食物识别」必须尊重用户说的份量，
// 不能不管说什么都记成 100g。同时验证餐次与常见计量单位。
// 运行：node --test test/

const test = require('node:test');
const assert = require('node:assert');
const { resetAll } = require('./helpers');

test.beforeEach(async () => { await resetAll(); });

async function rec(text) {
    const data = await global.window.LocalApi.recognizeFood(text);
    assert.strictEqual(data.code, 200, '识别失败：' + text);
    return data.data;
}

test('份量：克数写在中间也要生效（不再固定 100g）', async () => {
    const r = await rec('午餐吃了 200g 鸡胸肉');
    assert.strictEqual(r.foodName, '鸡胸肉');
    assert.strictEqual(r.servingSize, 200, '应记 200g，实际 ' + r.servingSize);
    assert.strictEqual(Math.round(r.calories), 266, '200g 鸡胸肉应约 266 kcal');
    assert.strictEqual(r.mealType, '午餐', '应尊重句子里说的餐次');
});

test('份量：克数写在开头同样生效', async () => {
    const a = await rec('200g 鸡胸肉');
    const b = await rec('鸡胸肉 200g');
    assert.strictEqual(a.servingSize, 200);
    assert.strictEqual(b.servingSize, 200);
    assert.strictEqual(Math.round(a.calories), Math.round(b.calories));
});

test('份量：克 / 千克 / 斤 / 毫升 换算', async () => {
    assert.strictEqual((await rec('吃了150克米饭')).servingSize, 150);
    assert.strictEqual((await rec('吃了0.2kg鸡胸肉')).servingSize, 200);
    assert.strictEqual((await rec('喝了一斤牛奶')).servingSize, 500);
    assert.strictEqual((await rec('喝了250ml牛奶')).servingSize, 250);
});

test('份量：中文数量词与常见单件重量', async () => {
    const egg = await rec('早餐吃了两个鸡蛋');
    assert.strictEqual(egg.servingSize, 100, '两个鸡蛋≈100g');
    assert.strictEqual(Math.round(egg.calories), 144);
    assert.strictEqual(egg.mealType, '早餐');

    const rice = await rec('晚餐吃了一碗米饭');
    assert.strictEqual(rice.servingSize, 250, '一碗米饭≈250g');
    assert.strictEqual(rice.mealType, '晚餐');

    const banana = await rec('吃了半根香蕉');
    assert.strictEqual(banana.servingSize, 60, '半根香蕉≈60g');
});

test('份量：没写份量时才按 100g 兜底', async () => {
    const r = await rec('吃了鸡胸肉');
    assert.strictEqual(r.servingSize, 100);
});

test('助手确认卡：份量应带进日记记录', async () => {
    const L = global.window.LocalApi;
    const chat = await L.assistantChat({ message: '午餐吃了 200g 鸡胸肉', history: [] });
    assert.strictEqual(chat.code, 200);
    const card = chat.data.pendingActions[0];
    assert.ok(card, '应生成确认卡');
    assert.strictEqual(card.payload.amountGram, 200, '确认卡里的克重应为 200');
    assert.strictEqual(card.payload.mealType, '午餐');
});
