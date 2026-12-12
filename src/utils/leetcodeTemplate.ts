// Builds the local C++ file CP Editor opens for a LeetCode problem:
//   #include <bits/stdc++.h> + LeetCode's starter code + a short main() written for this problem.
// "$(cursor)" marks where CP Editor puts the cursor (inside your function).
// On submit only "class Solution" is pasted, so main() and the struct definitions never reach LeetCode.
//
// The input format matches what the parser puts in the test cases (see plainValue in examples.ts):
// one line per argument; arrays as space separated values; 2D arrays as a row count line, then one line per row.

type Base = 'int' | 'long long' | 'double' | 'bool' | 'char' | 'string';

interface CppType {
  kind: 'scalar' | 'vec' | 'grid' | 'list' | 'tree' | 'void';
  base?: Base;
}

interface MetaParam {
  name: string;
  type: string;
}

interface Meta {
  name?: string;
  classname?: string;
  params?: MetaParam[];
  return?: { type: string };
}

const BASES: Record<string, Base> = {
  integer: 'int',
  int: 'int',
  long: 'long long',
  double: 'double',
  float: 'double',
  boolean: 'bool',
  character: 'char',
  char: 'char',
  string: 'string',
};

function parseType(raw: string): CppType | null {
  let t = (raw || '').trim();
  if (t === 'void') {
    return { kind: 'void' };
  }
  if (t === 'ListNode') {
    return { kind: 'list' };
  }
  if (t === 'TreeNode') {
    return { kind: 'tree' };
  }

  let depth = 0;
  for (;;) {
    if (t.endsWith('[]')) {
      t = t.slice(0, -2);
      depth++;
    } else if (t.startsWith('list<') && t.endsWith('>')) {
      t = t.slice(5, -1);
      depth++;
    } else {
      break;
    }
  }

  const base = BASES[t];
  if (base === undefined || depth > 2) {
    return null;
  }
  return { kind: depth === 0 ? 'scalar' : depth === 1 ? 'vec' : 'grid', base };
}

function cppName(type: CppType): string {
  switch (type.kind) {
    case 'scalar':
      return type.base;
    case 'vec':
      return `vector<${type.base}>`;
    case 'grid':
      return `vector<vector<${type.base}>>`;
    case 'list':
      return 'ListNode*';
    case 'tree':
      return 'TreeNode*';
    default:
      return 'void';
  }
}

function scalarFrom(base: Base, expr: string): string {
  switch (base) {
    case 'int':
      return `stoi(${expr})`;
    case 'long long':
      return `stoll(${expr})`;
    case 'double':
      return `stod(${expr})`;
    case 'bool':
      return `(${expr} == "true")`;
    case 'char':
      return `(${expr}.empty() ? ' ' : ${expr}[0])`;
    default:
      return expr;
  }
}

// Reads one space separated line (already in `line`) into the vector `target`
function readRow(base: Base, target: string, indent: string): string {
  if (base === 'bool') {
    return `${indent}{ stringstream ss(line); string x; while (ss >> x) ${target}.push_back(x == "true"); }`;
  }
  const elem = base === 'string' ? 'string' : base;
  return `${indent}{ stringstream ss(line); ${elem} x; while (ss >> x) ${target}.push_back(x); }`;
}

function readCode(type: CppType, name: string): string[] {
  const i = '    ';
  switch (type.kind) {
    case 'scalar':
      return [`${i}getline(cin, line); ${type.base} ${name} = ${scalarFrom(type.base, 'line')};`];
    case 'vec':
      return [`${i}getline(cin, line); vector<${type.base}> ${name};`, readRow(type.base, name, i)];
    case 'grid':
      return [
        `${i}getline(cin, line); vector<vector<${type.base}>> ${name}(line.empty() ? 0 : stoi(line));`,
        `${i}for (auto &row : ${name}) {`,
        `${i}    getline(cin, line);`,
        readRow(type.base, 'row', i + '    '),
        `${i}}`,
      ];
    case 'list':
      return [
        `${i}getline(cin, line); ListNode* ${name} = nullptr;`,
        `${i}{ stringstream ss(line); int x; ListNode** tail = &${name}; while (ss >> x) { *tail = new ListNode(x); tail = &(*tail)->next; } }`,
      ];
    case 'tree':
      return [`${i}getline(cin, line); TreeNode* ${name} = buildTree(line);`];
    default:
      return [];
  }
}

function printRow(base: Base, name: string, indent: string): string {
  const value = base === 'bool' ? `(${name}[i] ? "true" : "false")` : `${name}[i]`;
  return `${indent}for (size_t i = 0; i < ${name}.size(); i++) cout << (i ? " " : "") << ${value};\n${indent}cout << "\\n";`;
}

function printCode(type: CppType, name: string): string[] {
  const i = '    ';
  const fixed = type.base === 'double' ? [`${i}cout << fixed << setprecision(5);`] : [];
  switch (type.kind) {
    case 'scalar':
      return type.base === 'bool'
        ? [`${i}cout << (${name} ? "true" : "false") << "\\n";`]
        : [...fixed, `${i}cout << ${name} << "\\n";`];
    case 'vec':
      return [...fixed, printRow(type.base, name, i)];
    case 'grid':
      return [
        ...fixed,
        `${i}cout << ${name}.size() << "\\n";`,
        `${i}for (auto &row : ${name}) {`,
        printRow(type.base, 'row', i + '    '),
        `${i}}`,
      ];
    case 'list':
      return [
        `${i}for (ListNode* p = ${name}; p; p = p->next) cout << p->val << (p->next ? " " : "");`,
        `${i}cout << "\\n";`,
      ];
    case 'tree':
      return [`${i}printTree(${name});`];
    default:
      return [];
  }
}

