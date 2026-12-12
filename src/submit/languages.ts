// Picks the right entry from a site's language list for CP Editor's language.

export type LanguageKind = 'cpp' | 'java' | 'python';

export interface LanguagePreferences {
  // Preferred C++ standard, e.g. 17 or 20. 0 means "newest available".
  cppStandard: number;
  // Which Python to use when a site has both
  python: 'cpython' | 'pypy';
}

export const defaultLanguagePreferences: LanguagePreferences = {
  cppStandard: 0,
  python: 'cpython',
};

export function languageKind(cpEditorLanguage: string): LanguageKind | null {
  const lang = (cpEditorLanguage || '').trim().toLowerCase();
  if (lang === 'c++' || lang === 'cpp' || lang.startsWith('c++')) {
    return 'cpp';
  }
  if (lang === 'java' || lang.startsWith('java ')) {
    return 'java';
  }
  if (lang.startsWith('python') || lang.startsWith('pypy') || lang === 'py') {
    return 'python';
  }
  return null;
}

function numbersIn(text: string): number[] {
  return (text.match(/\d+/g) || []).map(n => parseInt(n, 10));
}

function cppStandard(text: string): number {
  const match =
    /(?:c\+\+|g\+\+|cpp|gnu\+\+)\s*-?\s*(\d{2})(?!\d)/i.exec(text) || /c\+\+\s*\(\s*(\d{2})\s*\)/i.exec(text);
  if (match === null) {
    return 0;
  }
  const std = parseInt(match[1], 10);
  // 98 and 03 are older than 11
  return std >= 90 ? 1 : std <= 3 ? 2 : std;
}

function scoreCpp(text: string, prefs: LanguagePreferences): number {
  const t = text.trim();
  if (!/(c\+\+|g\+\+|cpp|clang\+\+|gnu\s*c\+\+)/i.test(t)) {
    return -1;
  }
  // Function-only judges, other dialects and C++/CLI are not what CP Editor compiles
  if (/(function|objective|c\+\+\s*\/\s*cli|\bcli\b|\bcuda\b|\bopenmp\b|\bmpi\b)/i.test(t)) {
    return -1;
  }

  const std = cppStandard(t);
  let score = 1000 + std * 10;
  if (prefs.cppStandard > 0 && std === prefs.cppStandard) {
    score += 100000;
  }
  if (/(gnu|g\+\+|gcc)/i.test(t)) {
    score += 5;
  }
  if (/64/.test(t)) {
    score += 3;
  }
  if (/clang/i.test(t)) {
    score -= 2;
  }
  if (/(msvc|visual)/i.test(t)) {
    score -= 50;
  }
  return score;
}

function scoreJava(text: string): number {
  const t = text.trim();
  if (!/\bjava\b/i.test(t) || /javascript/i.test(t)) {
    return -1;
  }
  if (/(kotlin|scala|groovy)/i.test(t)) {
    return -1;
  }
  const version = /(?:java|jdk|openjdk)\s*[^\d]{0,3}(\d{1,2})/i.exec(t);
  return 1000 + (version !== null ? parseInt(version[1], 10) : 0);
}

function scorePython(text: string, prefs: LanguagePreferences): number {
  const t = text.trim();
  if (!/(python|pypy|cpython|\bpy\s*3\b|\bpy3\b)/i.test(t)) {
    return -1;
  }
  if (/(python\s*2|pypy\s*2|\bpy\s*2\b|\(2\.\d)/i.test(t)) {
    return -1;
  }
  if (/(cython|jython|ironpython|micropython)/i.test(t)) {
    return -1;
  }

  const isPypy = /pypy/i.test(t);
  // Plain "Python" is Python 2 on some sites (LeetCode), so explicit 3 wins
  const explicit3 = /(python\s*3|pypy\s*3|py\s*3|\b3\.\d+)/i.test(t);
  let score = 1000;
  if (explicit3) {
    score += 500;
  }
  if ((prefs.python === 'pypy') === isPypy) {
    score += 200;
  }
  const nums = numbersIn(t).filter(n => n < 100);
  if (nums.length > 0) {
    score += Math.min(nums[nums.length - 1], 99) / 100;
  }
  return score;
}

export function scoreLanguage(kind: LanguageKind, optionText: string, prefs: LanguagePreferences): number {
  if (kind === 'cpp') {
    return scoreCpp(optionText, prefs);
  }
  if (kind === 'java') {
    return scoreJava(optionText);
  }
  return scorePython(optionText, prefs);
}

/**
 * Returns the index of the best option, or -1 when no option fits.
 */
export function pickLanguage(kind: LanguageKind, optionTexts: string[], prefs: LanguagePreferences): number {
  let best = -1;
  let bestScore = -1;
  optionTexts.forEach((text, index) => {
    const score = scoreLanguage(kind, text || '', prefs);
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return bestScore >= 0 ? best : -1;
}

export function fileExtension(kind: LanguageKind): string {
  return kind === 'cpp' ? 'cpp' : kind === 'java' ? 'java' : 'py';
}

export function defaultFileName(kind: LanguageKind): string {
  return kind === 'cpp' ? 'main.cpp' : kind === 'java' ? 'Main.java' : 'main.py';
}
