const { mkdir, mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { runTests } = require('@vscode/test-electron');

async function main() {
  const extensionRoot = path.resolve(__dirname, '..');
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'lab-svg-host-'));
  try {
    const workspace = path.join(tempRoot, 'workspace');
    await mkdir(workspace);
    const crossProject = process.argv[2] === '--cross';
    if (crossProject) {
      require('./runCross.cjs').prepareWorkspace(tempRoot, workspace, process.argv[3]);
    }
    await runTests({
      version: '1.105.1',
      vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH,
      extensionDevelopmentPath: extensionRoot,
      extensionTestsPath: path.join(extensionRoot, 'dist', 'test', 'host',
        crossProject ? 'crossProject.js' : 'index.js'),
      launchArgs: [
        workspace,
        '--disable-extensions',
        '--user-data-dir=' + path.join(tempRoot, 'profile'),
        '--extensions-dir=' + path.join(tempRoot, 'extensions'),
      ],
    });
  } finally {
    await rm(tempRoot, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
