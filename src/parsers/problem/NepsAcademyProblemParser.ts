import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { Parser } from '../Parser';

export class NepsAcademyProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return [
      'https://neps.academy/exercise/*',
      'https://neps.academy/course/*/lesson/*',
      'https://neps.academy/competition/*/exercise/*',
      'https://neps.academy/br/exercise/*',
      'https://neps.academy/br/course/*/lesson/*',
      'https://neps.academy/br/competition/*/exercise/*',
    ];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(html);
    const task = new TaskBuilder('Neps Academy').setUrl(url);

    task.setName(elem.querySelector('.exercise-title').textContent.trim());

    for (const row of elem.querySelectorAll<HTMLTableRowElement>('tr.exercise-example')) {
      // An empty input cell has a message instead of a code block.
      const [input, output] = Array.from(
        row.cells,
        cell => cell.querySelector('.exercise-example__code')?.textContent ?? '',
      );
      task.addTest(input, output);
    }

    const limits = elem.querySelector('.exercise-limits').textContent;
    const seconds = /(\d+(?:[.,]\d+)?)\s*s\b/.exec(limits)[1];
    task.setTimeLimit(parseFloat(seconds.replace(',', '.')) * 1000);
    task.setMemoryLimit(parseInt(/(\d+)\s*MB/i.exec(limits)[1], 10));

    return task.build();
  }
}
