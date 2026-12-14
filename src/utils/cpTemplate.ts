// Builds a ready C++ file for Codeforces / CodeChef / AtCoder-style problems: a contest template whose
// solve() already reads the input, worked out from the sample tests.
//
// The input shape is guessed from the samples (test count, n, arrays of n numbers, strings, grids,
// m lines of "u v"...). The guessed reader is then run on every sample; it is only used when it reads
// every sample exactly to the end. Otherwise solve() is left empty, so the file is never wrong.
// "$(cursor)" marks where CP Editor puts the cursor.

type Kind = 'int' | 'str';

type Step =
  | { kind: 'scalars'; names: string[]; types: Kind[] }
  | { kind: 'vec'; name: string; size: string; type: Kind; perLine?: boolean }
  | { kind: 'grid'; name: string; rows: string }
  | { kind: 'rows'; name: string; rows: string; width: number; widthVar: string | null };

interface Schema {
  steps: Step[];
}

const INT = /^-?\d+$/;

function splitLines(input: string): string[][] {
  return input
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => line.split(/\s+/));
}

class Names {
  private used = new Set<string>(['t', 'x', 'row', 'i', 'j']);

  public take(pool: string[]): string {
    for (const name of pool) {
      if (!this.used.has(name)) {
        this.used.add(name);
        return name;
      }
    }
    let i = 1;
    while (this.used.has(`v${i}`)) {
      i++;
    }
    this.used.add(`v${i}`);
    return `v${i}`;
  }
}

const SCALAR_POOL = ['n', 'm', 'k', 'q', 'a', 'b', 'c', 'd', 'l', 'r', 'p', 'y', 'z', 'w', 'h'];
const ARRAY_POOL = ['a', 'b', 'c', 'p', 'h', 'w', 'arr', 'brr'];
const STRING_POOL = ['s', 'u', 'str', 's2', 's3'];

/** Infers the reading steps for one block of lines (one test case). Returns null when unsure. */
function inferBlock(lines: string[][]): Schema | null {
  const names = new Names();
  const vars: { name: string; value: number }[] = [];
  const steps: Step[] = [];

  // Most recent scalar holding this value
  const varWithValue = (value: number): string | null => {
    for (let i = vars.length - 1; i >= 0; i--) {
      if (vars[i].value === value) {
        return vars[i].name;
      }
    }
    return null;
  };

  let i = 0;
  while (i < lines.length) {
    const tokens = lines[i];
    const allInt = tokens.every(t => INT.test(t));
    const noInt = tokens.every(t => !INT.test(t));

    // A run of lines with the same width and kind starting here
    let run = 1;
    while (
      i + run < lines.length &&
      lines[i + run].length === tokens.length &&
      lines[i + run].every(t => INT.test(t)) === allInt &&
      lines[i + run].every(t => !INT.test(t)) === noInt
    ) {
      run++;
    }

    // Several lines whose count is a number read before: rows of a matrix, edges, queries, a grid
    const runVar = run >= 2 ? varWithValue(run) : null;
    if (runVar !== null && (allInt || (noInt && tokens.length === 1))) {
      if (noInt) {
        steps.push({ kind: 'grid', name: names.take(['g', 'grid', 'a']), rows: runVar });
      } else if (tokens.length === 1) {
        steps.push({ kind: 'vec', name: names.take(ARRAY_POOL), size: runVar, type: 'int', perLine: true });
      } else {
        const widthVar = tokens.length >= 2 ? varWithValue(tokens.length) : null;
        const isMatrix = widthVar !== null && widthVar !== runVar;
        steps.push({
          kind: 'rows',
          name: names.take(isMatrix ? ['a', 'grid', 'mat'] : tokens.length === 2 ? ['e', 'edges', 'qs'] : ['qs', 'e']),
          rows: runVar,
          width: tokens.length,
          widthVar: isMatrix ? widthVar : null,
        });
      }
      i += run;
      continue;
    }

    // One line whose length is a number read before: an array
    const lenVar = tokens.length >= 2 ? varWithValue(tokens.length) : null;
    if (lenVar !== null && (allInt || noInt)) {
      steps.push({
        kind: 'vec',
        name: names.take(allInt ? ARRAY_POOL : ['words', 'v']),
        size: lenVar,
        type: allInt ? 'int' : 'str',
      });
      i++;
      continue;
    }

    // A few values on one line: scalars
    if (tokens.length <= 4) {
      const types: Kind[] = tokens.map(t => (INT.test(t) ? 'int' : 'str'));
      const stepNames = types.map(type => names.take(type === 'int' ? SCALAR_POOL : STRING_POOL));
      types.forEach((type, k) => {
        if (type === 'int') {
          vars.push({ name: stepNames[k], value: Number(tokens[k]) });
        }
      });
      steps.push({ kind: 'scalars', names: stepNames, types });
      i++;
      continue;
    }

    return null;
  }

  return steps.length > 0 ? { steps } : null;
}

