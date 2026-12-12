import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { assignmentsToLines, plainValue, htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class LintCodeProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://www.lintcode.com/problem/*', 'https://www.lintcode.com/en/problem/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(await htmlWhenReady('[class*="title-row"] > [class^="title-"]', html));
    const task = new TaskBuilder('LintCode').setUrl(url);

    task.setName(
      elem
        .querySelector('title')
        .textContent.replace(/\s*-\s*LintCode.*$/i, '')
        .trim(),
    );

    // Examples are "Input:" / "Output:" labels each followed by a code block
    const inputs: string[] = [];
    const outputs: string[] = [];
    let label: string = null;
    elem.querySelectorAll('.react-markdown *').forEach(node => {
      if (node.matches('.lc-code-wrapper > pre')) {
        if (label === 'input') {
          inputs.push(node.textContent);
        } else if (label === 'output') {
          outputs.push(node.textContent);
        }
        label = null;
        return;
      }
      if (node.children.length === 0 || node.tagName === 'P') {
        const text = node.textContent.trim();
        if (/^input\s*:?$/i.test(text)) {
          label = 'input';
        } else if (/^output\s*:?$/i.test(text)) {
          label = 'output';
        }
      }
    });

    inputs.forEach((input, i) =>
      task.addTest(assignmentsToLines(input), i < outputs.length ? plainValue(outputs[i]) + '\n' : ''),
    );

    task.setTimeLimit(2000);
    task.setMemoryLimit(256);

    return task.build();
  }
}
