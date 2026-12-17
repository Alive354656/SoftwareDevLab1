import assert = require('node:assert/strict');
import * as vscode from 'vscode';
import { SvgDecorationProvider } from '../../src/SvgDecorationProvider';
import { SvgOutlineProvider } from '../../src/SvgOutlineProvider';

const originalSvg = [
  '<svg xmlns="http://www.w3.org/2000/svg">',
  '  <g id="diagram">',
  '    <g id="stage">',
  '      <rect id="start" />',
  '      <text>开始</text>',
  '    </g>',
  '  </g>',
  '</svg>',
].join('\n');

async function outline(uri: vscode.Uri): Promise<vscode.DocumentSymbol[]> {
  return await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
    'vscode.executeDocumentSymbolProvider', uri,
  ) ?? [];
}

async function replaceBuffer(document: vscode.TextDocument, content: string): Promise<void> {
  const edit = new vscode.WorkspaceEdit();
  const range = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
  edit.replace(document.uri, range, content);
  assert.ok(await vscode.workspace.applyEdit(edit), 'VS Code accepted the workspace edit');
}

function nestedSvg(depth: number): string {
  return '<svg>' + '<g>'.repeat(depth) + '<rect id="deep"/><text/>' + '</g>'.repeat(depth) + '<path/></svg>';
}

function checkDeepOutline(document: vscode.TextDocument, roots: vscode.DocumentSymbol[], depth: number): void {
  assert.deepEqual(roots.map(node => node.name), ['svg']);
  let parent = roots[0]!;
  assert.deepEqual(parent.children.map(node => node.name), ['g', 'path']);
  for (let i = 0; i < depth; i++) {
    const group = parent.children[0];
    assert.equal(group?.name, 'g', `group ${i + 1}`);
    parent = group;
  }
  assert.deepEqual(parent.children.map(node => node.name), ['rect#deep', 'text']);
  const rect = parent.children[0]!;
  assert.equal(document.getText(rect.range), '<rect id="deep"/>');
  assert.equal(document.getText(rect.selectionRange), 'rect');
}

export async function run(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'isolated test workspace is open');
  assert.deepEqual(await vscode.workspace.fs.readDirectory(folder.uri), [], 'test workspace must start empty');
  const svg = vscode.Uri.joinPath(folder.uri, 'outline.svg');
  const txt = vscode.Uri.joinPath(folder.uri, 'notes.txt');
  const directory = vscode.Uri.joinPath(folder.uri, 'folder.svg');
  const originalBytes = Buffer.from(originalSvg, 'utf8');
  await vscode.workspace.fs.writeFile(svg, originalBytes);
  await vscode.workspace.fs.writeFile(txt, originalBytes);
  await vscode.workspace.fs.createDirectory(directory);
  const otherFiles = [
    ['._example.svg', undefined],
    ['._folder.svg', undefined],
    ['._logo.SVG', undefined],
    ['.hidden.svg', '[]'],
    ['icon._backup.svg', '[]'],
    ['._assets/icon.svg', '[]'],
    ['ICON.SVG', '[]'],
  ] as const;
  await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(folder.uri, '._assets'));
  for (const [name] of otherFiles) {
    // Every case uses valid SVG to test the filename policy independently of file content.
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder.uri, name), originalBytes);
  }

  const document = await vscode.workspace.openTextDocument(svg);
  await vscode.window.showTextDocument(document);
  const extension = vscode.extensions.getExtension('fudan-lab.lab-svg-tools');
  assert.ok(extension, 'development extension is installed');
  await extension.activate();
  // Query the provider directly. Explorer registration is checked separately.
  const decorations = new SvgDecorationProvider();
  const names = async () => (await vscode.workspace.fs.readDirectory(folder.uri)).map(([name]) => name).sort();
  const entries = await names();
  try {
    const cases = [
      [svg, '[]'],
      [txt, undefined],
      [directory, undefined],
      [vscode.Uri.joinPath(folder.uri, 'missing.svg'), undefined],
      ...otherFiles.map(([name, expected]) => [vscode.Uri.joinPath(folder.uri, name), expected] as const),
    ] as const;
    for (const [uri, expectedBadge] of cases) {
      const decoration = await decorations.provideFileDecoration(uri);
      if (expectedBadge === undefined) {
        assert.equal(decoration, undefined, uri.path);
      } else {
        assert.ok(decoration, uri.path);
        assert.equal(decoration.badge, expectedBadge, uri.path);
        assert.equal(decoration.tooltip, 'SVG file', uri.path);
      }
    }
  } finally {
    decorations.dispose();
  }
  assert.deepEqual(await names(), entries);
  assert.deepEqual(Buffer.from(await vscode.workspace.fs.readFile(svg)), originalBytes);
  assert.deepEqual(Buffer.from(await vscode.workspace.fs.readFile(txt)), originalBytes);
  console.log('PASS file badges: badge and tooltip or undefined, names and control file bytes preserved');

  const roots = await outline(svg);
  assert.deepEqual(roots.map(symbol => symbol.name), ['svg']);
  const root = roots[0]!;
  assert.deepEqual(root.children.map(symbol => symbol.name), ['g#diagram']);
  const group = root.children[0]!;
  assert.deepEqual(group.children.map(symbol => symbol.name), ['g#stage']);
  const stage = group.children[0]!;
  assert.deepEqual(stage.children.map(symbol => symbol.name), ['rect#start', 'text']);
  assert.equal(document.getText(root.range), originalSvg);
  const rect = stage.children[0]!;
  assert.equal(rect.selectionRange.start.line, 3);
  assert.equal(document.getText(rect.selectionRange), 'rect');
  assert.equal(document.getText(rect.range), '<rect id="start" />');
  console.log('PASS native symbols: nested groups, no-id leaf, element and selection ranges');

  await replaceBuffer(document, originalSvg.replace('id="start"', 'id="edited"'));
  assert.ok(document.isDirty, 'new id is still unsaved');
  const edited = (await outline(svg))[0]?.children[0]?.children[0]?.children[0];
  assert.equal(edited?.name, 'rect#edited');
  assert.deepEqual(Buffer.from(await vscode.workspace.fs.readFile(svg)), originalBytes);
  console.log('PASS native symbols: unsaved edit updates outline before disk changes');

  await replaceBuffer(document, '<svg><g');
  assert.deepEqual(await outline(svg), []);
  await replaceBuffer(document, '<svg><circle id="restored"/></svg>');
  const recovered = (await outline(svg))[0];
  assert.equal(recovered?.name, 'svg');
  assert.deepEqual(recovered.children.map(symbol => symbol.name), ['circle#restored']);
  console.log('PASS native symbols: incomplete XML clears outline, repaired buffer recovers');

  await vscode.workspace.openTextDocument(txt);
  assert.deepEqual(await outline(txt), []);
  console.log('PASS native symbols: SVG-looking text in a .txt file gets no SVG outline');

  await replaceBuffer(document, nestedSvg(500));
  checkDeepOutline(document, await outline(svg), 500);
  console.log('PASS native symbols: 500 nested groups, sibling order and deepest source ranges');

  // Isolate the provider from VS Code's own symbol transport and tree rendering.
  const deep = await vscode.workspace.openTextDocument({ content: nestedSvg(10_000) });
  checkDeepOutline(deep, new SvgOutlineProvider().provideDocumentSymbols(deep), 10_000);
  console.log('PASS provider: 10000 nested groups, sibling order and deepest source ranges');
}
