// Helpers for parsers of sites whose examples are written as "Input: a = 1, b = [2,3]".

/**
 * Splits `text` at top-level occurrences of `separator` (ignoring ones inside brackets or quotes).
 */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string = null;
  let current = '';

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote !== null) {
      current += c;
      if (c === '\\' && i + 1 < text.length) {
        current += text[++i];
      } else if (c === quote) {
        quote = null;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
    } else if ('[({'.includes(c)) {
      depth++;
    } else if ('])}'.includes(c)) {
      depth--;
    }
    if (c === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += c;
    }
  }
  parts.push(current);
  return parts;
}

/**
 * Turns "nums = [2,7,11,15], target = 9" (or the same on several lines) into
 * "[2,7,11,15]\n9\n": one value per line, in the order given, the format LeetCode
 * itself uses for custom test cases. Text without "name = value" pairs is returned as is.
 */
export function assignmentsToLines(text: string): string {
  const trimmed = text.trim();
  const pieces = trimmed
    .split(/\r?\n/)
    .flatMap(line => splitTopLevel(line, ','))
    .map(piece => piece.trim())
    .filter(piece => piece.length > 0);

  const assignment = /^[A-Za-z_][\w]*(\s*\[\s*\])*\s*=\s*([\s\S]*)$/;
  if (pieces.length === 0 || !assignment.test(pieces[0])) {
    return trimmed + '\n';
  }

  // Values may themselves contain top-level commas only inside brackets, so re-join
  // pieces that do not start a new "name =" pair onto the previous value
  const values: string[] = [];
  for (const piece of pieces) {
    const match = assignment.exec(piece);
    if (match !== null) {
      values.push(match[2].trim());
    } else if (values.length > 0) {
      values[values.length - 1] += ', ' + piece;
    }
  }

  return values.join('\n') + '\n';
}

/**
 * Waits until `selector` matches in the live page (for sites that render after loading),
 * then returns the page HTML. Falls back to `html` after the timeout.
 */
export async function htmlWhenReady(selector: string, html: string, timeoutMs = 10000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (document.querySelector(selector) !== null) {
      return document.documentElement.outerHTML;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return html;
}
