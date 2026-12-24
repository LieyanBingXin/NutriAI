// 端到端验证：用真实 Electron 渲染进程（真 IndexedDB）复现并验证
// 「推荐历史点进去 / 删除」在字符串 id 下是否正常。
// 运行：node_modules\electron\dist\electron.exe test\e2e-history-id.js --no-sandbox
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
            await L.saveHistory({ gender: 'MALE', age: 34 }, { summary: 'E2E 测试推荐', recipes: [{ name: '菜A', calories: 320 }] }, 'deepseek');
            const list = await L.listHistory(0, 10);
            const domId = String(list.data.content[0].id);
            const detail = await L.getHistoryDetail(domId);
            const del = await L.deleteHistory(domId);
            const after = await L.listHistory(0, 10);
            return {
                domId: domId,
                listCount: list.data.totalElements,
                detailCode: detail.code,
                detailSummary: detail.data && detail.data.recommendation ? detail.data.recommendation.summary : null,
                deleteCode: del.code,
                afterDeleteCount: after.data.totalElements
            };
        })()`);
        console.log('E2E_RESULT ' + JSON.stringify(result));
    } catch (e) {
        console.log('E2E_ERROR ' + (e && e.message));
    }
    app.exit(0);
});
