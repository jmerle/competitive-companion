import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class Code360ProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://www.naukri.com/code360/problems/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(await htmlWhenReady('.sample-cases pre, h1.problem-title', html));
    const task = new TaskBuilder('Code360').setUrl(url);

    const title = elem.querySelector('h1.problem-title') || elem.querySelector('h1');
    task.setName(title ? title.textContent.trim() : elem.querySelector('title').textContent.split(' - ')[0].trim());

    const timeLimit = /Time Limit\s*:\s*([\d.]+)\s*sec/i.exec(elem.textContent);
    task.setTimeLimit(timeLimit !== null ? parseFloat(timeLimit[1]) * 1000 : 1000);
    task.setMemoryLimit(256);

    const blocks = [...elem.querySelectorAll('pre')].map(pre => ({
      label: (pre.previousElementSibling ? pre.previousElementSibling.textContent : '').trim(),
      text: pre.textContent,
    }));
    blocks.forEach((block, i) => {
      if (/^Sample Input/i.test(block.label)) {
        const output = blocks.slice(i + 1).find(b => /^Sample Output/i.test(b.label));
        task.addTest(block.text, output ? output.text : '');
      }
    });

    return task.build();
  }
}
