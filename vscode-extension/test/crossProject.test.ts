import assert = require('node:assert/strict');
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SvgOutlineParser, type OutlineElement } from '../src/SvgOutlineParser';

// These tests use only the checked-in XML. The optional live comparison verifies
// the upstream fixtures against the pinned commits before running either CLI.
function fixture(name: string): string {
  return readFileSync(join(__dirname, '../../test/fixtures', name), 'utf8');
}

function labels(nodes: readonly OutlineElement[]): string[] {
  return nodes.map(node => node.label);
}

test('Phase 1 examples preserve sibling order and the unnamed rectangle as written', () => {
  const parser = new SvgOutlineParser();
  const flow = parser.parse(fixture('minimal.svg'))[0]?.children[0];
  assert.equal(flow?.label, 'g#flow');
  assert.deepEqual(labels(flow.children), ['rect#start', 'line#edge', 'rect#end']);

  const source = fixture('other.svg');
  const root = parser.parse(source)[0];
  assert.ok(root);
  assert.deepEqual(labels(root.children), ['rect', 'text#t1', 'circle#c1', 'g#g1', 'ellipse#e1']);
  const first = root.children[0]!;
  assert.equal(source.slice(first.start, first.end), '<rect x="0" y="0" width="400" height="300" fill="#ffffff"/>');
  assert.deepEqual(labels(root.children[3]!.children), ['rect#r2', 'circle#c2']);
});

test('navigation needs neither canvas dimensions nor a registered shape type', () => {
  const parser = new SvgOutlineParser();
  const group = parser.parse(fixture('no-size.svg'))[0]?.children[0];
  assert.equal(group?.label, 'g#flow');
  assert.deepEqual(labels(group.children), ['text']);
  const source = fixture('path.svg');
  const route = parser.parse(source)[0]?.children[0];
  assert.equal(route?.label, 'path#route');
  assert.equal(source.slice(route.start, route.end), '<path id="route" d="M0 0L4 4"/>');
});

test('later CLI exports retain XML names, even when metadata or a box part is absent', () => {
  const parser = new SvgOutlineParser();
  const source = fixture('group4-box.svg');
  for (const xml of [source, source.replaceAll(' data-kind="box"', '')]) {
    const flow = parser.parse(xml)[0]?.children[0];
    assert.equal(flow?.label, 'g#flowchart');
    assert.deepEqual(labels(flow.children), ['g#n1', 'g#n2', 'line#arrow1']);
    const parts = flow.children[0]!.children;
    assert.deepEqual(labels(parts), ['rect#n1-rect', 'text#n1-label']);
    const text = parts[1]!;
    assert.equal(xml.slice(text.start, text.end), '<text id="n1-label" x="140" y="135">开始</text>');
  }
  const partial = source.replace(/<text id="n1-label".*?<\/text>/, '');
  const group = parser.parse(partial)[0]?.children[0]?.children[0];
  assert.equal(group?.label, 'g#n1');
  assert.deepEqual(labels(group.children), ['rect#n1-rect']);
});
