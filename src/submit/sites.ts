import { isVisible, query, queryAny, realClick, setSelectValue, sleep, textOf, waitFor } from './dom';
import { clickTabWithText, leafOptions, runSpec } from './engine';
import { pickLanguage } from './languages';
import { Outcome, SiteDefinition, SiteSpec, SubmitContext } from './types';

// Every site CP Editor can submit to. The generic flow (engine.ts) finds the code editor,
// the language box and the Submit button on its own; the entries below add what each site
// needs on top of that. Sites without a `spec` use the generic flow as is.

function host(url: URL): string {
  return url.hostname.replace(/^www\./, '');
}

function hostIs(...names: string[]): (url: URL) => boolean {
  return url => names.some(name => host(url) === name || host(url).endsWith('.' + name));
}

function rewrite(url: URL, regex: RegExp, replacement: (m: RegExpExecArray) => string): string | null {
  const match = regex.exec(url.pathname);
  return match === null ? null : url.origin + replacement(match);
}

// ---------- Codeforces ----------

const codeforcesRules: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^\/contest\/(\d+)\/problem\/([^/]+)\/?$/, m => `/contest/${m[1]}/submit/${m[2]}`],
  [/^\/gym\/(\d+)\/problem\/([^/]+)\/?$/, m => `/gym/${m[1]}/submit/${m[2]}`],
  [/^\/problemset\/gymProblem\/(\d+)\/([^/]+)\/?$/, m => `/gym/${m[1]}/submit/${m[2]}`],
  [/^\/group\/([^/]+)\/contest\/(\d+)\/problem\/([^/]+)\/?$/, m => `/group/${m[1]}/contest/${m[2]}/submit/${m[3]}`],
  [
    /^\/edu\/course\/([^/]+)\/lesson\/([^/]+)\/([^/]+)\/practice\/contest\/(\d+)\/problem\/([^/]+)\/?$/,
    m => `/edu/course/${m[1]}/lesson/${m[2]}/${m[3]}/practice/contest/${m[4]}/submit`,
  ],
  [/^\/problemset\/problem\/(\d+)\/([^/]+)\/?$/, m => `/problemset/submit/${m[1]}/${m[2]}`],
  [/^\/problemsets\/acmsguru\/problem\/(\d+)\/([^/]+)\/?$/, m => `/problemsets/acmsguru/submit/${m[1]}/${m[2]}`],
];

function codeforcesIndex(problemUrl: string): string | null {
  try {
    const path = new URL(problemUrl).pathname;
    const match = /\/(?:problem|submit)\/(?:\d+\/)?([A-Za-z][0-9]?)\/?$/.exec(path);
    return match === null ? null : match[1].toUpperCase();
  } catch (err) {
    return null;
  }
}

const codeforces: SiteDefinition = {
  name: 'Codeforces',
  matches: ['https://codeforces.com/*', 'https://*.codeforces.com/*'],
  test: hostIs('codeforces.com'),
  submitPage(url) {
    if (/\/submit/.test(url.pathname)) {
      return null;
    }
    for (const [regex, to] of codeforcesRules) {
      const target = rewrite(url, regex, to);
      if (target !== null) {
        return target;
      }
    }
    return null;
  },
  spec: {
    ready: 'textarea[name="source"], #sourceCodeTextarea',
    async prepare(ctx) {
      const indexSelect = query<HTMLSelectElement>('select[name="submittedProblemIndex"]');
      const index = codeforcesIndex(ctx.job.url) || codeforcesIndex(location.href);
      if (indexSelect && index) {
        const i = [...indexSelect.options].findIndex(o => o.value.toUpperCase() === index);
        if (i !== -1 && indexSelect.selectedIndex !== i) {
          setSelectValue(indexSelect, i);
        }
      }
    },
    language: { select: 'select[name="programTypeId"]' },
    editor: { prefer: 'cm5', alsoTextarea: 'textarea[name="source"]' },
    submit: () => {
      const textarea = document.querySelector('textarea[name="source"]');
      const form = textarea && textarea.closest('form');
      return form ? form.querySelector<HTMLElement>('input[type="submit"]') : null;
    },
  },
};

// ---------- AtCoder ----------

