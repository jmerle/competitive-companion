import {
  findSubmitButton,
  hasEmptySecretField,
  hasPendingCaptcha,
  isButtonEnabled,
  isVisible,
  query,
  queryAny,
  realClick,
  setFileInput,
  setSelectValue,
  sleep,
  textOf,
  waitFor,
} from './dom';
import { defaultFileName, pickLanguage } from './languages';
import { EditorStep, LanguageStep, Outcome, SiteSpec, SubmitContext } from './types';

const READY_TIMEOUT = 45000;

export const LANGUAGE_NAMES: Record<string, string> = { cpp: 'C++', java: 'Java', python: 'Python' };

const EDITOR_SELECTOR = '.monaco-editor, .ace_editor, .CodeMirror, .cm-editor';

function findEditorElement(scope?: string): Element | null {
  const root = scope ? queryAny(scope) || document : document;
  const editors = [...root.querySelectorAll(EDITOR_SELECTOR)].filter(isVisible);
  if (editors.length > 0) {
    return editors.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0];
  }
  return null;
}

/** Picks the best option from a <select>. Returns the chosen text, or null. */
export function chooseInSelect(ctx: SubmitContext, select: HTMLSelectElement): string | null {
  const texts = [...select.options].map(option => option.textContent.trim() || option.value);
  const index = pickLanguage(ctx.kind, texts, ctx.settings.prefs);
  if (index === -1) {
    return null;
  }
  if (select.selectedIndex !== index) {
    setSelectValue(select, index);
  }
  return texts[index];
}

function findLanguageSelect(ctx: SubmitContext, near: Element | null): HTMLSelectElement | null {
  const root: ParentNode = (near && near.closest('form')) || document;
  const selects = [...root.querySelectorAll<HTMLSelectElement>('select')].filter(
    s => s.options.length >= 2 && (isVisible(s) || s.classList.contains('select2-hidden-accessible')),
  );
  const fitting = selects.filter(
    s =>
      pickLanguage(
        ctx.kind,
        [...s.options].map(o => o.textContent.trim()),
        ctx.settings.prefs,
      ) !== -1,
  );
  if (fitting.length === 1) {
    return fitting[0];
  }
  // Prefer a select whose name or id mentions the language
  const named = fitting.filter(s => /lang|compiler/i.test(`${s.name} ${s.id}`));
  return named.length === 1 ? named[0] : null;
}

export async function chooseCustom(
  ctx: SubmitContext,
  custom: NonNullable<LanguageStep['custom']>,
): Promise<string | null> {
  if (custom.alreadySelected && custom.alreadySelected(ctx)) {
    return LANGUAGE_NAMES[ctx.kind];
  }

  const trigger =
    typeof custom.trigger === 'string' ? await waitFor(() => query(custom.trigger as string), 5000) : custom.trigger();
  if (!trigger) {
    return null;
  }

  realClick(trigger);

  const getOptions = (): Element[] =>
    typeof custom.options === 'string'
      ? [...document.querySelectorAll(custom.options)].filter(isVisible)
      : custom.options().filter(isVisible);

  const options = await waitFor(() => {
    const found = getOptions();
    return found.length > 0 ? found : null;
  }, 4000);

  if (!options) {
    return null;
  }

  const texts = options.map(textOf);
  const index = pickLanguage(ctx.kind, texts, ctx.settings.prefs);
  if (index === -1) {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return null;
  }

  realClick(options[index]);
  await sleep(600);
  return texts[index];
}

/** Leaf elements with short text inside `container` (for menus without proper roles). */
export function leafOptions(container: Element | null): Element[] {
  if (!container) {
    return [];
  }
  return [...container.querySelectorAll('*')].filter(el => {
    const text = textOf(el);
    return el.children.length === 0 && text.length > 0 && text.length <= 40;
  });
}

