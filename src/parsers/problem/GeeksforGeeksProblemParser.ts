import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { assignmentsToLines, plainValue, htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class GeeksforGeeksProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://www.geeksforgeeks.org/problems/*', 'https://practice.geeksforgeeks.org/problems/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(await htmlWhenReady('[class*="problems_problem_content"] pre', html));
    const task = new TaskBuilder('GeeksforGeeks').setUrl(url);

    const heading = elem.querySelector('h3.g-m-0') || elem.querySelector('[class*="problems_header_content"] h3');
    const title = heading ? heading.textContent : elem.querySelector('title').textContent.split('|')[0];
    task.setName(title.trim());

    const content = elem.querySelector('[class*="problems_problem_content"]') || elem;
    content.querySelectorAll('pre').forEach(pre => {
      const text = pre.textContent.replace(/ /g, ' ');
      const match = /Input\s*:?\s*([\s\S]*?)\s*Output\s*:?\s*([\s\S]*?)\s*(?:Explanation\s*:|$)/i.exec(text);
      if (match !== null) {
        task.addTest(assignmentsToLines(match[1]), plainValue(match[2]) + '\n');
      }
    });

    task.setTimeLimit(2000);
    task.setMemoryLimit(256);

    return task.build();
  }
}
