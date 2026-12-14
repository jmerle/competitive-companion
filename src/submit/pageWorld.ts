// Runs inside the page itself (the "MAIN" world), because code editors such as Monaco,
// Ace and CodeMirror keep their state in page JavaScript that content scripts cannot reach.
//
// The background script passes this function to scripting.executeScript, which sends only
// its source text. It must therefore not use imports or anything defined outside of it.

export interface EditorRequest {
  code?: string;
  // Try this editor type first: 'monaco' | 'ace' | 'cm5' | 'cm6' | 'textarea'
  prefer?: string;
  // Only use editors inside the first visible element matching this selector
  scope?: string;
  // A textarea that must also receive the code (e.g. the hidden one behind an editor)
  alsoTextarea?: string;
  // Use this textarea instead of searching for one
  textarea?: string;
}

export interface EditorResult {
  ok: boolean;
  kind?: string;
  verified?: boolean;
  error?: string;
  value?: string;
}

export function pageWorld(op: string, payload: any): any {
  const w = window as any;

  const isVisible = (el: Element): boolean => {
    if (!el) {
      return false;
    }
    const rects = el.getClientRects();
    if (rects.length === 0) {
      return false;
    }
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };

  const normalize = (text: string): string =>
    (text || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(line => line.replace(/\s+$/, ''))
      .join('\n')
      .replace(/\s+$/, '');

  const scopeElement = (selector: string): Element => {
    if (!selector) {
      return document.documentElement;
    }
    const all = [...document.querySelectorAll(selector)];
    return all.find(isVisible) || all[0] || null;
  };

  const area = (el: Element): number => {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  };

  const setTextarea = (ta: HTMLTextAreaElement, code: string): void => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, code);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
  };

  interface Handle {
    kind: string;
    set(code: string): void;
    get(): string | null;
  }

  const findMonaco = (scope: Element): Handle => {
    const monaco = w.monaco;
    if (!monaco || !monaco.editor) {
      return null;
    }
    let editors: any[] = [];
    if (typeof monaco.editor.getEditors === 'function') {
      editors = monaco.editor.getEditors();
    }
    editors = editors.filter(e => {
      try {
        const node = e.getDomNode();
        const readOnly = e.getOption(monaco.editor.EditorOption.readOnly);
        return node && scope.contains(node) && !readOnly && e.getModel();
      } catch (err) {
        return false;
      }
    });
    if (editors.length === 0) {
      return null;
    }
    editors.sort((a, b) => {
      const va = isVisible(a.getDomNode()) ? 1 : 0;
      const vb = isVisible(b.getDomNode()) ? 1 : 0;
      if (va !== vb) {
        return vb - va;
      }
      const pa = a.getModel().getLanguageId?.() === 'plaintext' ? 0 : 1;
      const pb = b.getModel().getLanguageId?.() === 'plaintext' ? 0 : 1;
      if (pa !== pb) {
        return pb - pa;
      }
      return area(b.getDomNode()) - area(a.getDomNode());
    });
    const editor = editors[0];
    return {
      kind: 'monaco',
      set: code => {
        const model = editor.getModel();
        try {
          editor.pushUndoStop();
          editor.executeEdits('cpeditor', [{ range: model.getFullModelRange(), text: code, forceMoveMarkers: true }]);
          editor.pushUndoStop();
        } catch (err) {
          model.setValue(code);
        }
        if (normalize(model.getValue()) !== normalize(code)) {
          model.setValue(code);
        }
      },
      get: () => editor.getModel().getValue(),
    };
  };

  const findAce = (scope: Element): Handle => {
    const elements = [...scope.querySelectorAll('.ace_editor')];
    const candidates = elements
      .map(el => {
        let editor = (el as any).env && (el as any).env.editor;
        if (!editor && w.ace && typeof w.ace.edit === 'function') {
          try {
            editor = w.ace.edit(el);
          } catch (err) {
            editor = null;
          }
        }
        return { el, editor };
      })
      .filter(c => c.editor && !(c.editor.getReadOnly && c.editor.getReadOnly()));
    if (candidates.length === 0) {
      return null;
    }
    candidates.sort((a, b) => {
      const va = isVisible(a.el) ? 1 : 0;
      const vb = isVisible(b.el) ? 1 : 0;
      return va !== vb ? vb - va : area(b.el) - area(a.el);
    });
    const editor = candidates[0].editor;
    return {
      kind: 'ace',
      set: code => editor.setValue(code, -1),
      get: () => editor.getValue(),
    };
  };

  const findCm5 = (scope: Element): Handle => {
    const elements = [...scope.querySelectorAll('.CodeMirror')].filter(el => (el as any).CodeMirror);
    if (elements.length === 0) {
      return null;
    }
    elements.sort((a, b) => {
      const va = isVisible(a) ? 1 : 0;
      const vb = isVisible(b) ? 1 : 0;
      return va !== vb ? vb - va : area(b) - area(a);
    });
    const cm = (elements[0] as any).CodeMirror;
    if (cm.getOption && cm.getOption('readOnly') === true) {
      return null;
    }
    return {
      kind: 'cm5',
      set: code => {
        cm.setValue(code);
        if (typeof cm.save === 'function') {
          cm.save();
        }
      },
      get: () => cm.getValue(),
    };
  };

  const findCm6 = (scope: Element): Handle => {
    const editors = [...scope.querySelectorAll('.cm-editor')].filter(el => isVisible(el));
    if (editors.length === 0) {
      return null;
    }
    editors.sort((a, b) => area(b) - area(a));
    const content = editors[0].querySelector('.cm-content') as HTMLElement;
    if (!content || content.getAttribute('contenteditable') === 'false') {
      return null;
    }
    const cmView = (content as any).cmView;
    const candidates = [
      cmView && cmView.view,
      cmView && cmView.rootView && cmView.rootView.view,
      cmView && cmView.rootView,
    ];
    const view = candidates.find(v => v && typeof v.dispatch === 'function' && v.state);
    if (view) {
      return {
        kind: 'cm6',
        set: code => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } }),
        get: () => view.state.doc.toString(),
      };
    }
    return {
      kind: 'cm6-input',
      set: code => {
        content.focus();
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(content);
        selection.removeAllRanges();
        selection.addRange(range);
        document.execCommand('insertText', false, code);
      },
      get: () => null,
    };
  };

  const findTextarea = (scope: Element, selector?: string): Handle => {
    let textareas: HTMLTextAreaElement[];
    if (selector) {
      textareas = [...document.querySelectorAll<HTMLTextAreaElement>(selector)];
    } else {
      textareas = [...scope.querySelectorAll<HTMLTextAreaElement>('textarea')].filter(
        ta =>
          isVisible(ta) &&
          !ta.readOnly &&
          !ta.disabled &&
          !ta.closest('.monaco-editor, .ace_editor, .CodeMirror, .cm-editor'),
      );
    }
    if (textareas.length === 0) {
      return null;
    }
    textareas.sort((a, b) => {
      const va = isVisible(a) ? 1 : 0;
      const vb = isVisible(b) ? 1 : 0;
      return va !== vb ? vb - va : area(b) - area(a);
    });
    const ta = textareas[0];
    return {
      kind: 'textarea',
      set: code => setTextarea(ta, code),
      get: () => ta.value,
    };
  };

  // Works with any code editor, even when the page hides its JavaScript API: click into the editor,
  // select everything (Cmd/Ctrl+A) and paste, exactly like doing it by hand.
  const pressSelectAll = (target: Element): void => {
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    for (const type of ['keydown', 'keyup']) {
      const ev = new KeyboardEvent(type, {
        key: 'a',
        code: 'KeyA',
        metaKey: mac,
        ctrlKey: !mac,
        bubbles: true,
        cancelable: true,
      });
      // Older editors read keyCode, which cannot be set through the constructor
      Object.defineProperty(ev, 'keyCode', { get: () => 65 });
      Object.defineProperty(ev, 'which', { get: () => 65 });
      target.dispatchEvent(ev);
    }
  };

  const pasteInto = (target: HTMLElement, code: string): boolean => {
    const data = new DataTransfer();
    data.setData('text/plain', code);
    const ev = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented; // the editor handled the paste itself
  };

  const findPaste = (scope: Element): Handle => {
    const editors = [
      ...scope.querySelectorAll('.monaco-editor, .ace_editor, .CodeMirror, .cm-editor, [contenteditable="true"]'),
    ]
      .filter(isVisible)
      .filter(el => !(el.closest('[aria-readonly="true"]') || el.classList.contains('read-only')))
      .sort((a, b) => area(b) - area(a));
    const editor = editors[0];
    if (!editor) {
      return null;
    }
    const input = editor.querySelector<HTMLElement>(
      'textarea.inputarea, .native-edit-context, textarea.ace_text-input, .CodeMirror textarea, .cm-content, textarea',
    );
    const target = input || (editor as HTMLElement);
    return {
      kind: 'paste',
      set(code: string) {
        (editor as HTMLElement).scrollIntoView({ block: 'center' });
        target.focus();
        pressSelectAll(target);
        if (target.isContentEditable) {
          document.execCommand('selectAll');
        }
        if (!pasteInto(target, code)) {
          // The editor ignored the paste event: insert as typed text instead
          if (target instanceof HTMLTextAreaElement) {
            target.select();
          }
          document.execCommand('insertText', false, code);
        }
      },
      // A pasted editor cannot be read back without its API
      get: () => null,
    };
  };

  const findEditor = (request: EditorRequest): Handle => {
    const scope = scopeElement(request.scope);
    if (!scope) {
      return null;
    }
    if (request.textarea) {
      return findTextarea(scope, request.textarea);
    }
    const finders: Record<string, (s: Element) => Handle> = {
      monaco: findMonaco,
      ace: findAce,
      cm5: findCm5,
      cm6: findCm6,
      paste: findPaste,
      textarea: s => findTextarea(s),
    };
    // "paste" comes before "textarea" so a test-case input box is never mistaken for the code editor
    const order = ['monaco', 'ace', 'cm5', 'cm6', 'paste', 'textarea'];
    if (request.prefer && finders[request.prefer]) {
      order.splice(order.indexOf(request.prefer), 1);
      order.unshift(request.prefer);
    }
    for (const name of order) {
      try {
        const handle = finders[name](scope);
        if (handle) {
          return handle;
        }
      } catch (err) {
        // Try the next kind of editor
      }
    }
    return null;
  };

  if (op === 'hasEditor') {
    return { ok: findEditor(payload || {}) !== null };
  }

  if (op === 'setCode') {
    const request = payload as EditorRequest;
    const handle = findEditor(request);
    if (handle === null) {
      return { ok: false, error: 'No code editor found on the page' } as EditorResult;
    }
    try {
      handle.set(request.code);
      if (request.alsoTextarea) {
        document
          .querySelectorAll<HTMLTextAreaElement>(request.alsoTextarea)
          .forEach(ta => setTextarea(ta, request.code));
      }
    } catch (err) {
      return { ok: false, kind: handle.kind, error: String((err as any)?.message || err) } as EditorResult;
    }
    const value = handle.get();
    return {
      ok: true,
      kind: handle.kind,
      verified: value !== null && normalize(value) === normalize(request.code),
    } as EditorResult;
  }

  if (op === 'getCode') {
    const handle = findEditor(payload || {});
    return handle === null ? { ok: false } : { ok: true, kind: handle.kind, value: handle.get() };
  }

  if (op === 'codechefLanguages') {
    return fetch('/api/ide/all/languages/all', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then(r => r.json())
      .then(json => ({ ok: true, languages: json.languages || [] }))
      .catch(err => ({ ok: false, error: String(err) }));
  }

  if (op === 'codechefSubmit') {
    const token = w.csrfToken;
    if (!token) {
      return { ok: false, error: 'CodeChef CSRF token not found. Are you logged in?' };
    }
    const body = new URLSearchParams();
    body.set('sourceCode', payload.source);
    body.set('language', payload.languageId);
    body.set('problemCode', payload.problemCode);
    body.set('contestCode', payload.contestCode);
    return fetch('/api/ide/submit', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'x-csrf-token': token,
      },
      body: body.toString(),
    })
      .then(r => r.json())
      .then(json => {
        if (json.status === 'error' || json.upid === undefined) {
          return { ok: false, error: JSON.stringify(json.errors || json).slice(0, 300) };
        }
        return { ok: true, upid: String(json.upid) };
      })
      .catch(err => ({ ok: false, error: String(err) }));
  }

  return { ok: false, error: `Unknown operation ${op}` };
}
