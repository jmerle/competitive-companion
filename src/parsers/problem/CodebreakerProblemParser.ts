import { Sendable } from '../../models/Sendable';
import { TaskBuilder } from '../../models/TaskBuilder';
import { htmlToElement } from '../../utils/dom';
import { Parser } from '../Parser';

export class CodebreakerProblemParser extends Parser {
  public getMatchPatterns(): string[] {
    return ['https://codebreaker.xyz/problem/*'];
  }

  public async parse(url: string, html: string): Promise<Sendable> {
    const elem = htmlToElement(html);
    const task = new TaskBuilder('Codebreaker').setUrl(url);

    const headings = [...elem.querySelectorAll('h3')];
    const pageTitle = elem.querySelector('title');
    task.setName((pageTitle && pageTitle.textContent.trim() ? pageTitle.textContent : headings[0].textContent).trim());

    const text = elem.textContent;
    const timeLimit = /Time Limit\s*:\s*([\d.]+)\s*(m?s)/i.exec(text);
    if (timeLimit !== null) {
      const value = parseFloat(timeLimit[1]);
      task.setTimeLimit(timeLimit[2].toLowerCase() === 'ms' ? value : value * 1000);
    }
    const memoryLimit = /Memory Limit\s*:\s*(\d+)\s*MB/i.exec(text);
    if (memoryLimit !== null) {
      task.setMemoryLimit(parseInt(memoryLimit[1], 10));
    }

    // Samples follow the "Sample testcases" heading as "Input 1: ... Output 1: ..." with <br> line breaks
    const sampleHeading = headings.find(h => /sample/i.test(h.textContent));
    if (sampleHeading) {
      let sampleText = '';
      for (
        let node = sampleHeading.nextElementSibling;
        node !== null && node.tagName !== 'H3';
        node = node.nextElementSibling
      ) {
        if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') {
          continue;
        }
        const copy = node.cloneNode(true) as Element;
        copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        sampleText += copy.textContent + '\n';
      }

      const regex = /Input\s*\d*\s*:([\s\S]*?)Output\s*\d*\s*:([\s\S]*?)(?=Input\s*\d*\s*:|$)/gi;
      let match: RegExpExecArray;
      while ((match = regex.exec(sampleText)) !== null) {
        const clean = (s: string): string =>
          s
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0)
            .join('\n') + '\n';
        task.addTest(clean(match[1]), clean(match[2]));
      }
    }

    return task.build();
  }
}