const LIST_NODE = `struct ListNode {
    int val;
    ListNode *next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode *next) : val(x), next(next) {}
};
`;

const TREE_NODE = `struct TreeNode {
    int val;
    TreeNode *left, *right;
    TreeNode() : val(0), left(nullptr), right(nullptr) {}
    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
    TreeNode(int x, TreeNode *left, TreeNode *right) : val(x), left(left), right(right) {}
};
`;

const TREE_HELPERS = `// Builds a tree from "1 2 null 3" (level order), prints it back the same way
TreeNode* buildTree(const string& line) {
    stringstream ss(line); vector<string> v; string t;
    while (ss >> t) v.push_back(t);
    if (v.empty() || v[0] == "null") return nullptr;
    TreeNode* root = new TreeNode(stoi(v[0]));
    queue<TreeNode*> q; q.push(root);
    for (size_t i = 1; !q.empty() && i < v.size();) {
        TreeNode* n = q.front(); q.pop();
        if (i < v.size() && v[i] != "null") q.push(n->left = new TreeNode(stoi(v[i]))); i++;
        if (i < v.size() && v[i] != "null") q.push(n->right = new TreeNode(stoi(v[i]))); i++;
    }
    return root;
}

void printTree(TreeNode* root) {
    vector<string> v; queue<TreeNode*> q; q.push(root);
    while (!q.empty()) {
        TreeNode* n = q.front(); q.pop();
        if (!n) { v.push_back("null"); continue; }
        v.push_back(to_string(n->val)); q.push(n->left); q.push(n->right);
    }
    while (!v.empty() && v.back() == "null") v.pop_back();
    for (size_t i = 0; i < v.size(); i++) cout << (i ? " " : "") << v[i];
    cout << "\\n";
}
`;

const RESERVED = new Set(['line', 'sol', 'ans', 'row', 'x', 'ss', 'p', 'i', 'tail', 'main']);

function safeName(name: string, index: number): string {
  const clean = (name || '').replace(/[^A-Za-z0-9_]/g, '');
  if (clean.length === 0 || /^\d/.test(clean)) {
    return `arg${index + 1}`;
  }
  return RESERVED.has(clean) ? clean + '_' : clean;
}

/** Puts "$(cursor)" on the first empty line of the first function body inside class Solution. */
function markCursor(snippet: string): string {
  const start = Math.max(0, snippet.search(/class\s+\w+/));
  const rest = snippet.slice(start);
  const match = /\{[ \t]*\r?\n([ \t]*)\r?\n/.exec(rest.slice(rest.indexOf('{') + 1));
  if (match === null) {
    return snippet;
  }
  const offset = start + rest.indexOf('{') + 1 + match.index;
  const replaced = match[0].replace(/\n([ \t]*)\r?\n$/, `\n$1$(cursor)\n`);
  return snippet.slice(0, offset) + replaced + snippet.slice(offset + match[0].length);
}

export function buildLeetCodeCpp(snippet: string, metaData: string): string {
  let meta: Meta;
  try {
    meta = JSON.parse(metaData || '{}');
  } catch (err) {
    meta = {};
  }

  const code = markCursor(snippet.trim());
  const params = meta.params || [];
  const paramTypes = params.map(p => parseType(p.type));
  const returnType = parseType(meta.return ? meta.return.type : 'void');

  const all = [...paramTypes, returnType].filter(t => t !== null);
  const usesList = /\bListNode\b/.test(code) || all.some(t => t.kind === 'list');
  const usesTree = /\bTreeNode\b/.test(code) || all.some(t => t.kind === 'tree');

  let head = '#include <bits/stdc++.h>\nusing namespace std;\n\n';
  if (usesList) {
    head += LIST_NODE + '\n';
  }
  if (usesTree) {
    head += TREE_NODE + '\n';
  }

  let main: string;
  const supported = typeof meta.name === 'string' && returnType !== null && paramTypes.every(t => t !== null);

  if (typeof meta.classname === 'string') {
    main = `int main() {\n    // Design problem: create ${meta.classname} and call its methods here\n}\n`;
  } else if (!supported) {
    const call = typeof meta.name === 'string' ? `Solution().${meta.name}(...)` : 'your function';
    main = `int main() {\n    // Read the input and call ${call} here\n}\n`;
  } else {
    const names = params.map((p, i) => safeName(p.name, i));
    const lines: string[] = ['int main() {', '    string line;'];
    paramTypes.forEach((t, i) => lines.push(...readCode(t, names[i])));
    lines.push('');
    lines.push('    Solution sol;');
    const call = `sol.${meta.name}(${names.join(', ')})`;
    if (returnType.kind === 'void') {
      // The function changes its first argument in place: print that
      lines.push(`    ${call};`);
      if (paramTypes.length > 0) {
        lines.push(...printCode(paramTypes[0], names[0]));
      }
    } else {
      lines.push(`    ${cppName(returnType)} ans = ${call};`);
      lines.push(...printCode(returnType, 'ans'));
    }
    lines.push('}');
    main = lines.join('\n') + '\n';
  }

  const helpers = usesTree && supported && typeof meta.classname !== 'string' ? TREE_HELPERS + '\n' : '';
  return head + code + '\n\n' + helpers + main;
}
