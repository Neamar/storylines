#!/usr/bin/env node
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Command} from 'commander';
import express from 'express';
import {compileStory, compileStoryToFile} from '../backend/compile.ts';
import {toHtml} from '../chart/html.ts';
import {chart} from '../chart/index.ts';
import {checkStory, listEndings} from '../check/index.ts';
import {play} from '../play/index.ts';
import type {StoryBundle} from '../types.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
// Compiled JS lives in dist/frontend, static assets in frontend/
const packageRoot = path.resolve(here, '..', path.basename(path.resolve(here, '..')) === 'dist' ? '..' : '.');
// The player imports 'marked': index.html maps it to this single-file ES module
const markedFile = createRequire(import.meta.url).resolve('marked');
const version = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version;

// The files making up the player page, from frontend/ and dist/frontend/
function playerFiles(): string[] {
  const statics = ['index.html', 'storyline.css'].map((f) => path.join(packageRoot, 'frontend', f));
  const compiled = path.join(packageRoot, 'dist', 'frontend');
  const scripts = fs
    .readdirSync(compiled)
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(compiled, f));
  return [...statics, ...scripts, markedFile];
}

function buildSite(storyPath: string, outDir: string): void {
  const bundle = compileStory(storyPath);
  fs.mkdirSync(outDir, {recursive: true});
  for (const file of playerFiles()) {
    fs.copyFileSync(file, path.join(outDir, path.basename(file)));
  }
  fs.writeFileSync(path.join(outDir, 'story.json'), JSON.stringify(bundle));
  console.log(`Playable story written to ${outDir}/ (${bundle.events.length} events)`);
}

function runLocal(storyPath: string, port: number): void {
  let story: StoryBundle | Record<string, never> = {};

  function compile(): void {
    try {
      story = compileStory(storyPath);
      console.log(`${new Date().toLocaleTimeString()} Story compiled (${story.events.length} events)`);
    } catch (e) {
      console.error(`${new Date().toLocaleTimeString()} Compilation failed: ${(e as Error).message}`);
    }
  }

  compile();
  let debounce: NodeJS.Timeout | undefined;
  fs.watch(storyPath, {recursive: true}, (_event, filename) => {
    if (filename && /\.(md|yml)$/.test(filename)) {
      clearTimeout(debounce);
      debounce = setTimeout(compile, 100);
    }
  });

  const app = express();
  app.get('/story.json', (_req, res) => {
    res.send(story);
  });
  app.use(express.static(path.join(packageRoot, 'dist', 'frontend')));
  app.use(express.static(path.join(packageRoot, 'frontend')));
  app.get(`/${path.basename(markedFile)}`, (_req, res) => {
    // send() only checks for dot segments below root, so ~/.npm/_npx/ and the like still work
    res.sendFile(path.basename(markedFile), {root: path.dirname(markedFile)});
  });
  app.listen(port, () => console.log(`Story available on http://localhost:${port}/`));
}

const program = new Command();
program.name('storylines').version(version);

program
  .command('compile <story> [output]')
  .description('compile the story and write to stdout or output')
  .action((story: string, output?: string) => compileStoryToFile(story, output));

program
  .command('chart <story> [summary] [output]')
  .description(
    'play random stories until nothing new shows up; print the endings reached and the events never reached, write them to summary (JSON) and the graph to output: a web page when it ends with .html, a graphviz file otherwise',
  )
  .action(async (story: string, summary: string | undefined, output: string | undefined) => {
    // A story folder, or an already compiled story
    const bundle = fs.statSync(story).isDirectory() ? compileStory(story) : JSON.parse(fs.readFileSync(story, 'utf8'));
    const {graph, detailedGraph, ...result} = chart(bundle);
    if (output) {
      fs.writeFileSync(
        output,
        output.endsWith('.html') ? await toHtml(bundle.story_title, {graph, detailedGraph, ...result}) : graph,
      );
    } else {
      console.log(graph);
    }
    if (summary) {
      fs.writeFileSync(summary, JSON.stringify(result, null, 2));
    }
    console.log('\nEndings reached:');
    for (const [ending, count] of Object.entries(result.endings)) {
      console.log(`  ${ending}: ${Math.round((count / result.runs) * 100)}% of stories`);
    }
    console.log(
      `\nEvents not reached (${result.unreached.length}):${result.unreached.map((e) => `\n  ${e}`).join('')}`,
    );
    if (result.unfinished) {
      console.log(`\n${result.unfinished} stories never ended: a repeatable event may loop forever`);
    }
    console.log(`\n${result.runs} random stories, in ${result.seconds}s`);
  });

program
  .command('build <story> <folder>')
  .description('write a playable static website for the story into folder, e.g. for GitHub Pages')
  .action((story: string, folder: string) => buildSite(story, folder));

program
  .command('check <story>')
  .description('look for mistakes the compiler cannot see: typos in variables, dead flags, possible infinite loops')
  .action((story: string) => {
    const bundle = compileStory(story);
    const issues = checkStory(bundle);
    for (const issue of issues) {
      console.log(`${issue.level === 'error' ? 'error  ' : 'warning'} ${issue.event}: ${issue.message}`);
    }
    const errors = issues.filter((i) => i.level === 'error').length;
    console.log(`\n${bundle.events.length} events, endings: ${listEndings(bundle).join(', ') || 'none'}`);
    console.log(`${errors} error(s), ${issues.length - errors} warning(s)`);
    process.exitCode = errors > 0 ? 1 : 0;
  });

program
  .command('play <story> [choices...]')
  .description('play the story in the terminal, picking the given choices (0 is the first one)')
  .option('--state', 'print the final state')
  .option('--only-last', 'only print the last event and the choices available')
  .option('--from <event>', 'only print from the first display of this storyline/event')
  .option(
    '--set <operation>',
    'change the initial state before playing, e.g. --set r.gold=100 --set g.cook=fox (repeatable)',
    (value: string, previous: string[]) => [...previous, value],
    [],
  )
  .action(
    (
      story: string,
      choices: string[],
      options: {state?: boolean; onlyLast?: boolean; from?: string; set: string[]},
    ) => {
      const result = play(compileStory(story), {
        choices: choices.map(Number),
        set: options.set,
        from: options.onlyLast ? 'last' : options.from,
      });
      console.log(result.transcript);
      if (options.state) {
        console.log(`\nState:\n${JSON.stringify(result.state, null, 2)}`);
      }
      process.exitCode = result.error ? 1 : 0;
    },
  );

program
  .command('local <story>')
  .description('run the given story in a local server, recompiling on changes')
  .option('-p, --port <port>', 'port to listen on', '3000')
  .action((story: string, options: {port: string}) => runLocal(story, Number(options.port)));

program.parse();
