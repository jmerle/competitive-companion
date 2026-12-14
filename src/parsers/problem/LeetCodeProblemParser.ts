import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { assignmentsToLines, plainValue } from '../../utils/examples';
import { buildLeetCodeCpp } from '../../utils/leetcodeTemplate';
import { Parser } from '../Parser';

interface LeetCodeQuestion {
  questionFrontendId: string;
  title: string;
  content: string;
  exampleTestcaseList: string[];
  metaData?: string;
  codeSnippets?: { langSlug: string; code: string }[];
}

export class LeetCodeProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return [
      'https://leetcode.com/problems/*',
      'https://leetcode.com/contest/*/problems/*',
      'https://leetcode.cn/problems/*',
      'https://leetcode.cn/contest/*/problems/*',
    ];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const task = new TaskBuilder('LeetCode').setUrl(url);
    const slug = /\/problems\/([^/?#]+)/.exec(url)[1];

    let question: LeetCodeQuestion;
    try {
      question = await this.fetchQuestion(new URL(url).origin, slug);
    } catch (err) {
      question = null;
    }

    if (question !== null) {
      task.setName(`${question.questionFrontendId}. ${question.title}`);
      const outputs = this.extractOutputs(question.content || '');
      const inputs = question.exampleTestcaseList || [];
      inputs.forEach((input, i) => {
        task.addTest(
          input.trim().split(/\r?\n/).map(plainValue).join('\n') + '\n',
          i < outputs.length ? plainValue(outputs[i]) + '\n' : '',
        );
      });
    } else {
      // Fall back to the page itself
      const elem = htmlToElement(html);
      const title = elem
        .querySelector('title')
        .textContent.replace(/\s*-\s*LeetCode\s*$/, '')
        .trim();
      task.setName(title);
      const description = elem.querySelector('[data-track-load="description_content"]');
      if (description !== null) {
        const inputs = this.extractLabelled(description, /^Input:?$/i);
        const outputs = this.extractLabelled(description, /^Output:?$/i);
        inputs.forEach((input, i) =>
          task.addTest(assignmentsToLines(input), i < outputs.length ? plainValue(outputs[i]) + '\n' : ''),
        );
      }
    }

    task.setTimeLimit(2000);
    task.setMemoryLimit(256);

    const built = task.build();
    const cpp =
      question !== null ? (question.codeSnippets || []).find(snippet => snippet.langSlug === 'cpp') : undefined;
    if (cpp !== undefined) {
      // CP Editor opens this as the new file instead of the normal template
      (built as any).cpeditorCode = buildLeetCodeCpp(cpp.code, question.metaData);
    }
    return built;
  }

  private async fetchQuestion(origin: string, slug: string): Promise<LeetCodeQuestion> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const csrf = /(?:^|; )csrftoken=([^;]*)/.exec(document.cookie);
      if (csrf !== null) {
        headers['x-csrftoken'] = decodeURIComponent(csrf[1]);
      }
    } catch (err) {
      // No cookie access; LeetCode answers this query without it too
    }

    const response = await fetch(`${origin}/graphql/`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        query:
          'query q($titleSlug: String!) { question(titleSlug: $titleSlug) { questionFrontendId title content exampleTestcaseList metaData codeSnippets { langSlug code } } }',
        variables: { titleSlug: slug },
      }),
    });

    const json = await response.json();
    const question = json && json.data && json.data.question;
    if (!question || !question.title) {
      throw new Error('LeetCode did not return the question');
    }
    return question;
  }

  private extractOutputs(content: string): string[] {
    const elem = htmlToElement(`<div id="cc-content">${content}</div>`);
    return this.extractLabelled(elem.querySelector('#cc-content'), /^Output:?$/i);
  }

  /**
   * Returns the text after every bold label matching `label`, up to the next bold label.
   */
  private extractLabelled(root: Element, label: RegExp): string[] {
    const values: string[] = [];
    root.querySelectorAll('strong, b').forEach(strong => {
      if (!label.test(strong.textContent.trim())) {
        return;
      }
      let text = '';
      for (let node = strong.nextSibling; node !== null; node = node.nextSibling) {
        if (
          node instanceof Element &&
          (node.tagName === 'STRONG' || node.tagName === 'B') &&
          /^(Input|Output|Explanation|Example|Note|Constraints)/i.test(node.textContent.trim())
        ) {
          break;
        }
        text += node.textContent;
      }
      values.push(text.trim());
    });
    return values;
  }
}
