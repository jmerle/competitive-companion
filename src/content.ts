// @ts-expect-error There are no types for this import
import Nanobar from 'nanobar';
import type { Runtime } from 'webextension-polyfill';
import { Message, MessageAction } from './models/messaging';
import { Parser } from './parsers/Parser';
import { parsers } from './parsers/parsers';
import { browser } from './utils/browser';
import { config } from './utils/config';
import { noop } from './utils/noop';

declare global {
  interface Window {
    nanoBar: {
      total: number;
      go(percentage: number): void;
      advance(delta: number): void;
    };
  }
}

async function getParserToUse(): Promise<Parser> {
  const url = window.location.href;

  const customRules = await config.get('customRules');
  for (const [expression, parserName] of customRules) {
    const pattern = new RegExp(expression);

    if (pattern.test(url)) {
      return getParserByName(parserName);
    }
  }

  for (const parser of parsers) {
    const hasMatchingPattern = parser.getRegularExpressions().some(r => r.test(url));
    const hasMatchingExcludedPattern = parser.getExcludedRegularExpressions().some(r => r.test(url));

    if (hasMatchingPattern && !hasMatchingExcludedPattern && parser.canHandlePage()) {
      return parser;
    }
  }

  return null;
}

function getParserByName(name: string): Parser {
  // ESBuild prefixes classes with an underscore when they have one or more static members
  const prefixedName = '_' + name;
  return parsers.find(parser => parser.constructor.name === name || parser.constructor.name === prefixedName);
}

// MathML (from MathJax 3 or plain <math>) as text: msup -> a^b, msub -> a_b, mfrac -> (a)/(b)
function mathMlToText(node: Element): string {
  const kids = Array.from(node.children);
  const t = (e: Element | undefined): string => (e !== undefined ? mathMlToText(e) : '');
  const wrap = (s: string): string => (s.trim().length > 1 ? `{${s.trim()}}` : s.trim());
  switch (node.localName) {
    case 'msup':
      return `${t(kids[0])}^${wrap(t(kids[1]))}`;
    case 'msub':
      return `${t(kids[0])}_${wrap(t(kids[1]))}`;
    case 'msubsup':
      return `${t(kids[0])}_${wrap(t(kids[1]))}^${wrap(t(kids[2]))}`;
    case 'mfrac':
      return `(${t(kids[0])})/(${t(kids[1])})`;
    case 'msqrt':
      return `sqrt(${kids.map(mathMlToText).join('')})`;
    case 'mroot':
      return `root(${t(kids[0])}, ${t(kids[1])})`;
    case 'annotation':
    case 'annotation-xml':
      return '';
    default:
      return kids.length === 0 ? (node.textContent ?? '') : kids.map(mathMlToText).join('');
  }
}

