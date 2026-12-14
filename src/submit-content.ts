// Content script for submitting from CP Editor. It runs on the judges listed in
// src/submit/sites.ts, and does nothing unless the tab was opened by CP Editor's Submit button.

import { prepareSource } from './submit/code';
import { runSpec } from './submit/engine';
import { defaultLanguagePreferences, languageKind } from './submit/languages';
import {
  clearHandoff,
  Handoff,
  loadHandoff,
  parseHandoffFromHash,
  saveHandoff,
  SUBMIT_MESSAGE,
  SubmitJob,
} from './submit/protocol';
import { findSite } from './submit/sites';
import { Bridge, Outcome, SiteDefinition, SubmitContext, SubmitSettings } from './submit/types';
import { showNotice } from './submit/ui';
import { browser } from './utils/browser';
import { config } from './utils/config';

async function call(op: string, data: Record<string, any>): Promise<any> {
  const response: any = await browser.runtime.sendMessage({ type: SUBMIT_MESSAGE, op, ...data });
  if (!response) {
    throw new Error('the extension did not answer');
  }
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response.result;
}

const backgroundBridge: Bridge = {
  getJob: (handoff: Handoff) => call('job', { port: handoff.port, token: handoff.token }),
  finish: async (handoff: Handoff) => {
    if (handoff.inline === undefined) {
      return call('finish', { port: handoff.port, token: handoff.token });
    }
    // The code came in the address: remember in this tab that it was submitted, so it is never sent twice,
    // and tell CP Editor too when it can be reached
    const key = `__cpeditorSubmitted_${handoff.token}`;
    try {
      if (sessionStorage.getItem(key) !== null) {
        return false;
      }
      sessionStorage.setItem(key, '1');
    } catch (err) {
      // sessionStorage unavailable: still submit once
    }
    call('finish', { port: handoff.port, token: handoff.token }).catch((): void => undefined);
    return true;
  },
  page: (pageOp: string, payload: any) => call('page', { pageOp, payload }),
};

async function loadSettings(): Promise<SubmitSettings> {
  const mode = await config.get('submitMode');
  const cppStandard = await config.get('submitCppStandard');
  const python = await config.get('submitPython');
  return {
    autoSubmit: mode === 'auto',
    prefs: {
      cppStandard: Number.isInteger(cppStandard) ? cppStandard : defaultLanguagePreferences.cppStandard,
      python: python === 'pypy' ? 'pypy' : 'cpython',
    },
  };
}

function whenReady(fn: () => void): void {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => fn(), { once: true });
  } else {
    fn();
  }
}

export async function runSubmission(handoff: Handoff, site: SiteDefinition, bridge: Bridge): Promise<Outcome> {
  let job: SubmitJob | null;
  try {
    // The code travels in the address when possible; otherwise ask CP Editor for it
    job = handoff.inline !== undefined ? handoff.inline : await bridge.getJob(handoff);
  } catch (err) {
    return {
      status: 'failed',
      message: `Couldn't reach CP Editor (${err instanceof Error ? err.message : err}). Is it still open? Your code is on the clipboard: paste it and click Submit.`,
    };
  }

  if (!job) {
    return {
      status: 'failed',
      message: 'This submission has expired or was already sent. Click Submit in CP Editor again if you need to.',
    };
  }

  const kind = languageKind(job.language);
  if (kind === null) {
    return {
      status: 'failed',
      message: `CP Editor's language "${job.language}" is not supported here. Your code is on the clipboard.`,
    };
  }

  const ctx: SubmitContext = {
    job,
    handoff,
    kind,
    source: prepareSource(job.source, kind, site.functionStyle === true),
    settings: await loadSettings(),
    bridge,
  };
  if (typeof job.autoSubmit === 'boolean') {
    ctx.settings.autoSubmit = job.autoSubmit;
  }

  if (site.submitPage && !handoff.navigated) {
    const target = site.submitPage(new URL(location.href), ctx);
    if (target !== null && target !== location.href) {
      saveHandoff({ ...handoff, navigated: true });
      location.assign(target);
      return { status: 'navigating', message: `Opening the ${site.name} submit page...` };
    }
  }

  return site.run ? site.run(ctx) : runSpec(ctx, site.spec || {});
}

function main(): void {
  const { handoff: fromHash, remainingHash } = parseHandoffFromHash(location.hash);
  if (fromHash !== null) {
    saveHandoff(fromHash);
    // Remove the token from the address bar before the site's own scripts see it
    history.replaceState(history.state, '', location.pathname + location.search + remainingHash);
  }

  const handoff = fromHash || loadHandoff();
  if (handoff === null) {
    return;
  }

  const site = findSite(new URL(location.href));
  if (site === null) {
    return;
  }

  whenReady(() => {
    showNotice(`Submitting to ${site.name}...`);
    runSubmission(handoff, site, backgroundBridge)
      .then(outcome => {
        if (outcome.status !== 'navigating') {
          clearHandoff();
        }
        showNotice(outcome.message, outcome.status === 'submitted' ? 8000 : 0);
      })
      .catch(err => {
        clearHandoff();
        showNotice(
          `Something went wrong (${err instanceof Error ? err.message : err}). Your code is on the clipboard: paste it and click Submit.`,
        );
      });
  });
}

main();
