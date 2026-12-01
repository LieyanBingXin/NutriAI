/* ================================================================
   NutriAI 桌面壳 · Electron 主进程
   - 本地 HTTP 服务托管 frontend 目录，使 fetch / Service Worker 正常工作
   - 不注入 Node，页面保持纯前端运行环境
   ================================================================ */
const { app, BrowserWindow, shell } = require('electron');

// 兼容受限 Windows 环境：硬件加速在部分机器会触发崩溃，统一走软件渲染
// 注：--no-sandbox 需作为真实命令行参数传入（由启动器 / SFX 配置提供）
app.disableHardwareAcceleration();

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.map': 'application/json; charset=utf-8'
};

function createServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            try {
                let pathname = decodeURIComponent((req.url || '/').split('?')[0]);
                if (pathname === '/') pathname = '/index.html';
                const filePath = path.normalize(path.join(ROOT, pathname));
                if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
                    res.writeHead(403);
                    res.end('Forbidden');
                    return;
                }
                fs.readFile(filePath, (err, data) => {
                    if (err) {
                        res.writeHead(404);
                        res.end('Not Found');
                        return;
                    }
                    const ext = path.extname(filePath).toLowerCase();
                    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
                    res.end(data);
                });
            } catch (e) {
                res.writeHead(500);
                res.end('Internal Server Error');
            }
        });
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

let server = null;

app.whenReady().then(async () => {
    server = await createServer();
    const port = server.address().port;

    const win = new BrowserWindow({
        width: 1280,
        height: 860,
        minWidth: 900,
        minHeight: 600,
        autoHideMenuBar: true,
        title: 'NutriAI',
        icon: path.join(ROOT, 'icons', 'icon-512.png'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    win.webContents.setWindowOpenHandler(({ url }) => {
        if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
            shell.openExternal(url);
        }
        return { action: 'deny' };
    });

    await win.loadURL(`http://127.0.0.1:${port}/index.html`);
});

app.on('window-all-closed', () => {
    app.quit();
});

app.on('before-quit', () => {
    if (server) {
        try { server.close(); } catch (e) { /* 忽略 */ }
    }
});