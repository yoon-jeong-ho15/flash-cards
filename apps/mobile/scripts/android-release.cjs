const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveAndroidEnv } = require('./android-env.cjs');

const { projectRoot, env } = resolveAndroidEnv();
const androidRoot = path.join(projectRoot, 'android');
const gradlew = path.join(androidRoot, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');

if (!fs.existsSync(gradlew)) {
  const expoCLI = path.join(path.dirname(require.resolve('expo/package.json')), 'bin', 'cli');
  const prebuild = spawnSync(process.execPath, [expoCLI, 'prebuild', '--platform', 'android'], {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  });
  if (prebuild.error) {
    console.error(prebuild.error.message);
    process.exit(1);
  }
  if ((prebuild.status ?? 1) !== 0) {
    process.exit(prebuild.status ?? 1);
  }
}

const gradleArgs = ['assembleRelease', ...process.argv.slice(2)];
const build = spawnSync(gradlew, gradleArgs, {
  cwd: androidRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (build.error) {
  console.error(build.error.message);
  process.exit(1);
}
if ((build.status ?? 1) !== 0) {
  process.exit(build.status ?? 1);
}

const apkPath = path.join(androidRoot, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (fs.existsSync(apkPath)) {
  console.log(`\nRelease APK 생성 완료: ${apkPath}`);
}