const atcoder: SiteDefinition = {
  name: 'AtCoder',
  matches: ['https://atcoder.jp/*'],
  test: hostIs('atcoder.jp'),
  submitPage: url =>
    /\/submit$/.test(url.pathname)
      ? null
      : rewrite(
          url,
          /^\/contests\/([^/]+)\/tasks\/([^/]+)\/?$/,
          m => `/contests/${m[1]}/submit?taskScreenName=${m[2]}`,
        ),
  spec: {
    ready: 'select[name="data.LanguageId"]',
    language: { select: 'select[name="data.LanguageId"]' },
    editor: { prefer: 'ace', alsoTextarea: 'textarea[name="sourceCode"]' },
    submit: '#submit',
  },
};

// ---------- CSES ----------

async function csesOption(ctx: SubmitContext): Promise<boolean> {
  const option = await waitFor(() => queryAny<HTMLSelectElement>('select[name="option"]'), 1500);
  if (!option) {
    return true; // this language has no version box
  }
  const texts = [...option.options].map(o => o.textContent.trim());
  let index = pickLanguage(ctx.kind, texts, ctx.settings.prefs);
  if (index === -1 && ctx.kind === 'cpp') {
    // Options are just "C++11", "C++17", ...
    index = pickLanguage(
      ctx.kind,
      texts.map(t => `C++ ${t}`),
      ctx.settings.prefs,
    );
  }
  if (index === -1) {
    // e.g. "CPython3" / "PyPy3"
    index = texts.findIndex(t => (ctx.settings.prefs.python === 'pypy' ? /pypy/i : /cpython/i).test(t));
  }
  if (index !== -1 && option.selectedIndex !== index) {
    setSelectValue(option, index);
  }
  return true;
}

const cses: SiteDefinition = {
  name: 'CSES',
  matches: ['https://cses.fi/*'],
  test: hostIs('cses.fi'),
  submitPage: url => rewrite(url, /^\/(.+)\/task\/(\d+)\/?$/, m => `/${m[1]}/submit/${m[2]}/`),
  spec: {
    ready: 'input[type="file"]',
    language: { select: 'select[name="lang"]', after: csesOption },
    editor: { file: 'input[type="file"]' },
    submit: () => {
      const file = document.querySelector('input[type="file"]');
      const form = file && file.closest('form');
      return form ? form.querySelector<HTMLElement>('input[type="submit"], button[type="submit"]') : null;
    },
  },
};

// ---------- maang.in (AlgoZenith) ----------

const maang: SiteDefinition = {
  name: 'AlgoZenith',
  matches: ['https://maang.in/*', 'https://*.maang.in/*'],
  test: hostIs('maang.in'),
  spec: {
    language: {
      custom: {
        trigger: () =>
          [...document.querySelectorAll<HTMLElement>('button')].find(
            b => isVisible(b) && /^(C|C\+\+\s*\d*|Java\s*\d*|Python\s*\d*|PyPy\s*\d*|JavaScript)$/i.test(textOf(b)),
          ) || null,
        options: '[role="option"]',
      },
    },
    editor: { prefer: 'monaco' },
  },
};

// ---------- Library Checker ----------

const libraryChecker: SiteDefinition = {
  name: 'Library Checker',
  matches: ['https://judge.yosupo.jp/*'],
  test: hostIs('judge.yosupo.jp'),
  spec: {
    ready: '[role="combobox"][aria-labelledby="language-select-label"]',
    language: {
      custom: {
        trigger: '[role="combobox"][aria-labelledby="language-select-label"]',
        options: '[role="listbox"] [role="option"]',
      },
    },
    editor: { prefer: 'monaco', scope: 'form' },
    submit: 'form button[type="submit"]',
  },
};

// ---------- LeetCode ----------

const leetcode: SiteDefinition = {
  name: 'LeetCode',
  matches: ['https://leetcode.com/*'],
  test: hostIs('leetcode.com'),
  functionStyle: true,
  spec: {
    ready: '[data-e2e-locator="console-submit-button"]',
    language: {
      custom: {
        alreadySelected: ctx => {
          const button = document.querySelector('[data-e2e-locator="lang-selector-button"]');
          const current = button ? button.getAttribute('data-e2e-lang') : null;
          return current === { cpp: 'cpp', java: 'java', python: 'python3' }[ctx.kind];
        },
        trigger: '[data-e2e-locator="lang-selector-button"]',
        options: () => {
          const button = document.querySelector('[data-e2e-locator="lang-selector-button"]');
          const id = button ? button.getAttribute('aria-controls') : null;
          const popover = (id && document.getElementById(id)) || document.querySelector('[role="dialog"]');
          return leafOptions(popover);
        },
      },
    },
    editor: { prefer: 'monaco' },
    submit: '[data-e2e-locator="console-submit-button"]',
  },
};

