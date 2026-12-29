// The chart as a single web page: graphviz lays out both views, a checkbox switches between them.
import {instance} from '@viz-js/viz';
import type {ChartResult} from './index.ts';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function toHtml(title: string, result: ChartResult): Promise<string> {
  const viz = await instance();
  // Without the XML prolog, which HTML doesn't take
  const svg = (dot: string) => {
    const output = viz.renderString(dot, {format: 'svg'});
    return output.slice(output.indexOf('<svg'));
  };
  const share = (count: number) => `${Math.round((count / result.runs) * 100)}%`;
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;

  return `<!doctype html>
<meta charset="utf-8">
<title>${escapeHtml(title)}: chart</title>
<style>
  body { font-family: sans-serif; }
  #detailed:not(:checked) ~ .detailed, #detailed:checked ~ .simple { display: none; }
</style>
<h1>${escapeHtml(title)}</h1>
<p>${result.runs} stories played with random choices: the percentages are shares of those stories, not of real readers.</p>
<details>
  <summary>${Object.keys(result.endings).length} endings reached, ${result.unreached.length} events not reached</summary>
  ${list(Object.entries(result.endings).map(([ending, count]) => `${ending}: ${share(count)} of stories`))}
  <p>Not reached:</p>
  ${list(result.unreached)}
</details>
<input type="checkbox" id="detailed"> <label for="detailed">Detailed view</label>
<div class="simple">${svg(result.graph)}</div>
<div class="detailed">${svg(result.detailedGraph)}</div>
`;
}
