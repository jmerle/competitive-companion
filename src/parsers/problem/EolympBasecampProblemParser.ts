import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class EolympBasecampProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return [
      'https://eolymp.com/problems/*',
      'https://eolymp.com/*/problems/*',
      'https://eolymp.com/*/compete/*/problem/*',
      'https://eolymp.com/compete/*/problem/*',
      'https://basecamp.eolymp.com/*/problems/*',
    ];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(await htmlWhenReady('.ecm h1, .MuiContainer-root > div[class^="ui-"] h1', html));
    const task = new TaskBuilder('Eolymp').setUrl(url);

    // 2026 layout: the statement is a ".ecm" block with the limits right under the title
    const statement = elem.querySelector('.ecm');
    if (statement !== null) {
      task.setName(statement.querySelector('h1').textContent.trim());
      task.setCategory('Basecamp');

      const heading = statement.querySelector('h1');
      const limitsText = heading.nextElementSibling ? heading.nextElementSibling.textContent : statement.textContent;
      const numbers = [...limitsText.matchAll(/(\d+(?:\.\d+)?)\s*([^\d\s]+)/g)];
      const time = numbers.find(m => /^(sec|second|сек|секунд)/i.test(m[2]));
      const memory = numbers.find(m => /^(mega|mib|mb|мега|мб)/i.test(m[2]));
      task.setTimeLimit(time ? parseFloat(time[1]) * 1000 : 1000);
      task.setMemoryLimit(memory ? parseInt(memory[1], 10) : 128);

      const blocks = [...statement.querySelectorAll('div.snippet pre, pre')].filter(
        (pre, index, all) => all.indexOf(pre) === index,
      );
      for (let i = 1; i < blocks.length; i += 2) {
        task.addTest(blocks[i - 1].textContent, blocks[i].textContent);
      }

      return task.build();
    }

    // Older layout
    const contentElem = elem.querySelector('.MuiContainer-root > div[class^="ui-"]');

    task.setName(contentElem.querySelector('h1 > span.ecm-span').textContent);

    const contestName = elem.querySelector('.drawer span.MuiTypography-headlineSmall')?.textContent;
    if (contestName && contestName !== task.name && contestName !== 'Basecamp') {
      task.setCategory(`Basecamp - ${contestName}`);
    } else {
      task.setCategory('Basecamp');
    }

    const [timeLimit, memoryLimit] = [...contentElem.querySelectorAll('span.MuiTypography-bodyMedium')];
    task.setTimeLimit(parseFloat(/\d+/.exec(timeLimit.textContent)[0]) * 1000);
    task.setMemoryLimit(parseInt(/\d+/.exec(memoryLimit.textContent)[0], 10));

    const inputOutputBlocks = [...contentElem.querySelectorAll('pre')];
    for (let i = 1; i < inputOutputBlocks.length; i += 2) {
      task.addTest(inputOutputBlocks[i - 1].textContent, inputOutputBlocks[i].textContent);
    }

    return task.build();
  }
}