// ---------- GeeksforGeeks ----------

const geeksforgeeks: SiteDefinition = {
  name: 'GeeksforGeeks',
  matches: ['https://www.geeksforgeeks.org/*', 'https://practice.geeksforgeeks.org/*'],
  test: hostIs('geeksforgeeks.org'),
  functionStyle: true,
  spec: {
    ready: '.ace_editor',
    language: {
      custom: {
        trigger: '[class*="problems_language_dropdown"]',
        options: '[class*="problems_language_dropdown"] .menu .item',
      },
    },
    editor: { prefer: 'ace' },
  },
};

// ---------- CodeChef (uses the same JSON endpoint as CodeChef's own IDE) ----------

function codechefTarget(url: URL): { contest: string; problem: string } | null {
  const path = url.pathname.replace(/\/+$/, '');
  const match = /^(?:\/([A-Za-z0-9_]+))?\/(?:problems|submit|problems-old)\/([A-Za-z0-9_]+)$/.exec(path);
  if (match === null) {
    return null;
  }
  const contest = match[1] && !/^(problems|practice)$/i.test(match[1]) ? match[1] : 'PRACTICE';
  return { contest, problem: match[2] };
}

const codechef: SiteDefinition = {
  name: 'CodeChef',
  matches: ['https://www.codechef.com/*'],
  test: hostIs('codechef.com'),
  async run(ctx): Promise<Outcome> {
    const target = codechefTarget(new URL(location.href)) || codechefTarget(new URL(ctx.job.url));
    if (target === null) {
      return {
        status: 'failed',
        message: "Couldn't tell which CodeChef problem this is. Your code is on the clipboard.",
      };
    }

    const list = await ctx.bridge.page('codechefLanguages', {});
    const languages: any[] = (list && list.languages) || [];
    const names = languages.map(l => `${l.full_name || ''} ${l.short_name || ''}`.trim());
    const index = pickLanguage(ctx.kind, names, ctx.settings.prefs);
    if (index === -1) {
      const filled = await runSpec(ctx, { editor: { prefer: 'ace' } });
      return filled.status === 'submitted'
        ? filled
        : { status: 'filled', message: `${filled.message} (CodeChef's language list didn't load.)` };
    }

    if (!ctx.settings.autoSubmit) {
      return runSpec({ ...ctx }, { editor: { prefer: 'ace' } });
    }

    if (!(await ctx.bridge.finish(ctx.handoff))) {
      return { status: 'failed', message: 'This code was already submitted from CP Editor, so it was not sent again.' };
    }

    const result = await ctx.bridge.page('codechefSubmit', {
      source: ctx.source,
      languageId: String(languages[index].id),
      problemCode: target.problem,
      contestCode: target.contest,
    });

    if (!result || !result.ok) {
      return {
        status: 'failed',
        message: `CodeChef refused the submission: ${(result && result.error) || 'unknown error'}. Your code is on the clipboard.`,
      };
    }

    location.assign(`https://www.codechef.com/viewsolution/${result.upid}`);
    return { status: 'submitted', message: `Submitted (${names[index]}). Opening the result...` };
  },
};

// ---------- KEP.uz (uses the same JSON endpoint as the site itself) ----------

function kepTarget(
  url: URL,
): { kind: 'contest'; contest: string; letter: string } | { kind: 'archive'; id: string } | null {
  const path = url.pathname;
  let match = /\/contests?\/(?:contest\/)?(\d+)\/problem\/([A-Za-z0-9_-]+)/.exec(path);
  if (match !== null) {
    return { kind: 'contest', contest: match[1], letter: match[2] };
  }
  match = /\/problems?\/(?:problem\/)?(\d+)/.exec(path);
  if (match !== null) {
    return { kind: 'archive', id: match[1] };
  }
  return null;
}

function cookie(name: string): string | null {
  const match = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(document.cookie);
  return match === null ? null : decodeURIComponent(match[1]);
}

