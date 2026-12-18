// Invoked only by npm run test:cross. All installs, CLI writes and VS Code files
// are confined to the test runner's temporary directory (apart from tool caches).
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const upstream = 'https://github.com/Alive354656/SoftwareDevLab1.git';
const final = '46fe81a4e35544cc4bea74e367e0e157513b6cbc';
const phase2 = '45e2dbe638de107e7721fd78777075b325a2e1c6';
const fixture = name => join(__dirname, 'fixtures', name);

function extract(repo, tempRoot, revision, samples) {
  const dir = join(tempRoot, revision.slice(0, 7));
  mkdirSync(dir);
  const archive = dir + '.tar';
  execFileSync('git', ['-C', repo, 'archive', '--format=tar', '--output', archive, revision]);
  execFileSync('tar', ['-xf', archive, '-C', dir]);
  for (const name of samples) {
    assert.deepEqual(readFileSync(join(dir, 'test/fixtures', name)), readFileSync(fixture(name)), name);
  }
  execFileSync(process.execPath, [process.env.npm_execpath, 'ci', '--ignore-scripts', '--no-fund', '--no-audit'],
    { cwd: dir, stdio: 'inherit' });
  return dir;
}

function cli(cwd, args, commands) {
  return execFileSync(process.execPath, ['--import', 'tsx', 'src/app/Program.ts', ...args], {
    cwd, input: commands.join('\n') + '\n', encoding: 'utf8', timeout: 30000,
  });
}

function checkBaseline(before, after) {
  const session = [
    'read test/fixtures/minimal.svg', 'tree',
    'read test/fixtures/other.svg', 'move rect1 10 0',
    'read no-size.svg', 'tree rect1', 'read path.svg', 'tree rect1',
  ];
  for (const dir of [before, after]) {
    for (const name of ['no-size.svg', 'path.svg']) copyFileSync(fixture(name), join(dir, name));
  }
  const original = cli(before, [], session);
  assert.match(original, /rect#start.*\n.*line#edge.*\n.*rect#end/);
  assert.match(original, /warning: assigned id rect1 to unnamed <rect>/);
  assert.match(original, /rect#rect1 moved to \(10,0\)/);
  assert.deepEqual(original.match(/^error: .*$/gm), [
    'error: invalid svg: missing canvas size', 'error: unsupported element: path',
  ]);
  assert.equal(original.match(/^rect#rect1 +x=10 y=0 /gm)?.length, 2);
  assert.equal(cli(after, ['--no-plugins'], session), original);
  console.log('PASS cross: Phase 1 and CLI without optional plugins agree on four inputs');
}

function checkExports(dir, workspace) {
  const plain = cli(dir, ['--no-plugins'], [
    'read test/fixtures/group4-box.svg', 'tree n1', 'set n1 label "Revised"',
  ]);
  assert.match(plain, /^g#n1$/m);
  assert.deepEqual(plain.match(/^error: .*$/gm), ['error: unknown attribute: label']);

  const session = [
    'read test/fixtures/group4-box.svg', 'tree n1',
    'set n1 label "Revised"', 'tree n1', 'undo', 'tree n1', 'redo', 'save result.svg',
  ];
  function run(args, output) {
    const text = cli(dir, args, session);
    assert.doesNotMatch(text, /^error:/m);
    renameSync(join(dir, 'result.svg'), join(workspace, output));
    return text;
  }
  const direct = run([], 'code.svg');
  const configured = run(['--config', 'plugins.config.json'], 'config.svg');
  assert.equal(configured, direct);
  assert.deepEqual(direct.match(/^g#n1.*$/gm), ['g#n1 (box)', 'g#n1 (box) *', 'g#n1 (box)']);
  assert.match(direct, /label restored: "开始"/);
  const bytes = readFileSync(join(workspace, 'code.svg'));
  assert.deepEqual(readFileSync(join(workspace, 'config.svg')), bytes);
  assert.match(bytes.toString(), /<text id="n1-label"[^>]*>Revised<\/text>/);
  console.log('PASS cross: code and config produce identical output and saved SVG');

  // Keep the configuration beside the original so relative module paths still resolve.
  const config = JSON.parse(readFileSync(join(dir, 'plugins.config.json'), 'utf8'));
  const tag = config.plugins.find(entry => entry.module === './plugins/box-tag');
  assert.ok(tag);
  tag.enabled = false;
  writeFileSync(join(dir, 'without-tag.json'), JSON.stringify(config));
  const withoutTag = run(['--config', 'without-tag.json'], 'without-tag.svg');
  assert.equal(withoutTag, configured.replace(/^g#n1 \(box\)/gm, 'g#n1'));
  assert.deepEqual(readFileSync(join(workspace, 'without-tag.svg')), bytes);
  console.log('PASS cross: disabling only box-tag preserves edits, star, undo, redo and saved bytes');

  const partial = readFileSync(fixture('group4-box.svg'), 'utf8').replace(/<text id="n1-label".*?<\/text>/, '');
  writeFileSync(join(dir, 'partial.svg'), partial);
  const rejected = cli(dir, [], ['read test/fixtures/minimal.svg', 'read partial.svg', 'tree start']);
  assert.deepEqual(rejected.match(/^error: .*$/gm), ['error: invalid box#n1: expected text#n1-label']);
  assert.match(rejected, /^rect#start +x=30 y=70 /m);
  copyFileSync(join(dir, 'partial.svg'), join(workspace, 'partial.svg'));
  console.log('PASS cross: fallback to ordinary groups, and a rejected box preserves the previous drawing');
}

exports.prepareWorkspace = function (tempRoot, workspace, localRepo) {
  const repo = localRepo ? resolve(localRepo) : join(tempRoot, 'team.git');
  if (!localRepo) execFileSync('git', ['clone', '--bare', '--quiet', upstream, repo]);
  const common = ['minimal.svg', 'other.svg'];
  const before = extract(repo, tempRoot, final, common);
  const after = extract(repo, tempRoot, phase2, [...common, 'group4-box.svg']);
  checkBaseline(before, after);
  checkExports(after, workspace);
  for (const name of [...common, 'no-size.svg', 'path.svg', 'group4-box.svg']) {
    copyFileSync(fixture(name), join(workspace, name));
  }
};
