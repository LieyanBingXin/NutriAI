'use strict';
// localApi.assistantChat 对话全链路测试：
// 意图分派（体重/饮水/冰箱/偏好/饮食/今日进度/撤销）+ AI 兜底与离线降级。
// 通过 mock window.AI 与 fetch，隔离真实网络与模型调用。
// 运行：node --test test/

const test = require('node:test');
const assert = require('node:assert');
const { loadEnv, resetAll } = require('./helpers');

function localToday() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

// 默认 AI 实现：getConfig 带 key（走 AI 识别路径）、jsonResult 返回固定食物、
// chat 返回固定兜底文案。单个用例可覆盖 chat 以测离线降级。
function installAI(chatImpl) {
    global.window.AI = {
        chat: chatImpl || (async () => 'AI 兜底回复'),
        jsonResult: async () => ({
            foodName: '煎鸡胸肉', mealType: '午餐', calories: 165,
            proteinGrams: 31, carbsGrams: 0, fatGrams: 3.6, servingSize: 100
        }),
        chatStream: async function* () { yield 'chunk'; },
        getConfig: async () => ({ key: 'test-key' })
    };
}

test.before(() => {
    loadEnv();
    // loadFoodDb 会尝试 fetch 本地食物库路径，这里直接返回失败，走空库降级
    global.fetch = async () => ({ ok: false, status: 404 });
});

test.beforeEach(async () => {
    await resetAll();
    installAI();
});

test('空消息：返回欢迎语', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '   ' });
    assert.strictEqual(r.code, 200);
    assert.ok(r.data.reply.includes('NutriAI'));
    assert.strictEqual(r.data.fromAi, false);
});

test('WEIGHT_RECORD：识别体重并给出确认卡', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '今天 68 kg' });
    assert.ok(r.data.reply.includes('68'));
    assert.strictEqual(r.data.pendingActions.length, 1);
    const a = r.data.pendingActions[0];
    assert.strictEqual(a.type, 'WEIGHT_RECORD');
    assert.strictEqual(a.payload.weightKg, 68);
});

test('WEIGHT_QUERY：返回当前体重', async () => {
    const L = global.window.LocalApi;
    await L.addWeight({ recordDate: localToday(), weightKg: 68 });
    const r = await L.assistantChat({ message: '我体重多少' });
    assert.ok(r.data.reply.includes('68'));
});

test('WATER_RECORD：识别饮水量并给出确认卡', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '喝了 500ml 水' });
    assert.strictEqual(r.data.pendingActions[0].type, 'WATER_RECORD');
    assert.strictEqual(r.data.pendingActions[0].payload.amountMl, 500);
});

test('WATER_QUERY：返回今日饮水', async () => {
    const L = global.window.LocalApi;
    await L.addWater({ recordDate: localToday(), amountMl: 800 });
    const r = await L.assistantChat({ message: '今天喝了多少水' });
    assert.ok(r.data.reply.includes('800'));
});

test('FRIDGE_ADD：识别食材并给出确认卡', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '我家有鸡胸肉、西兰花' });
    assert.strictEqual(r.data.pendingActions[0].type, 'FRIDGE_ADD');
    assert.deepStrictEqual(r.data.pendingActions[0].payload.items, ['鸡胸肉', '西兰花']);
});

test('FRIDGE_LIST：空冰箱返回提示', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '冰箱里有什么' });
    assert.ok(r.data.reply.includes('空的'));
});

test('PREFERENCE：识别忌口并给出确认卡', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '我不喜欢吃香菜' });
    const a = r.data.pendingActions.find((x) => x.type === 'PREFERENCE' && x.payload.preference === 'DISLIKE');
    assert.ok(a, '应生成一条 DISLIKE 偏好确认卡');
});

test('FOOD_DIARY：走 AI 识别并给出确认卡', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '吃了鸡胸肉' });
    assert.strictEqual(r.data.pendingActions[0].type, 'FOOD_DIARY');
    assert.strictEqual(r.data.pendingActions[0].payload.foodName, '煎鸡胸肉');
    assert.strictEqual(r.data.pendingActions[0].payload.calories, 165);
});