/** Runs the schema over the tokens; returns the position after it, or -1 when it does not fit. */
function simulate(schema: Schema, tokens: string[], start: number): number {
  const values = new Map<string, number>();
  let pos = start;

  const take = (count: number, type: Kind): boolean => {
    if (count < 0 || count > 1e6 || pos + count > tokens.length) {
      return false;
    }
    for (let k = 0; k < count; k++) {
      if (type === 'int' && !INT.test(tokens[pos + k])) {
        return false;
      }
    }
    pos += count;
    return true;
  };

  for (const step of schema.steps) {
    if (step.kind === 'scalars') {
      for (let k = 0; k < step.names.length; k++) {
        if (pos >= tokens.length || (step.types[k] === 'int' && !INT.test(tokens[pos]))) {
          return -1;
        }
        if (step.types[k] === 'int') {
          values.set(step.names[k], Number(tokens[pos]));
        }
        pos++;
      }
    } else if (step.kind === 'vec') {
      if (!take(values.get(step.size) ?? -1, step.type)) {
        return -1;
      }
    } else if (step.kind === 'grid') {
      if (!take(values.get(step.rows) ?? -1, 'str')) {
        return -1;
      }
    } else {
      const rows = values.get(step.rows) ?? -1;
      const width = step.widthVar !== null ? (values.get(step.widthVar) ?? -1) : step.width;
      if (rows < 0 || width < 0 || !take(rows * width, 'int')) {
        return -1;
      }
    }
  }
  return pos;
}

interface Plan {
  multi: boolean;
  schema: Schema;
}

function fits(plan: Plan, input: string): boolean {
  const tokens = input.split(/\s+/).filter(t => t.length > 0);
  if (tokens.length === 0) {
    return false;
  }
  let pos = 0;
  let count = 1;
  if (plan.multi) {
    if (!INT.test(tokens[0])) {
      return false;
    }
    count = Number(tokens[0]);
    pos = 1;
    if (count < 1 || count > 1e5) {
      return false;
    }
  }
  for (let c = 0; c < count; c++) {
    pos = simulate(plan.schema, tokens, pos);
    if (pos < 0) {
      return false;
    }
  }
  return pos === tokens.length;
}

/** Does the schema use its first number as the size of something (as "n" usually is)? */
function firstUsedAsSize(schema: Schema): boolean {
  const first = schema.steps[0];
  if (first.kind !== 'scalars' || first.types[0] !== 'int') {
    return false;
  }
  const name = first.names[0];
  // "n, then n lines of one value" reads the same as "t test cases of one value": not a sign of a single test
  return schema.steps.some(
    s =>
      (s.kind === 'vec' && s.size === name && s.perLine !== true) ||
      (s.kind === 'rows' && (s.rows === name || s.widthVar === name)),
  );
}

function candidates(input: string): Plan[] {
  const lines = splitLines(input);
  const plans: Plan[] = [];
  if (lines.length === 0) {
    return plans;
  }

  const single = inferBlock(lines);

  // Several test cases: first line is a single count, then that many blocks of the same shape
  const multiPlans: Plan[] = [];
  if (lines[0].length === 1 && INT.test(lines[0][0]) && lines.length > 1) {
    const rest = lines.slice(1);
    for (let k = 1; k <= rest.length; k++) {
      const schema = inferBlock(rest.slice(0, k));
      if (schema !== null) {
        const plan: Plan = { multi: true, schema };
        if (fits(plan, input)) {
          multiPlans.push(plan);
          break;
        }
      }
    }
  }

  const singlePlan: Plan | null = single !== null ? { multi: false, schema: single } : null;
  if (singlePlan !== null && fits(singlePlan, input) && firstUsedAsSize(single)) {
    plans.push(singlePlan, ...multiPlans);
  } else {
    plans.push(...multiPlans);
    if (singlePlan !== null && fits(singlePlan, input)) {
      plans.push(singlePlan);
    }
  }
  return plans;
}

function cppType(type: Kind): string {
  return type === 'int' ? 'int' : 'string';
}

