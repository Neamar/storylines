#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Command} from 'commander';
import express from 'express';
import {compileStory, compileStoryToFile} from '../backend/compile.ts';
import chart from '../chart/index.ts';
import type {StoryBundle} from '../types.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
// Compiled JS lives in dist/frontend, static assets in frontend/
const packageRoot = path.resolve(here, '..', path.basename(path.resolve(here, '..')) === 'dist' ? '..' : '.');
const version = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version;

function runLocal(storyPath: string, port: number): void {
  let story: StoryBundle | Record<string, never> = {};

  function compile(): void {
    try {
      story = compileStory(storyPath);
      console.log(`${new Date().toLocaleTimeString()} Story compiled (${story.events.length} events)`);
    }
    catch (e) {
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
  app.listen(port, () => console.log(`Story available on http://localhost:${port}/`));
}

const program = new Command();
program
  .name('storylines')
  .version(version);

program
  .command('compile <story> [output]')
  .description('compile the story and write to stdout or output')
  .action((story: string, output?: string) => compileStoryToFile(story, output));

program
  .command('chart <story> [raw] [dot]')
  .description('chart all possible options and write to raw and dot (graphviz) files')
  .option('-v, --verbose', 'Verbose output')
  .action((story: string, raw: string | undefined, dot: string | undefined, options: {verbose?: boolean}) => chart(story, raw, dot, options.verbose));

program
  .command('local <story>')
  .description('run the given story in a local server, recompiling on changes')
  .option('-p, --port <port>', 'port to listen on', '3000')
  .action((story: string, options: {port: string}) => runLocal(story, Number(options.port)));

program.parse();