test('QUERY_TODAY：今日进度汇总', async () => {
    const L = global.window.LocalApi;
    await L.addDiary({ foodName: '鸡蛋', mealType: '早餐', calories: 300, recordDate: localToday() });
    const r = await L.assistantChat({ message: '今天吃了多少' });
    assert.ok(r.data.reply.includes('今日记录'));
    assert.ok(r.data.reply.includes('300'));
});

test('UNDO_LAST_DIARY：撤销最后一条饮食记录', async () => {
    const L = global.window.LocalApi;
    const rec = await L.addDiary({ foodName: '鸡蛋', mealType: '早餐', calories: 100, recordDate: localToday() });
    const r = await L.assistantChat({ message: '撤销' });
    assert.strictEqual(r.data.pendingActions[0].type, 'UNDO_DIARY');
    assert.strictEqual(r.data.pendingActions[0].payload.id, rec.data.id);
});

test('FALLBACK_AI：走 AI 兜底并透传回复', async () => {
    const r = await global.window.LocalApi.assistantChat({ message: '你好' });
    assert.strictEqual(r.data.fromAi, true);
    assert.strictEqual(r.data.reply, 'AI 兜底回复');
});

test('FALLBACK_AI 离线：返回离线降级提示', async () => {
    global.window.AI.chat = async () => { throw new Error('offline'); };
    const r = await global.window.LocalApi.assistantChat({ message: '随便聊点什么' });
    assert.strictEqual(r.data.fromAi, false);
    assert.ok(r.data.reply.includes('离线'));
});

test('AI 兜底：口语化中文数字体重被识别并生成确认卡', async () => {
    global.window.AI.jsonResult = async () => ({ intent: 'WEIGHT_RECORD', entities: { weightKg: 75 }, reply: '识别到 75kg' });
    const r = await global.window.LocalApi.assistantChat({ message: '我称了下，七十五公斤' });
    assert.strictEqual(r.data.pendingActions[0].type, 'WEIGHT_RECORD');
    assert.strictEqual(r.data.pendingActions[0].payload.weightKg, 75);
});

test('AI 兜底：画像「维持」目标生成确认卡', async () => {
    global.window.AI.jsonResult = async () => ({ intent: 'PROFILE_UPDATE', entities: { healthGoal: '维持' }, reply: 'ok' });
    const r = await global.window.LocalApi.assistantChat({ message: '帮我更新一下资料' });
    assert.strictEqual(r.data.pendingActions[0].type, 'PROFILE_UPDATE');
    assert.strictEqual(r.data.pendingActions[0].payload.healthGoal, 'MAINTAIN');
});

test('AI 兜底：便利贴食谱名被纳入意图解析上下文', async () => {
    let captured = '';
    global.window.AI.jsonResult = async (messages) => {
        captured = messages[1].content;
        return { intent: 'FOOD_DIARY', entities: { foodName: '番茄牛腩', mealType: '午餐', calories: 420 }, reply: 'ok' };
    };
    const r = await global.window.LocalApi.assistantChat({
        message: '这个',
        emphasizeTags: [{ kind: 'custom', name: '🍳 食谱「番茄牛腩」' }]
    });
    assert.ok(captured.includes('便利贴标签'), '上下文应包含便利贴标签段');
    assert.ok(captured.includes('番茄牛腩'), '上下文应包含食谱名');
    assert.ok(captured.includes('便利贴里挂的食谱名'), '上下文应明确标注食谱名');
    assert.strictEqual(r.data.pendingActions[0].type, 'FOOD_DIARY');
    assert.strictEqual(r.data.pendingActions[0].payload.foodName, '番茄牛腩');
});

test('AI 兜底：CHAT 意图透传 AI 回复', async () => {
    global.window.AI.jsonResult = async () => ({ intent: 'CHAT', entities: {}, reply: '这是 AI 的理解回复' });
    const r = await global.window.LocalApi.assistantChat({ message: '给我讲个笑话' });
    assert.strictEqual(r.data.reply, '这是 AI 的理解回复');
    assert.strictEqual(r.data.fromAi, true);
    assert.strictEqual(r.data.pendingActions.length, 0);
});

test('AI 兜底：解析失败时降级为纯文本兜底', async () => {
    global.window.AI.jsonResult = async () => { throw new Error('bad json'); };
    const r = await global.window.LocalApi.assistantChat({ message: '给我讲个笑话' });
    assert.strictEqual(r.data.reply, 'AI 兜底回复');
    assert.strictEqual(r.data.fromAi, true);
});