import {type ChildProcess, spawn} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, expect, it} from 'vitest';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let server: ChildProcess | undefined;

afterEach(() => server?.kill());

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, () => {
      const {port} = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

it('serves marked when the package lives under a dot-directory', async () => {
  // Like ~/.npm/_npx/: a symlink kept unresolved puts a dot segment in every path
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'storylines-')), '.hidden');
  fs.symlinkSync(repo, link);
  const port = await freePort();
  server = spawn(
    process.execPath,
    [
      '--preserve-symlinks',
      '--preserve-symlinks-main',
      path.join(link, 'bin', 'storylines.ts'),
      'local',
      path.join(repo, 'story-template'),
      '-p',
      String(port),
    ],
    {stdio: ['ignore', 'pipe', 'inherit']},
  );
  await new Promise((resolve) =>
    server?.stdout?.on('data', (d) => String(d).includes('Story available') && resolve(null)),
  );

  const res = await fetch(`http://localhost:${port}/marked.esm.js`);
  expect(res.status).toBe(200);
}, 20000);
