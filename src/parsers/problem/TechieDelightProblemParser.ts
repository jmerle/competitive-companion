import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { assignmentsToLines, plainValue, htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class TechieDelightProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://www.techiedelight.com/*problem=*', 'https://techiedelight.com/*problem=*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(await htmlWhenReady('#ide .ace_line', html));
    const task = new TaskBuilder('Techie Delight').setUrl(url);

    const selected = elem.querySelector('#selectProblemBtn option[selected], #selectProblemBtn option');
    const name = selected ? selected.textContent : elem.querySelector('title').textContent.split('–')[0];
    task.setName(name.replace(/^\s*\d+\.\s*/, '').trim());

    // The problem statement is a comment at the top of the code template. The editor wraps
    // long lines, so a value can continue on the next line.
    const lines = [...elem.querySelectorAll('#ide .ace_line')].map(line => line.textContent.trim());
    let current: 'input' | 'output' = null;
    let input = '';
    let output = '';
    const flush = (): void => {
      if (input.trim().length > 0 && output.trim().length > 0) {
        task.addTest(assignmentsToLines(input), plainValue(output) + '\n');
      }
      input = '';
      output = '';
      current = null;
    };
    for (const line of lines) {
      const inputMatch = /^Input\s*:\s*(.*)$/i.exec(line);
      const outputMatch = /^Output\s*:\s*(.*)$/i.exec(line);
      if (inputMatch !== null) {
        flush();
        current = 'input';
        input = inputMatch[1];
      } else if (outputMatch !== null && current === 'input') {
        current = 'output';
        output = outputMatch[1];
      } else if (line.length === 0 || /^(\*\/|•|Explanation)/i.test(line)) {
        if (current === 'output') {
          flush();
        }
        current = current === 'input' ? 'input' : null;
      } else if (current === 'input') {
        input += line;
      } else if (current === 'output') {
        output += line;
      }
    }
    flush();

    task.setTimeLimit(2000);
    task.setMemoryLimit(256);

    return task.build();
  }
}
