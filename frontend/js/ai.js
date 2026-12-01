(function () {
    const DEFAULTS = {
        endpoint: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat'
    };

    async function getConfig() {
        const key = await window.DB.getSetting('ai.apiKey', '');
        const endpoint = await window.DB.getSetting('ai.endpoint', DEFAULTS.endpoint);
        const model = await window.DB.getSetting('ai.model', DEFAULTS.model);
        return { key: key, endpoint: endpoint, model: model };
    }

    function buildBody(cfg, messages, stream, opts) {
        const body = {
            model: (opts && opts.model) ? opts.model : cfg.model,
            messages: messages,
            stream: stream,
            temperature: (opts && opts.temperature != null) ? opts.temperature : 0.7
        };
        if (opts && opts.maxTokens) body.max_tokens = opts.maxTokens;
        if (opts && opts.jsonMode) body.response_format = { type: 'json_object' };
        return body;
    }

    async function request(messages, opts) {
        const cfg = await getConfig();
        if (!cfg.key) throw new Error('尚未填写 AI API Key，请先在设置中填写');
        const url = cfg.endpoint.replace(/\/+$/, '') + '/chat/completions';
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + cfg.key
            },
            body: JSON.stringify(buildBody(cfg, messages, false, opts))
        });
        if (!res.ok) {
            const text = await res.text().catch(function () { return ''; });
            throw new Error('AI 接口返回 ' + res.status + (text ? '：' + text.slice(0, 300) : ''));
        }
        const data = await res.json();
        const msg = data.choices && data.choices[0] && data.choices[0].message;
        return msg ? (msg.content || '') : '';
    }

    async function stream(messages, onDelta, opts) {
        const cfg = await getConfig();
        if (!cfg.key) throw new Error('尚未填写 AI API Key，请先在设置中填写');
        const url = cfg.endpoint.replace(/\/+$/, '') + '/chat/completions';
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + cfg.key
            },
            body: JSON.stringify(buildBody(cfg, messages, true, opts))
        });
        if (!res.ok) {
            const text = await res.text().catch(function () { return ''; });
            throw new Error('AI 接口返回 ' + res.status + (text ? '：' + text.slice(0, 300) : ''));
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let full = '';
        while (true) {
            const r = await reader.read();
            if (r.done) break;
            buffer += decoder.decode(r.value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();
            for (const line of lines) {
                const t = line.trim();
                if (!t.startsWith('data:')) continue;
                const payload = t.slice(5).trim();
                if (payload === '[DONE]') continue;
                try {
                    const json = JSON.parse(payload);
                    const delta = json.choices && json.choices[0] && json.choices[0].delta;
                    const content = delta && delta.content;
                    if (content) { full += content; onDelta(content, full); }
                } catch (e) { /* ignore malformed chunk */ }
            }
        }
        return full;
    }

    async function jsonResult(messages, opts) {
        const raw = await request(messages, Object.assign({}, opts, { jsonMode: true }));
        const text = String(raw || '').trim();
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start >= 0 && end > start) {
            try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { /* fall through */ }
        }
        throw new Error('AI 未返回可解析的 JSON');
    }

    window.AI = {
        getConfig: getConfig,
        chat: request,
        chatStream: stream,
        jsonResult: jsonResult
    };
})();