import assert = require('node:assert/strict');
import * as vscode from 'vscode';

// Go through the registered provider. No direct parser or provider calls here.
async function query(folder: vscode.Uri, file: string) {
  const uri = vscode.Uri.joinPath(folder, file);
  const document = await vscode.workspace.openTextDocument(uri);
  const roots = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
    'vscode.executeDocumentSymbolProvider', uri,
  );
  assert.deepEqual(roots?.map(node => node.name), ['svg'], file);
  const root = roots![0]!;

  function locate(symbol: vscode.DocumentSymbol, line: number, column: number) {
    const tag = symbol.name.split('#')[0]!;
    const start = symbol.selectionRange.start;
    assert.deepEqual([start.line + 1, start.character + 1], [line, column], file);
    assert.equal(document.getText(symbol.selectionRange), tag, file);
    assert.equal(document.offsetAt(start), document.offsetAt(symbol.range.start) + 1, file);
    return document.getText(symbol.range);
  }
  return { root, locate };
}

export async function run(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  assert.ok(folder);
  const extension = vscode.extensions.getExtension('fudan-lab.lab-svg-tools');
  assert.ok(extension);
  await extension.activate();

  const minimal = await query(folder, 'minimal.svg');
  const flow = minimal.root.children[0]!;
  assert.equal(flow.name, 'g#flow');
  assert.deepEqual(flow.children.map(child => child.name), ['rect#start', 'line#edge', 'rect#end']);
  assert.match(minimal.locate(flow.children[0]!, 4, 6), /^<rect id="start"/);
  const other = await query(folder, 'other.svg');
  const unnamed = other.root.children[0]!;
  assert.equal(unnamed.name, 'rect');
  assert.match(other.locate(unnamed, 3, 4), /^<rect x="0"/);
  const small = await query(folder, 'no-size.svg');
  const text = small.root.children[0]?.children[0];
  assert.equal(text?.name, 'text');
  assert.equal(small.locate(text, 1, 55), '<text x="0" y="15">Hi</text>');
  const path = await query(folder, 'path.svg');
  const route = path.root.children[0];
  assert.equal(route?.name, 'path#route');
  assert.equal(path.locate(route, 1, 65), '<path id="route" d="M0 0L4 4"/>');
  console.log('PASS cross: native navigation for both Phase 1 fixtures, missing dimensions and path');

  for (const file of ['group4-box.svg', 'code.svg', 'config.svg', 'without-tag.svg']) {
    const { root, locate } = await query(folder, file);
    const chart = root.children[0]!;
    assert.equal(chart.name, 'g#flowchart');
    assert.deepEqual(chart.children.map(child => child.name), ['g#n1', 'g#n2', 'line#arrow1']);
    const box = chart.children[0]!;
    assert.match(locate(box, 4, 6), /^<g id="n1" data-kind="box">/);
    assert.deepEqual(box.children.map(child => child.name), ['rect#n1-rect', 'text#n1-label']);
    const title = file === 'group4-box.svg' ? '开始' : 'Revised';
    assert.equal(locate(box.children[1]!, 6, 8), '<text id="n1-label" x="140" y="135">' + title + '</text>');
  }
  console.log('PASS cross: native group and text ranges for the original box and all three exports');

  const partial = await query(folder, 'partial.svg');
  const remaining = partial.root.children[0]!.children[0]!;
  assert.equal(remaining.name, 'g#n1');
  assert.deepEqual(remaining.children.map(node => node.name), ['rect#n1-rect']);
  assert.match(partial.locate(remaining.children[0]!, 5, 8), /^<rect id="n1-rect"/);
  console.log('PASS cross: valid XML with a missing box part remains navigable');
}
