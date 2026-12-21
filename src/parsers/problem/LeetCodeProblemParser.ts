import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { request } from '../../utils/request';
import { Parser } from '../Parser';

interface LeetCodeQuestion {
  questionFrontendId: string;
  title: string;
  content: string | null;
  exampleTestcaseList: string[] | null;
}

const QUESTION_QUERY = `
query question($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionFrontendId
    title
    content
    exampleTestcaseList
  }
}
`;

export class LeetCodeProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://leetcode.com/problems/*'];
  }

  public getRegularExpressions(): RegExp[] {
    return [/^https:\/\/leetcode\.com\/problems\/[^/?#]+/];
  }

  public async parse(url: string): Promise<Sendable> {
    const titleSlug = /\/problems\/([^/?#]+)/.exec(url)[1];
    const question = await this.fetchQuestion(titleSlug);

    if (question.content === null) {
      throw new Error('The statement of this problem is not available, it may require a LeetCode Premium subscription');
    }

    const task = new TaskBuilder('LeetCode').setUrl(url);

    task.setName(`${question.questionFrontendId}. ${question.title}`);

    // LeetCode problems are solved by implementing a function rather than by reading from stdin,
    // so tests use the format of LeetCode's own testcase box: one argument per line
    const examples = this.parseExamples(question.content);
    const inputs = question.exampleTestcaseList ?? [];

    for (let i = 0; i < examples.length; i++) {
      // The testcase list is preferred because it is machine-readable,
      // but it can only be matched to the outputs in the statement when both have the same length
      const input = inputs.length === examples.length ? inputs[i] : this.statementInputToTestcase(examples[i].input);
      task.addTest(input, examples[i].output);
    }

    return task.build();
  }

  private async fetchQuestion(titleSlug: string): Promise<LeetCodeQuestion> {
    const response = await request('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: QUESTION_QUERY,
        variables: { titleSlug },
      }),
    });

    const question: LeetCodeQuestion | null = JSON.parse(response).data?.question ?? null;
    if (question === null) {
      throw new Error(`LeetCode problem "${titleSlug}" not found`);
    }

    return question;
  }

  private parseExamples(content: string): { input: string; output: string }[] {
    // Statements come in several layouts: each example in a <pre>, in a <div class="example-block">,
    // or in plain paragraphs. The "Input:" and "Output:" labels are the same in all of them,
    // so the examples are read from the text of the statement instead of from its structure.
    let text = htmlToElement(content).textContent;

    // Skip the description itself so that it can't be mistaken for an example
    const examplesStart = text.search(/Example(?: \d+)?:/);
    if (examplesStart !== -1) {
      text = text.substring(examplesStart);
    }

    const label = String.raw`(?::|[ \t]*\n)\s*`;
    const end = String.raw`\s*(?:Explanation|Note|Example(?: \d+)?:|Constraints|Follow[- ]up|\n\s*\n|$)`;
    const regex = new RegExp(String.raw`Input${label}([\s\S]*?)\s*Output${label}([\s\S]*?)${end}`, 'g');

    return [...text.matchAll(regex)].map(match => ({ input: match[1], output: match[2] }));
  }

  /**
   * Converts an input as written in the statement ("clips = [[0,2],[4,6]], time = 10")
   * to LeetCode's testcase format, in which each argument is on its own line.
   */
  private statementInputToTestcase(input: string): string {
    return input.replace(/(?:^|,\s*)[A-Za-z_]\w*\s*=\s*/g, '\n').trim();
  }
}
