// Hand-off between CP Editor and the browser.
//
// When you click Submit in CP Editor, it keeps your code for a few minutes and opens the
// problem in the browser with "#cpeditor-submit=<port>:<token>" added to the address.
// The content script removes that part from the address straight away, remembers it for
// this tab, asks CP Editor for the code (through the background script) and fills the form.

export const HASH_KEY = 'cpeditor-submit';
export const SESSION_KEY = '__cpeditorSubmitHandoff';
export const SUBMIT_MESSAGE = 'cpeditor-submit';

export interface Handoff {
  port: number;
  token: string;
  // Set once the content script has moved the tab to the site's submit page
  navigated?: boolean;
}

export interface SubmitJob {
  token: string;
  // The problem URL CP Editor knows for this file
  url: string;
  // CP Editor's language name: "C++", "Java" or "Python"
  language: string;
  source: string;
  // Set by CP Editor ("Also click the site's Submit button"); overrides the extension option when present
  autoSubmit?: boolean;
}

const HANDOFF_REGEX = /(^#|&)cpeditor-submit=(\d{1,5}):([0-9a-f]{32})/i;

export function parseHandoffFromHash(hash: string): { handoff: Handoff | null; remainingHash: string } {
  const match = HANDOFF_REGEX.exec(hash);
  if (match === null) {
    return { handoff: null, remainingHash: hash };
  }

  const port = parseInt(match[2], 10);
  if (port < 1 || port > 65535) {
    return { handoff: null, remainingHash: hash };
  }

  let remaining = hash.slice(0, match.index) + hash.slice(match.index + match[0].length);
  if (match[1] === '#') {
    // "#cpeditor-submit=...&rest" -> "#rest", "#cpeditor-submit=..." -> ""
    remaining = remaining.length > 0 ? '#' + remaining.replace(/^&/, '') : '';
  }
  if (remaining === '#') {
    remaining = '';
  }

  return { handoff: { port, token: match[3].toLowerCase() }, remainingHash: remaining };
}

export function isValidHandoff(value: any): value is Handoff {
  return (
    value !== null &&
    typeof value === 'object' &&
    Number.isInteger(value.port) &&
    value.port >= 1 &&
    value.port <= 65535 &&
    typeof value.token === 'string' &&
    /^[0-9a-f]{32}$/.test(value.token)
  );
}

export function loadHandoff(): Handoff | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw === null) {
      return null;
    }
    const value = JSON.parse(raw);
    return isValidHandoff(value) ? value : null;
  } catch (err) {
    return null;
  }
}

export function saveHandoff(handoff: Handoff): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(handoff));
  } catch (err) {
    // Storage can be disabled; the hand-off then only works on this page load
  }
}

export function clearHandoff(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch (err) {
    //
  }
}