const kep: SiteDefinition = {
  name: 'KEP.uz',
  matches: ['https://kep.uz/*'],
  test: hostIs('kep.uz'),
  async run(ctx): Promise<Outcome> {
    const target = kepTarget(new URL(location.href)) || kepTarget(new URL(ctx.job.url));
    if (target === null) {
      return runSpec(ctx, {});
    }

    const detailPath =
      target.kind === 'contest'
        ? `/api/contests/${target.contest}/problems/?django_language=en`
        : `/api/problems/${target.id}/?django_language=en`;

    let languages: any[];
    try {
      const detail = await (await fetch(detailPath, { credentials: 'include' })).json();
      if (target.kind === 'contest') {
        const entry =
          (Array.isArray(detail) ? detail : []).find(
            (p: any) => String(p.symbol || p.letter || '').toUpperCase() === target.letter.toUpperCase(),
          ) || (Array.isArray(detail) ? detail[0] : null);
        languages = (entry && entry.problem && entry.problem.availableLanguages) || [];
      } else {
        languages = detail.availableLanguages || [];
      }
    } catch (err) {
      languages = [];
    }

    const names = languages.map(l => `${l.langFull || ''} ${l.lang || ''}`.trim());
    const index = pickLanguage(ctx.kind, names, ctx.settings.prefs);
    const csrf = cookie('csrftoken');
    if (index === -1 || !csrf || !ctx.settings.autoSubmit) {
      return runSpec(ctx, {});
    }

    if (!(await ctx.bridge.finish(ctx.handoff))) {
      return { status: 'failed', message: 'This code was already submitted from CP Editor, so it was not sent again.' };
    }

    const body =
      target.kind === 'contest'
        ? { contest_problem: target.letter, source_code: ctx.source, lang: languages[index].lang }
        : { sourceCode: ctx.source, lang: languages[index].lang };
    const submitPath =
      target.kind === 'contest'
        ? `/api/contests/${target.contest}/submit/?django_language=en`
        : `/api/problems/${target.id}/submit/?django_language=en`;

    const response = await fetch(submitPath, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      return {
        status: 'failed',
        message: `KEP.uz refused the submission (HTTP ${response.status}). Are you logged in? Your code is on the clipboard.`,
      };
    }
    return {
      status: 'submitted',
      message: `Submitted (${names[index]}). Check your attempts on this page for the verdict.`,
    };
  },
};

// ---------- Sites with classic HTML forms ----------

const spoj: SiteDefinition = {
  name: 'SPOJ',
  matches: ['https://www.spoj.com/*', 'https://spoj.com/*'],
  test: hostIs('spoj.com'),
  submitPage: url => rewrite(url, /^\/problems\/([^/]+)\/?$/, m => `/submit/${m[1]}/`),
  spec: {
    ready: 'textarea[name="file"], select[name="lang"]',
    language: { select: 'select[name="lang"]' },
    editor: { alsoTextarea: 'textarea[name="file"]' },
    submit: () => {
      const select = document.querySelector('select[name="lang"]');
      const form = select && select.closest('form');
      return form ? form.querySelector<HTMLElement>('input[type="submit"], button[type="submit"], #submit') : null;
    },
  },
};

const usaco: SiteDefinition = {
  name: 'USACO',
  matches: ['https://usaco.org/*', 'http://usaco.org/*', 'https://www.usaco.org/*', 'http://www.usaco.org/*'],
  test: hostIs('usaco.org'),
  spec: {
    ready: 'input[type="file"]',
    language: { select: 'select[name="language"]' },
    editor: { file: 'input[type="file"]' },
  },
};

const usacoTraining: SiteDefinition = {
  name: 'USACO Training',
  matches: ['https://usaco.training/*', 'https://train.usaco.org/*'],
  test: hostIs('usaco.training', 'train.usaco.org'),
  spec: {
    ready: 'input[type="file"]',
    editor: { file: 'input[type="file"]' },
  },
};

