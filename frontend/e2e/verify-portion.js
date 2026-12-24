// 端到端验证：真实 Electron 渲染进程里，「记录食物」的份量是否按用户说法解析，
// 而不是一律 100g；同时验证记录写入后能删除。
// 运行：node_modules\electron\dist\electron.exe e2e\verify-portion.js --no-sandbox
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
    const win = new BrowserWindow({
        show: false,
        webPreferences: { contextIsolation: false, nodeIntegration: false, offscreen: true }
    });
    try {
        await win.loadFile(path.join(__dirname, '..', 'index.html'));
        const result = await win.webContents.executeJavaScript(`(async () => {
            const L = window.LocalApi;
            await L.init();
            const cases = ['午餐吃了200g鸡胸肉', '早餐吃了两个鸡蛋', '晚餐吃了一碗米饭', '吃了半根香蕉', '吃了鸡胸肉', '吃了一碗牛肉面'];
            const out = [];
            for (const text of cases) {
                const r = await L.assistantChat({ message: text, history: [] });
                const pa = r.data && r.data.pendingActions && r.data.pendingActions[0];
                out.push({
                    text,
                    amount: pa && pa.payload ? pa.payload.amountGram : null,
                    name: pa && pa.payload ? pa.payload.foodName : null
                });
            }
            // 写入一条 200g 的记录并删除，验证删除链路
            const created = await L.addDiary({
                foodName: '鸡胸肉', mealType: '午餐', amountGram: 200,
                calories: 266, protein: 62, carbs: 0, fat: 5,
                recordDate: new Date().toISOString().slice(0, 10)
            });
            const id = created && created.data ? created.data.id : null;
            const delRes = id != null ? await L.deleteDiary(id) : { code: -1 };
            return { cases: out, createdId: id, deleteCode: delRes.code };
        })()`);
        console.log('E2E_RESULT ' + JSON.stringify(result));
    } catch (e) {
        console.log('E2E_ERROR ' + (e && e.message));
    }
    app.exit(0);
});