async function chooseLanguage(
  ctx: SubmitContext,
  step: LanguageStep | undefined,
  near: Element | null,
): Promise<string | null> {
  if (step && step.none) {
    return LANGUAGE_NAMES[ctx.kind];
  }

  let chosen: string | null = null;

  if (step && step.select) {
    const select = await waitFor(
      () =>
        [...document.querySelectorAll<HTMLSelectElement>(step.select)].find(
          s => isVisible(s) || s.classList.contains('select2-hidden-accessible'),
        ) || null,
      8000,
    );
    if (select) {
      chosen = chooseInSelect(ctx, select);
    }
  } else if (step && step.radio) {
    const radios = [...document.querySelectorAll<HTMLInputElement>(step.radio)];
    const labels = radios.map(radio => {
      const label =
        radio.closest('label') ||
        (radio.id && document.querySelector(`label[for="${radio.id}"]`)) ||
        radio.parentElement;
      return label ? textOf(label) : radio.value;
    });
    const index = pickLanguage(ctx.kind, labels, ctx.settings.prefs);
    if (index !== -1) {
      realClick(radios[index]);
      radios[index].checked = true;
      radios[index].dispatchEvent(new Event('change', { bubbles: true }));
      chosen = labels[index];
    }
  } else if (step && step.custom) {
    chosen = await chooseCustom(ctx, step.custom);
  } else {
    const select = findLanguageSelect(ctx, near);
    if (select) {
      chosen = chooseInSelect(ctx, select);
    }
  }

  if (chosen !== null && step && step.after) {
    const ok = await step.after(ctx);
    if (!ok) {
      return null;
    }
  }

  return chosen;
}

interface CodeResult {
  ok: boolean;
  verified: boolean;
  near: Element | null;
  error?: string;
}

async function putCode(ctx: SubmitContext, step: EditorStep): Promise<CodeResult> {
  if (step.file) {
    const input = await waitFor(() => queryAny<HTMLInputElement>(step.file), 8000);
    if (!input) {
      return { ok: false, verified: false, near: null, error: 'file upload box not found' };
    }
    const name = step.fileName ? step.fileName(ctx) : defaultFileName(ctx.kind);
    const ok = setFileInput(input, name, ctx.source);
    return { ok, verified: ok, near: input, error: ok ? undefined : 'could not attach the file' };
  }

  const request = {
    code: ctx.source,
    prefer: step.prefer,
    scope: step.scope,
    alsoTextarea: step.alsoTextarea,
    textarea: step.textarea,
  };
  // Editors are often created a moment after the page loads
  let result = await ctx.bridge.page('setCode', request);
  const start = Date.now();
  while ((!result || !result.ok) && Date.now() - start < 20000) {
    await sleep(700);
    result = await ctx.bridge.page('setCode', request);
  }

  if (!result || !result.ok) {
    return { ok: false, verified: false, near: null, error: (result && result.error) || 'could not fill the editor' };
  }

  let near: Element | null = findEditorElement(step.scope);
  if (near === null) {
    near = step.textarea ? queryAny(step.textarea) : query('textarea');
  }

  // Editors that only accept typed input cannot be read back; accept them as filled
  const verified = result.verified === true || result.kind === 'cm6-input' || result.kind === 'paste';
  return { ok: true, verified, near, error: verified ? undefined : 'the editor did not take the code exactly' };
}

async function detectEditorStep(ctx: SubmitContext): Promise<EditorStep | null> {
  const start = Date.now();
  while (Date.now() - start < READY_TIMEOUT) {
    const hasEditor = await ctx.bridge.page('hasEditor', {});
    if (hasEditor && hasEditor.ok) {
      return {};
    }
    const fileInput = query<HTMLInputElement>('form input[type="file"]');
    if (fileInput) {
      return { file: 'form input[type="file"]' };
    }
    await sleep(500);
  }
  return null;
}