// The statement as text, keeping the maths readable: TeX from KaTeX / MathJax 2, MathML from MathJax 3,
// 10<sup>9</sup> as 10^9, a<sub>i</sub> as a_i, and pictures as their alt text
function statementText(element: HTMLElement): string {
  const root = element.cloneNode(true) as HTMLElement;
  const text = (value: string): Text => document.createTextNode(value);

  root.querySelectorAll('.katex').forEach(katex => {
    const tex = katex.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
    if (tex) {
      katex.replaceWith(text(` $${tex}$ `));
    }
  });

  root
    .querySelectorAll(
      '.MathJax_Preview, .MathJax, .MathJax_Display, .MathJax_CHTML, .MathJax_SVG, .MathJax_SVG_Display, .MJX_Assistive_MathML',
    )
    .forEach(rendered => rendered.remove());
  root.querySelectorAll('script[type^="math/tex"]').forEach(script => {
    const tex = (script.textContent ?? '').trim();
    const display = (script.getAttribute('type') ?? '').includes('mode=display');
    script.replaceWith(text(display ? `\n$$${tex}$$\n` : ` $${tex}$ `));
  });

  root.querySelectorAll('mjx-container').forEach(container => {
    const math = container.querySelector('math');
    container.replaceWith(text(math !== null ? ` $${mathMlToText(math).trim()}$ ` : ''));
  });
  root.querySelectorAll('math').forEach(math => math.replaceWith(text(` $${mathMlToText(math).trim()}$ `)));

  root.querySelectorAll('sup').forEach(sup => {
    const value = (sup.textContent ?? '').trim();
    sup.replaceWith(text(value.length > 1 ? `^{${value}}` : `^${value}`));
  });
  root.querySelectorAll('sub').forEach(sub => {
    const value = (sub.textContent ?? '').trim();
    sub.replaceWith(text(value.length > 1 ? `_{${value}}` : `_${value}`));
  });

  root.querySelectorAll('img').forEach(img => {
    const alt = (img.getAttribute('alt') ?? '').trim();
    img.replaceWith(text(alt.length > 0 ? ` [image: ${alt}] ` : ' [image] '));
  });
  root.querySelectorAll('script, style, noscript, svg, button').forEach(element => element.remove());

  // innerText keeps line breaks only for elements on the page: lay the copy out off-screen for a moment
  root.style.position = 'absolute';
  root.style.left = '-100000px';
  root.style.top = '0';
  root.style.width = '900px';
  document.body.appendChild(root);
  const result = root.innerText;
  root.remove();
  return result
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractStatement(): string {
  const selectors = [
    '.problem-statement', // Codeforces
    '#task-statement .lang-en', // AtCoder (English)
    '#task-statement',
    '[data-track-load="description_content"]', // LeetCode
    '#problem-statement',
    '[class*="problem-statement"]', // CodeChef
    '[class*="problemStatement"]',
    '.content .md', // CSES
    '#problem-body',
    '.problem-description',
    'article',
    'main',
  ];
  for (const selector of selectors) {
    const element = document.querySelector<HTMLElement>(selector);
    if (element === null || (element.innerText ?? '').trim().length <= 80) {
      continue;
    }
    try {
      return statementText(element).slice(0, 15000);
    } catch (err) {
      return element.innerText.trim().slice(0, 15000);
    }
  }
  return (document.body?.innerText ?? '').trim().slice(0, 15000);
}

async function parse(parser: Parser): Promise<void> {
  const bar = new Nanobar();
  window.nanoBar = bar;

  bar.total = 0;
  bar.advance = (delta: number) => {
    bar.total += delta;

    if (Math.abs(100 - bar.total) < 1e-6) {
      bar.total = 100;
    }

    bar.go(bar.total);
  };

  const styleTag = document.querySelector('#nanobarcss');
  styleTag.textContent = styleTag.textContent.replace('#000', '#3498db');

  try {
    const sendable = await parser.parse(window.location.href, document.documentElement.outerHTML);
    // CP Editor: the statement text, used only when you ask GitHub AI for expected outputs
    if ((sendable as any).tests !== undefined) {
      const statement = extractStatement();
      if (statement.length > 0) {
        (sendable as any).cpeditorStatement = statement;
      }
    }
    await sendable.send();
  } catch (err) {
    console.error(err);

    alert(
      [
        `Something went wrong while running Competitive Companion's ${parser.constructor.name}.`,
        'Open the browser console to see the error.',
        'Please open an issue at https://github.com/jmerle/competitive-companion/issues if you think this is a bug (make sure to include a link to this page).',
      ].join(' '),
    );
  }

  if (bar.total < 100) {
    bar.advance(100 - bar.total);
  }
}

async function handleMessage(message: Message | any, sender: Runtime.MessageSender): Promise<void> {
  if (sender.tab) {
    return;
  }

  if (message.action === MessageAction.Parse) {
    const parserName = message.payload.parserName;

    if (parserName === null) {
      getParserToUse().then(parser => {
        if (parser === null) {
          alert(
            [
              'Competitive Companion could not determine which parser to parse this page with.',
              'Please right-click on the plus icon and select the parser to use via the "Parse with" context menu.',
              'Please open an issue at https://github.com/jmerle/competitive-companion/issues if you think this is a bug (make sure to include a link to this page).',
            ].join(' '),
          );
          return;
        }

        parse(parser).then(noop).catch(noop);
      });
    } else {
      parse(getParserByName(parserName)).then(noop).catch(noop);
    }
  }

  browser.runtime.onMessage.removeListener(handleMessage);
}

browser.runtime.onMessage.addListener(handleMessage);
