import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { Parser } from '../Parser';

export class NTHUOnlineJudgeProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://acm.cs.nthu.edu.tw/problem/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(html);
    const task = new TaskBuilder('NTHU Online Judge').setUrl(url);

    const heading = elem.querySelector('h2');
    task.setName((heading ? heading.textContent : elem.querySelector('title').textContent).trim());

    // Limits are listed per test case, e.g. "Case 1 | 1 sec | 32 MB"; use the largest
    const cells = [...elem.querySelectorAll('.modal-body td')].map(cell => cell.textContent.trim());
    const seconds = cells
      .map(c => /^([\d.]+)\s*sec/i.exec(c))
      .filter(m => m !== null)
      .map(m => parseFloat(m[1]));
    const megabytes = cells
      .map(c => /^(\d+)\s*MB/i.exec(c))
      .filter(m => m !== null)
      .map(m => parseInt(m[1], 10));
    task.setTimeLimit(seconds.length > 0 ? Math.max(...seconds) * 1000 : 1000);
    task.setMemoryLimit(megabytes.length > 0 ? Math.max(...megabytes) : 256);

    const inputs = [...elem.querySelectorAll('textarea[id$="_sampleIn"]')];
    const outputs = [...elem.querySelectorAll('textarea[id$="_sampleOut"]')];
    inputs.forEach((input, i) => {
      task.addTest(input.textContent, i < outputs.length ? outputs[i].textContent : '');
    });

    return task.build();
  }
}