export async function runSpec(ctx: SubmitContext, spec: SiteSpec): Promise<Outcome> {
  let editorStep = spec.editor;

  if (spec.ready) {
    const ready = await waitFor(() => queryAny(spec.ready), READY_TIMEOUT);
    if (!ready) {
      return {
        status: 'failed',
        message:
          "Couldn't find the submit form on this page. If you aren't logged in, log in and click Submit in CP Editor again. Your code is on the clipboard.",
      };
    }
  }

  if (spec.prepare) {
    await spec.prepare(ctx);
  }

  if (!editorStep) {
    editorStep = await detectEditorStep(ctx);
    if (!editorStep) {
      return {
        status: 'failed',
        message:
          "Couldn't find a code box on this page. If you aren't logged in, log in and click Submit in CP Editor again. Your code is on the clipboard.",
      };
    }
  } else if (!editorStep.file && !spec.ready) {
    const start = Date.now();
    while (Date.now() - start < READY_TIMEOUT) {
      const has = await ctx.bridge.page('hasEditor', {
        prefer: editorStep.prefer,
        scope: editorStep.scope,
        textarea: editorStep.textarea,
      });
      if (has && has.ok) {
        break;
      }
      await sleep(500);
    }
  }

  const problems: string[] = [];

  // Language first: some sites reset the editor to a template when the language changes
  const nearBefore = findEditorElement(editorStep.scope) || (editorStep.file ? queryAny(editorStep.file) : null);
  const language = await chooseLanguage(ctx, spec.language, nearBefore);
  if (language === null) {
    problems.push(`choose ${LANGUAGE_NAMES[ctx.kind]} as the language`);
  }
  await sleep(500);

  const code = await putCode(ctx, editorStep);
  if (!code.ok) {
    return {
      status: 'failed',
      message: `Couldn't paste your code (${code.error}). It is on the clipboard: paste it with Ctrl+V / Cmd+V and click Submit.`,
    };
  }
  if (!code.verified) {
    problems.push('check that the whole code was pasted');
  }

  const form = code.near ? code.near.closest('form') : null;
  if (hasEmptySecretField(form || document)) {
    problems.push('fill in the password / judge ID field');
  }
  if (hasPendingCaptcha()) {
    problems.push('complete the captcha');
  }

  let button: HTMLElement | null;
  if (spec.submit) {
    button = await waitFor(
      () =>
        typeof spec.submit === 'string' ? query(spec.submit as string) : (spec.submit as () => HTMLElement | null)(),
      5000,
    );
  } else {
    button = findSubmitButton(code.near);
  }
  if (!button) {
    problems.push('find the Submit button');
  }

  const chosen = language !== null ? ` (${language})` : '';

  if (problems.length > 0) {
    return {
      status: 'filled',
      message: `Your code is filled in${chosen}. Please ${problems.join(', ')}, then click Submit yourself.`,
    };
  }

  if (!ctx.settings.autoSubmit) {
    return {
      status: 'filled',
      message: `Your code is filled in${chosen}. Automatic submitting is off in the extension options, so click Submit yourself.`,
    };
  }

  const enabled = await waitFor(() => isButtonEnabled(button), 5000);
  if (!enabled) {
    return {
      status: 'filled',
      message: `Your code is filled in${chosen}, but the Submit button is disabled. Check the page and click Submit.`,
    };
  }

  if (!(await ctx.bridge.finish(ctx.handoff))) {
    return { status: 'failed', message: 'This code was already submitted from CP Editor, so it was not sent again.' };
  }

  realClick(button);
  return { status: 'submitted', message: `Submitted${chosen}.` };
}

export function clickTabWithText(regex: RegExp): boolean {
  const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"], button, a')].filter(
    el => isVisible(el) && regex.test(textOf(el)),
  );
  if (tabs.length === 0) {
    return false;
  }
  realClick(tabs[0]);
  return true;
}

export { query, queryAny, textOf, waitFor, sleep, isVisible, realClick };