const uva: SiteDefinition = {
  name: 'UVa Online Judge',
  matches: ['https://onlinejudge.org/*'],
  test: hostIs('onlinejudge.org'),
  submitPage(url) {
    const params = url.searchParams;
    if (params.get('page') !== 'show_problem' || !params.get('problem')) {
      return null;
    }
    const target = new URL(url.href);
    target.searchParams.set('page', 'submit_problem');
    target.searchParams.set('problemid', params.get('problem'));
    target.searchParams.delete('problem');
    return target.href;
  },
  spec: {
    ready: 'textarea[name="code"]',
    language: { radio: 'input[type="radio"][name="language"]' },
    editor: { textarea: 'textarea[name="code"]' },
  },
};

const poj: SiteDefinition = {
  name: 'POJ',
  matches: ['http://poj.org/*'],
  test: hostIs('poj.org'),
  submitPage: url =>
    url.pathname === '/problem' && url.searchParams.get('id')
      ? `${url.origin}/submit?problem_id=${url.searchParams.get('id')}`
      : null,
  spec: {
    ready: 'textarea[name="source"]',
    language: { select: 'select[name="language"]' },
    editor: { textarea: 'textarea[name="source"]' },
    submit: 'input[type="submit"][name="submit"], form input[type="submit"]',
  },
};

const hdu: SiteDefinition = {
  name: 'HDU Online Judge',
  matches: ['https://acm.hdu.edu.cn/*', 'http://acm.hdu.edu.cn/*'],
  test: hostIs('acm.hdu.edu.cn'),
  submitPage: url =>
    url.pathname === '/showproblem.php' && url.searchParams.get('pid')
      ? `${url.origin}/submit.php?pid=${url.searchParams.get('pid')}`
      : null,
  spec: {
    ready: 'textarea[name="usercode"]',
    language: { select: 'select[name="language"]' },
    editor: { textarea: 'textarea[name="usercode"]' },
  },
};

const timus: SiteDefinition = {
  name: 'Timus',
  matches: ['https://acm.timus.ru/*', 'https://timus.online/*'],
  test: hostIs('acm.timus.ru', 'timus.online'),
  submitPage: url => (url.pathname.toLowerCase() === '/problem.aspx' ? `${url.origin}/submit.aspx${url.search}` : null),
  spec: {
    ready: 'textarea[name="Source"]',
    language: { select: 'select[name="Language"]' },
    editor: { textarea: 'textarea[name="Source"]' },
  },
};

const dmoj: SiteDefinition = {
  name: 'DMOJ',
  matches: ['https://dmoj.ca/*'],
  test: hostIs('dmoj.ca'),
  submitPage: url => rewrite(url, /^\/problem\/([^/]+)\/?$/, m => `/problem/${m[1]}/submit`),
  spec: {
    ready: '#id_language, select[name="language"]',
    language: { select: '#id_language, select[name="language"]' },
    editor: { prefer: 'ace', alsoTextarea: '#id_source' },
  },
};

const beecrowd: SiteDefinition = {
  name: 'beecrowd',
  matches: ['https://judge.beecrowd.com/*'],
  test: hostIs('judge.beecrowd.com'),
  submitPage: url => rewrite(url, /^\/([a-z]{2})\/problems\/view\/(\d+)\/?$/, m => `/${m[1]}/runs/add/${m[2]}`),
  spec: {
    editor: { prefer: 'ace', alsoTextarea: 'textarea[name="source_code"], #source-code' },
  },
};

const kattis: SiteDefinition = {
  name: 'Kattis',
  matches: ['https://open.kattis.com/*', 'https://*.kattis.com/*'],
  test: hostIs('kattis.com'),
  submitPage: url => rewrite(url, /^(.*\/problems\/[^/]+)\/?$/, m => `${m[1]}/submit`),
};

const nthu: SiteDefinition = {
  name: 'NTHU Online Judge',
  matches: ['https://acm.cs.nthu.edu.tw/*'],
  test: hostIs('acm.cs.nthu.edu.tw'),
  submitPage: url => rewrite(url, /^\/problem\/(\d+)\/?$/, m => `/users/submit/${m[1]}`),
};

const techieDelight: SiteDefinition = {
  name: 'Techie Delight',
  matches: ['https://www.techiedelight.com/*'],
  test: hostIs('techiedelight.com'),
  functionStyle: true,
  spec: {
    ready: '#ide',
    language: { select: '#selectLanguageBtn' },
    editor: { prefer: 'ace' },
    submit: '#submitBtn',
  },
};

// ---------- Single-page apps handled by the generic flow ----------

