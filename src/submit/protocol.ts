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
  // The job itself, when CP Editor put it in the address ("&cpeditor-job=<base64url JSON>"),
  // so nothing has to be fetched from CP Editor
  inline?: SubmitJob;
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

const HANDOFF_REGEX = /^(\d{1,5}):([0-9a-f]{32})$/i;

function decodeJob(encoded: string, token: string): SubmitJob | undefined {
  try {
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const job = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof job.source !== 'string' || typeof job.language !== 'string') {
      return undefined;
    }
    return {
      token,
      url: typeof job.url === 'string' ? job.url : '',
      language: job.language,
      source: job.source,
      autoSubmit: typeof job.autoSubmit === 'boolean' ? job.autoSubmit : undefined,
    };
  } catch (err) {
    return undefined;
  }
}

export function parseHandoffFromHash(hash: string): { handoff: Handoff | null; remainingHash: string } {
  const parts = hash.replace(/^#/, '').split('&');
  let handoff: Handoff | null = null;
  let jobPart: string | null = null;
  const rest: string[] = [];

  for (const part of parts) {
    if (part.startsWith(HASH_KEY + '=')) {
      const match = HANDOFF_REGEX.exec(part.slice(HASH_KEY.length + 1));
      const port = match !== null ? parseInt(match[1], 10) : 0;
      if (match !== null && port >= 1 && port <= 65535) {
        handoff = { port, token: match[2].toLowerCase() };
      }
    } else if (part.startsWith('cpeditor-job=')) {
      jobPart = part.slice('cpeditor-job='.length);
    } else if (part.length > 0) {
      rest.push(part);
    }
  }

  if (handoff === null) {
    return { handoff: null, remainingHash: hash };
  }
  if (jobPart !== null) {
    handoff.inline = decodeJob(jobPart, handoff.token);
  }
  return { handoff, remainingHash: rest.length > 0 ? '#' + rest.join('&') : '' };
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
