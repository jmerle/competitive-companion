import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { htmlWhenReady } from '../../utils/examples';
import { Parser } from '../Parser';

export class LibraryCheckerProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://judge.yosupo.jp/problem/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    // The page draws the statement after loading; wait for the samples if they aren't there yet
    const elem = htmlToElement(await htmlWhenReady('.MuiContainer-maxWidthLg pre + pre', html));
    const task = new TaskBuilder('Library Checker').setUrl(url);

    const container = elem.querySelector('.MuiContainer-root.MuiContainer-maxWidthLg');

    task.setName(container.querySelector('.MuiTypography-h2').textContent);

    const timeLimitStr = container.querySelector('.MuiTypography-body1').textContent.trim();
    task.setTimeLimit(parseInt(/(\d+) sec/.exec(timeLimitStr)[1], 10) * 1000);

    task.setMemoryLimit(1024);

    container.querySelectorAll('pre + pre').forEach(outputBlock => {
      const inputBlock = outputBlock.previousElementSibling;
      task.addTest(inputBlock.textContent, outputBlock.textContent);
    });

    return task.build();
  }
}
