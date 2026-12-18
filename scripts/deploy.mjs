import { execFileSync } from 'node:child_process';

const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
execFileSync('npx', ['wrangler', 'deploy', '--define', `__APP_VERSION__:${JSON.stringify(sha)}`], {
  stdio: 'inherit',
  shell: true,
});
