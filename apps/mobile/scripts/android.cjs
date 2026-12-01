const path = require('node:path');
const { spawn } = require('node:child_process');
const { resolveAndroidEnv } = require('./android-env.cjs');

const { projectRoot, env } = resolveAndroidEnv();
const expoCLI = path.join(path.dirname(require.resolve('expo/package.json')), 'bin', 'cli');
const child = spawn(process.execPath, [expoCLI, 'run:android', ...process.argv.slice(2)], { cwd: projectRoot, env, stdio: 'inherit' });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