const vjudge: SiteDefinition = {
  name: 'Virtual Judge',
  matches: ['https://vjudge.net/*'],
  test: hostIs('vjudge.net'),
  spec: {
    async prepare() {
      // The problem page opens the submit form in a dialog
      if (!query('#submit-solution, .modal.show textarea, .modal.in textarea')) {
        const button =
          query('#btn-submit') ||
          [...document.querySelectorAll<HTMLElement>('button, a.btn')].find(
            b => isVisible(b) && /^submit$/i.test(textOf(b)),
          );
        if (button) {
          realClick(button);
          await waitFor(() => query('.modal.show, .modal.in, [role="dialog"]'), 5000);
          await sleep(500);
        }
      }
    },
    language: { select: '#submit-language, .modal select[name="language"]' },
    editor: { scope: '.modal.show, .modal.in, [role="dialog"]' },
    submit: () => {
      const modal = query('.modal.show, .modal.in, [role="dialog"]');
      if (!modal) {
        return null;
      }
      const buttons = [...modal.querySelectorAll<HTMLElement>('button, input[type="submit"]')].filter(
        b => isVisible(b) && /^submit$/i.test(textOf(b)),
      );
      return buttons.length === 1 ? buttons[0] : null;
    },
  },
};

const eolymp: SiteDefinition = {
  name: 'Eolymp',
  matches: ['https://eolymp.com/*', 'https://basecamp.eolymp.com/*'],
  test: hostIs('eolymp.com'),
  spec: {
    async prepare() {
      // The code editor is on the "Editor" tab
      clickTabWithText(/^editor$/i);
      await sleep(800);
    },
    editor: { prefer: 'monaco' },
  },
};

const code360: SiteDefinition = {
  name: 'Code360',
  matches: ['https://www.naukri.com/code360/*'],
  test: url => hostIs('naukri.com')(url) && url.pathname.startsWith('/code360/'),
  functionStyle: true,
  spec: { editor: { prefer: 'monaco' } },
};

function generic(
  name: string,
  matches: string[],
  hosts: string[],
  extra: Partial<SiteDefinition> = {},
): SiteDefinition {
  return { name, matches, test: hostIs(...hosts), ...extra };
}

export const sites: SiteDefinition[] = [
  codeforces,
  atcoder,
  cses,
  maang,
  libraryChecker,
  leetcode,
  geeksforgeeks,
  codechef,
  kep,
  spoj,
  usaco,
  usacoTraining,
  uva,
  poj,
  hdu,
  timus,
  dmoj,
  beecrowd,
  kattis,
  nthu,
  techieDelight,
  vjudge,
  eolymp,
  code360,
  generic('HackerRank', ['https://www.hackerrank.com/*'], ['hackerrank.com'], {
    spec: { editor: { prefer: 'monaco' } },
  }),
  generic('HackerEarth', ['https://www.hackerearth.com/*'], ['hackerearth.com']),
  generic('LightOJ', ['https://lightoj.com/*'], ['lightoj.com']),
  generic('Toph', ['https://toph.co/*'], ['toph.co']),
  generic('Newton School', ['https://my.newtonschool.co/*'], ['my.newtonschool.co']),
  generic('Jutge', ['https://jutge.org/*'], ['jutge.org']),
  generic('omegaUp', ['https://omegaup.com/*'], ['omegaup.com']),
  generic('Codebreaker', ['https://codebreaker.xyz/*'], ['codebreaker.xyz']),
  generic('TLX', ['https://tlx.toki.id/*'], ['tlx.toki.id']),
  generic(
    'Aizu Online Judge',
    ['https://onlinejudge.u-aizu.ac.jp/*', 'https://judge.u-aizu.ac.jp/*'],
    ['onlinejudge.u-aizu.ac.jp', 'judge.u-aizu.ac.jp'],
  ),
  generic('PTA', ['https://pintia.cn/*'], ['pintia.cn']),
  generic('LintCode', ['https://www.lintcode.com/*'], ['lintcode.com'], { functionStyle: true }),
  generic('CS Academy', ['https://csacademy.com/*'], ['csacademy.com']),
];

export function findSite(url: URL): SiteDefinition | null {
  return sites.find(site => site.test(url)) || null;
}

export function allMatchPatterns(): string[] {
  return [...new Set(sites.flatMap(site => site.matches))];
}

export type { SiteSpec };
