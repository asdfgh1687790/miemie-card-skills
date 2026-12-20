/**
 * 零依赖本机 CDP 客户端（Node.js 22+ 原生 fetch & WebSocket）
 * 探测本机 ZCode 调试端口（默认 9222 / 9223）并注入/移除「🧱 MVU工坊」快捷按钮。
 */
import { buildMvuDockWidgetScript, buildRemoveMvuDockWidgetScript } from './dock-widget.mjs';

const DEFAULT_CDP_PORTS = (process.env.ZCODE_MVU_CDP_PORTS || '9222,9223')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);

export async function listZcodeRendererTargets() {
  for (const port of DEFAULT_CDP_PORTS) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1200),
      });
      if (!res.ok) continue;
      const list = await res.json();
      const pages = (Array.isArray(list) ? list : []).filter(
        (t) => t.type === 'page' && t.webSocketDebuggerUrl,
      );
      const main = pages.filter(
        (t) => (t.url || '').includes('out/renderer/index.html') || t.title === 'ZCode',
      );
      const picked = main.length ? main : pages.filter((t) => !(t.url || '').startsWith('devtools://'));
      if (picked.length) return { port, targets: picked };
    } catch {}
  }
  return { port: null, targets: [] };
}

export function evalViaCdp(wsUrl, script, { registerOnNewDoc = false, awaitPromise = false, returnByValue = false } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('CDP 通信超时'));
    }, 10000);

    const call = (method, params) =>
      new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { res, rej });
        ws.send(JSON.stringify({ id, method, params }));
      });

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.id !== undefined && pending.has(msg.id)) {
          const p = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) p.rej(new Error(msg.error.message || 'CDP error'));
          else p.res(msg.result);
        }
      } catch {}
    });

    ws.addEventListener('open', async () => {
      try {
        if (registerOnNewDoc) {
          await call('Page.enable', {}).catch(() => {});
          await call('Page.addScriptToEvaluateOnNewDocument', { source: script }).catch(() => {});
        }
        const evalRes = await call('Runtime.evaluate', {
          expression: script,
          awaitPromise,
          returnByValue,
        });
        clearTimeout(timer);
        ws.close();
        if (evalRes?.exceptionDetails) {
          reject(new Error(evalRes.exceptionDetails.text || 'Renderer eval exception'));
        } else {
          resolve(evalRes?.result?.value);
        }
      } catch (e) {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        reject(e);
      }
    });

    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('CDP WebSocket 连接失败'));
    });
  });
}

export async function injectMvuDockButton(studioUrl, apiOrigin) {
  const { port, targets } = await listZcodeRendererTargets();
  if (!targets.length) {
    return {
      ok: false,
      port: null,
      injected: 0,
      reason: `未探测到 ZCode CDP 端口（已检测 ${DEFAULT_CDP_PORTS.join('/')}）`,
    };
  }
  const script = buildMvuDockWidgetScript(studioUrl, apiOrigin);
  let count = 0;
  const errors = [];
  for (const t of targets) {
    try {
      await evalViaCdp(t.webSocketDebuggerUrl, script, { registerOnNewDoc: true });
      count++;
    } catch (e) {
      errors.push(e.message);
    }
  }
  return {
    ok: count > 0,
    port,
    injected: count,
    reason: errors.length ? errors.join('; ') : null,
  };
}

export async function removeMvuDockButton() {
  const { port, targets } = await listZcodeRendererTargets();
  if (!targets.length) return { ok: false, port: null, removed: 0 };
  const script = buildRemoveMvuDockWidgetScript();
  let count = 0;
  for (const t of targets) {
    try {
      await evalViaCdp(t.webSocketDebuggerUrl, script, { registerOnNewDoc: false });
      count++;
    } catch {}
  }
  return { ok: count > 0, port, removed: count };
}
