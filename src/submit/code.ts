import { LanguageKind } from './languages';

// Turns the file CP Editor has open into what a site expects.
//
// Anywhere: if the file has a line containing "cpeditor-submit-begin" and one containing
// "cpeditor-submit-end" (in any comment style), only the lines between them are submitted.
//
// Function-style sites (LeetCode, GeeksforGeeks, LintCode, Code360, Techie Delight) run your
// class with their own main(), so without markers the local test driver is removed:
//   C++    : the main() function
//   Java   : the class holding public static void main (or only the method, if it is inside Solution)
//   Python : the `if __name__ == "__main__":` block and other top-level statements that read input or run code

export function extractMarkedRegion(source: string): string | null {
  const lines = source.split(/\r?\n/);
  const begin = lines.findIndex(line => /cpeditor-submit-begin/i.test(line));
  if (begin === -1) {
    return null;
  }
  let end = -1;
  for (let i = begin + 1; i < lines.length; i++) {
    if (/cpeditor-submit-end/i.test(lines[i])) {
      end = i;
      break;
    }
  }
  if (end === -1) {
    end = lines.length;
  }
  return (
    lines
      .slice(begin + 1, end)
      .join('\n')
      .trim() + '\n'
  );
}

/**
 * Finds the index of the brace that closes the one at `openIndex`, skipping strings,
 * character literals and comments. Returns -1 if it is never closed.
 */
export function findMatchingBrace(code: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < code.length; i++) {
    const c = code[i];
    const next = code[i + 1];

    if (c === '/' && next === '/') {
      const nl = code.indexOf('\n', i);
      if (nl === -1) {
        return -1;
      }
      i = nl;
      continue;
    }
    if (c === '/' && next === '*') {
      const close = code.indexOf('*/', i + 2);
      if (close === -1) {
        return -1;
      }
      i = close + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      // Raw strings R"( ... )" are rare in solutions; treat them like normal strings
      let j = i + 1;
      while (j < code.length && code[j] !== c) {
        if (code[j] === '\\') {
          j++;
        }
        if (code[j] === '\n' && c === "'") {
          break;
        }
        j++;
      }
      i = j;
      continue;
    }
    if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

function removeRange(code: string, start: number, end: number): string {
  // Also remove the whole first line's indentation and the line break after the block
  let s = start;
  while (s > 0 && (code[s - 1] === ' ' || code[s - 1] === '\t')) {
    s--;
  }
  let e = end + 1;
  if (code[e] === '\r') {
    e++;
  }
  if (code[e] === '\n') {
    e++;
  }
  return code.slice(0, s) + code.slice(e);
}

function stripCppMain(code: string): string {
  const regex =
    /(^|\n)[ \t]*(?:(?:static|inline)\s+)?(?:int|signed|int32_t|auto)\s+main\s*\([^)]*\)\s*(?:->\s*int\s*)?\{/g;
  const match = regex.exec(code);
  if (match === null) {
    return code;
  }
  const start = match.index + match[1].length;
  const open = match.index + match[0].length - 1;
  const close = findMatchingBrace(code, open);
  if (close === -1) {
    return code;
  }
  return removeRange(code, start, close);
}

function stripJavaMain(code: string): string {
  const mainRegex = /(public\s+)?static\s+(public\s+)?void\s+main\s*\(/g;
  const mainMatch = mainRegex.exec(code);
  if (mainMatch === null) {
    return code;
  }

  // Find the class that contains main
  const classRegex = /(^|\n)[ \t]*((?:public|final|abstract|static)\s+)*class\s+(\w+)[^{]*\{/g;
  let owner: { start: number; open: number; close: number; name: string } = null;
  let classMatch: RegExpExecArray;
  while ((classMatch = classRegex.exec(code)) !== null) {
    const open = classMatch.index + classMatch[0].length - 1;
    const close = findMatchingBrace(code, open);
    if (close !== -1 && open < mainMatch.index && mainMatch.index < close) {
      const start = classMatch.index + classMatch[1].length;
      if (owner === null || start > owner.start) {
        owner = { start, open, close, name: classMatch[3] };
      }
    }
  }

  if (owner === null) {
    return code;
  }

  if (owner.name === 'Solution') {
    // Only remove the main method itself
    const methodStart = code.lastIndexOf('\n', mainMatch.index) + 1;
    const methodOpen = code.indexOf('{', mainMatch.index);
    const methodClose = findMatchingBrace(code, methodOpen);
    if (methodOpen === -1 || methodClose === -1) {
      return code;
    }
    return removeRange(code, methodStart, methodClose);
  }

  return removeRange(code, owner.start, owner.close);
}

function stripPythonDriver(code: string): string {
  const lines = code.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;

  for (const line of lines) {
    const isTopLevel = line.length > 0 && !/^[ \t]/.test(line);
    const trimmed = line.trim();

    if (isTopLevel && trimmed.length > 0 && !trimmed.startsWith('#')) {
      const keep =
        /^(import|from)\s/.test(trimmed) ||
        /^(async\s+)?(def|class)\s/.test(trimmed) ||
        trimmed.startsWith('@') ||
        // Constants such as MOD = 10**9 + 7, but not lines that read input or call things
        (/^[A-Za-z_][\w, ]*=[^=]/.test(trimmed) &&
          !/(input\s*\(|stdin|open\s*\(|print\s*\(|\w+\s*\(\s*\)\s*\.)/.test(trimmed));
      skipping = !keep;
    }

    if (!skipping) {
      out.push(line);
    }
  }

  return out.join('\n');
}

export function stripLocalDriver(source: string, kind: LanguageKind): string {
  let result: string;
  if (kind === 'cpp') {
    result = stripCppMain(source);
  } else if (kind === 'java') {
    result = stripJavaMain(source);
  } else {
    result = stripPythonDriver(source);
  }
  return result.replace(/\s+$/, '') + '\n';
}

/** Returns only the `class Solution` block (C++, Java or Python), or null if there is none. */
export function extractSolutionClass(source: string, kind: LanguageKind): string | null {
  if (kind === 'python') {
    const lines = source.split(/\r?\n/);
    const start = lines.findIndex(line => /^class\s+Solution\b/.test(line));
    if (start === -1) {
      return null;
    }
    let end = start + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^[ \t]/.test(lines[end]))) {
      end++;
    }
    return lines.slice(start, end).join('\n').trimEnd() + '\n';
  }
  const match = /(^|\n)[ \t]*(public\s+)?class\s+Solution\b[^{;]*\{/.exec(source);
  if (match === null) {
    return null;
  }
  const start = match.index + match[1].length;
  const open = match.index + match[0].length - 1;
  const close = findMatchingBrace(source, open);
  if (close === -1) {
    return null;
  }
  let end = close + 1;
  if (kind === 'cpp') {
    const semi = /^\s*;/.exec(source.slice(end));
    end += semi !== null ? semi[0].length : 0;
    return source.slice(start, end).trim().replace(/\}$/, '};') + '\n';
  }
  return source.slice(start, end).trim() + '\n';
}

export function prepareSource(source: string, kind: LanguageKind, functionStyle: boolean): string {
  const marked = extractMarkedRegion(source);
  if (marked !== null) {
    return marked;
  }
  if (!functionStyle) {
    // Codeforces, CodeChef, AtCoder...: the whole file, exactly as written
    return source;
  }
  // LeetCode-style: only the Solution class (the site adds its own includes and main)
  const solution = extractSolutionClass(source, kind);
  return solution !== null ? solution : stripLocalDriver(source, kind);
}
