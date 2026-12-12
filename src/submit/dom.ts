// DOM helpers used by the submit content script (isolated world).

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function isVisible(el: Element): boolean {
  if (!el) {
    return false;
  }
  if (el.getClientRects().length === 0) {
    return false;
  }
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

export async function waitFor<T>(
  fn: () => T | null | undefined | false,
  timeoutMs: number,
  intervalMs = 200,
): Promise<T | null> {
  const start = Date.now();
  for (;;) {
    try {
      const result = fn();
      if (result) {
        return result as T;
      }
    } catch (err) {
      // The page may still be rendering
    }
    if (Date.now() - start > timeoutMs) {
      return null;
    }
    await sleep(intervalMs);
  }
}

export function query<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T | null {
  const all = [...root.querySelectorAll<T>(selector)];
  return all.find(isVisible) || null;
}

export function queryAny<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T | null {
  const all = [...root.querySelectorAll<T>(selector)];
  return all.find(isVisible) || all[0] || null;
}

export function textOf(el: Element): string {
  if (el instanceof HTMLInputElement) {
    return (el.value || '').trim();
  }
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
}

export function realClick(el: Element): void {
  const target = el as HTMLElement;
  target.scrollIntoView({ block: 'center', inline: 'nearest' });
  const rect = target.getBoundingClientRect();
  const opts = {
    bubbles: true,
    cancelable: true,
    composed: true,
    button: 0,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
  };
  target.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
  target.dispatchEvent(new MouseEvent('mousedown', opts));
  target.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse', isPrimary: true }));
  target.dispatchEvent(new MouseEvent('mouseup', opts));
  target.click();
}

export function setSelectValue(select: HTMLSelectElement, index: number): void {
  const option = select.options[index];
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(select, option.value);
  option.selected = true;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export function setFileInput(input: HTMLInputElement, fileName: string, content: string): boolean {
  try {
    const transfer = new DataTransfer();
    transfer.items.add(new File([content], fileName, { type: 'text/plain' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.files !== null && input.files.length === 1 && input.files[0].name === fileName;
  } catch (err) {
    return false;
  }
}

/**
 * True if the page shows a captcha or a Cloudflare check that has not been completed.
 * The extension never interacts with these; it stops and lets you finish.
 */
export function hasPendingCaptcha(root: ParentNode = document): boolean {
  const widgets = root.querySelectorAll(
    [
      'iframe[src*="challenges.cloudflare.com"]',
      '.cf-turnstile',
      '.g-recaptcha',
      'iframe[src*="recaptcha"]',
      '.h-captcha',
      'iframe[src*="hcaptcha"]',
      '[id*="captcha" i]',
      '[class*="captcha" i]',
      'input[name*="captcha" i]',
    ].join(','),
  );
  for (const widget of widgets) {
    if (!isVisible(widget) && !(widget instanceof HTMLIFrameElement)) {
      continue;
    }
    const container = widget.closest('form') || widget.parentElement || document.body;
    const responses = container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input[name="cf-turnstile-response"], textarea[name="g-recaptcha-response"], textarea[name="h-captcha-response"], input[name*="captcha" i]',
    );
    if (responses.length === 0) {
      return true;
    }
    if ([...responses].some(r => (r.value || '').trim() === '')) {
      return true;
    }
  }
  return false;
}

/**
 * True if the form asks for something only you should type (a password or a judge ID).
 */
export function hasEmptySecretField(root: ParentNode): boolean {
  const fields = root.querySelectorAll<HTMLInputElement>('input[type="password"], input[name="JudgeID" i]');
  return [...fields].some(field => isVisible(field) && field.value.trim() === '');
}

const SUBMIT_TEXT =
  /^\s*(submit|submit\s+(code|solution|answer)|send|отправить|提交|提出|gửi|kirim|enviar|submeter)\s*!?\s*$/i;

export function isSubmitLike(el: Element): boolean {
  return SUBMIT_TEXT.test(textOf(el)) || SUBMIT_TEXT.test(el.getAttribute('aria-label') || '');
}

/**
 * Finds the one visible submit button that belongs with `near` (the editor or file input).
 * Returns null when there is none or it is ambiguous.
 */
export function findSubmitButton(near: Element | null): HTMLElement | null {
  const selector = 'button, input[type="submit"], input[type="button"], a.btn, [role="button"]';

  if (near) {
    const form = near.closest('form');
    if (form) {
      const inForm = [...form.querySelectorAll<HTMLElement>(selector)].filter(
        el => isVisible(el) && (isSubmitLike(el) || (el as HTMLInputElement).type === 'submit'),
      );
      const exact = inForm.filter(el => isSubmitLike(el));
      if (exact.length === 1) {
        return exact[0];
      }
      if (inForm.length === 1) {
        return inForm[0];
      }
    }
  }

  const candidates = [...document.querySelectorAll<HTMLElement>(selector)].filter(
    el => isVisible(el) && isSubmitLike(el),
  );
  if (candidates.length === 1) {
    return candidates[0];
  }
  if (candidates.length > 1 && near) {
    // Pick the one whose closest common ancestor with the editor is deepest
    const depth = (a: Element, b: Element): number => {
      const ancestors = new Set<Element>();
      for (let e: Element = a; e; e = e.parentElement) {
        ancestors.add(e);
      }
      let d = 0;
      for (let e: Element = b; e; e = e.parentElement) {
        if (ancestors.has(e)) {
          for (let x: Element = e; x; x = x.parentElement) {
            d++;
          }
          return d;
        }
      }
      return 0;
    };
    const scored = candidates.map(c => ({ c, d: depth(near, c) })).sort((x, y) => y.d - x.d);
    if (scored[0].d > scored[1].d) {
      return scored[0].c;
    }
  }
  return null;
}

export function isButtonEnabled(el: HTMLElement): boolean {
  return !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true';
}
