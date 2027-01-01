// The distroless runtime has no shell. This applies committed migrations, then
// loads the application in this same process so it stays PID 1 and receives
// container signals directly.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [entry = 'dist/main.js'] = process.argv.slice(2);

const migration = spawnSync(
  process.execPath,
  ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
  { stdio: 'inherit' },
);
if (migration.error !== undefined) {
  throw migration.error;
}
if (migration.status === 0) {
  await import(pathToFileURL(resolve(entry)).href);
} else {
  process.exitCode = migration.status ?? 1;
}
