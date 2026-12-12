// A small notice shown on the page while submitting from CP Editor.

let host: HTMLDivElement = null;
let messageElem: HTMLDivElement = null;

function ensureHost(): void {
  if (host !== null && document.documentElement.contains(host)) {
    return;
  }

  host = document.createElement('div');
  host.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;max-width:420px;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const box = document.createElement('div');
  box.style.cssText = [
    'font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
    'background:#1f2937',
    'color:#f9fafb',
    'border-radius:8px',
    'padding:10px 34px 10px 12px',
    'box-shadow:0 4px 16px rgba(0,0,0,.35)',
    'position:relative',
  ].join(';');

  const title = document.createElement('div');
  title.textContent = 'CP Editor';
  title.style.cssText = 'font-weight:600;margin-bottom:2px;color:#93c5fd;';

  messageElem = document.createElement('div');
  messageElem.style.whiteSpace = 'pre-line';

  const close = document.createElement('button');
  close.textContent = '×';
  close.title = 'Close';
  close.style.cssText =
    'position:absolute;top:4px;right:6px;background:none;border:none;color:#d1d5db;font-size:18px;cursor:pointer;';
  close.addEventListener('click', () => hideNotice());

  box.append(title, messageElem, close);
  shadow.append(box);
  (document.body || document.documentElement).append(host);
}

export function showNotice(message: string, autoHideMs = 0): void {
  ensureHost();
  messageElem.textContent = message;
  if (autoHideMs > 0) {
    const current = host;
    setTimeout(() => {
      if (host === current) {
        hideNotice();
      }
    }, autoHideMs);
  }
}

export function hideNotice(): void {
  if (host !== null) {
    host.remove();
  }
  host = null;
  messageElem = null;
}