function readingCode(schema: Schema): string[] {
  const out: string[] = [];
  for (const step of schema.steps) {
    if (step.kind === 'scalars') {
      // Group by type, keep reading order
      const decl: string[] = [];
      let k = 0;
      while (k < step.names.length) {
        const type = step.types[k];
        const group: string[] = [];
        while (k < step.names.length && step.types[k] === type) {
          group.push(step.names[k]);
          k++;
        }
        decl.push(`${cppType(type)} ${group.join(', ')};`);
      }
      out.push(`${decl.join(' ')} cin >> ${step.names.join(' >> ')};`);
    } else if (step.kind === 'vec') {
      out.push(`vector<${cppType(step.type)}> ${step.name}(${step.size});`);
      out.push(`for (auto &x : ${step.name}) cin >> x;`);
    } else if (step.kind === 'grid') {
      out.push(`vector<string> ${step.name}(${step.rows});`);
      out.push(`for (auto &row : ${step.name}) cin >> row;`);
    } else if (step.widthVar !== null) {
      out.push(`vector<vector<int>> ${step.name}(${step.rows}, vector<int>(${step.widthVar}));`);
      out.push(`for (auto &row : ${step.name}) for (auto &x : row) cin >> x;`);
    } else if (step.width === 2) {
      out.push(`vector<pair<int, int>> ${step.name}(${step.rows});`);
      out.push(`for (auto &[u, v] : ${step.name}) cin >> u >> v;`);
    } else {
      out.push(`vector<array<int, ${step.width}>> ${step.name}(${step.rows});`);
      out.push(`for (auto &row : ${step.name}) for (auto &x : row) cin >> x;`);
    }
  }
  return out;
}

const HEAD = `#include <bits/stdc++.h>
using namespace std;

#define int long long
#define all(x) (x).begin(), (x).end()
#define rall(x) (x).rbegin(), (x).rend()
#define sz(x) (int)(x).size()
#define pb push_back
#define endl '\\n'

using pii = pair<int, int>;
using vi = vector<int>;
using vvi = vector<vector<int>>;

const int MOD = 1e9 + 7;
const int INF = 1e18;

// dbg(a, n, v) prints to stderr on your computer only (judges define ONLINE_JUDGE)
template <class A, class B> ostream &operator<<(ostream &os, const pair<A, B> &p) { return os << '(' << p.first << ", " << p.second << ')'; }
template <class T, class = decltype(begin(declval<T>())), class = enable_if_t<!is_same_v<T, string>>>
ostream &operator<<(ostream &os, const T &v) { os << '['; bool f = true; for (auto &x : v) { os << (f ? "" : ", ") << x; f = false; } return os << ']'; }
#ifndef ONLINE_JUDGE
#define dbg(...) cerr << "[" << #__VA_ARGS__ << "]: ", dbgOut(__VA_ARGS__)
template <class... T> void dbgOut(const T &...x) { ((cerr << x << ' '), ...); cerr << '\\n'; }
#else
#define dbg(...)
#endif
`;

/**
 * Returns the ready file, or null when there are no samples to learn from.
 */
function findPlan(samples: string[]): Plan | null {
  // The first guess that reads every sample exactly
  for (const candidate of candidates(samples[0])) {
    if (samples.every(input => fits(candidate, input))) {
      return candidate;
    }
  }
  return null;
}

/**
 * The input reading code alone (no indentation) and whether there are several test cases,
 * so CP Editor can put them into your own template. null when the samples are unclear.
 */
export function analyseInput(inputs: string[]): { lines: string[]; multi: boolean } | null {
  const samples = inputs.filter(input => input.trim().length > 0);
  if (samples.length === 0) {
    return null;
  }
  const plan = findPlan(samples);
  return plan === null ? null : { lines: readingCode(plan.schema), multi: plan.multi };
}

export function buildCpTemplate(inputs: string[]): string | null {
  const samples = inputs.filter(input => input.trim().length > 0);
  if (samples.length === 0) {
    return null;
  }

  const plan = findPlan(samples);

  const body: string[] = plan !== null ? [...readingCode(plan.schema).map(line => `    ${line}`), ''] : [];
  body.push('    $(cursor)');

  let main = 'signed main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n';
  if (plan === null) {
    main += '    int t = 1;\n    // cin >> t; // several test cases\n    while (t--) solve();\n';
  } else if (plan.multi) {
    main += '    int t;\n    cin >> t;\n    while (t--) solve();\n';
  } else {
    main += '    solve();\n';
  }
  main += '    return 0;\n}\n';

  return `${HEAD}\nvoid solve() {\n${body.join('\n')}\n}\n\n${main}`;
}
