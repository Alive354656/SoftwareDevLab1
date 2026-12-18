import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { SvgOutlineParser } from '../src/SvgOutlineParser';

test('preserves nested groups, document order, unnamed elements and SVG tags beyond the CLI', () => {
  const source = '<svg><g id="flow"><g><rect id="r1"/><text>开始</text></g></g><path/></svg>';
  const [root] = new SvgOutlineParser().parse(source);
  ok(root);
  equal(root.label, 'svg');
  deepStrictEqual(root.children.map(node => node.label), ['g#flow', 'path']);
  const inner = root.children[0]?.children[0];
  ok(inner);
  equal(inner.label, 'g');
  deepStrictEqual(inner.children.map(node => node.label), ['rect#r1', 'text']);
  equal(source.slice(inner.start, inner.end), '<g><rect id="r1"/><text>开始</text></g>');
  equal(source.slice(root.start, root.end), source);
});

test('tracks UTF-16 ranges across emoji, CRLF, multiline tags, entities and XML markup', () => {
  const leaf = '<rect\r\n    title="a > b" id="A&amp;B"/>';
  const group = '<g>' + leaf + '</g>';
  const source = '<?xml version="1.0"?>\r\n<svg><!--🐱 <fake/>-->\r\n' + group +
    '<text><![CDATA[<fake/>]]></text></svg>';
  const [root] = new SvgOutlineParser().parse(source);
  ok(root);
  deepStrictEqual(root.children.map(node => node.label), ['g', 'text']);
  const [container, text] = root.children;
  ok(container && text);
  const [rect] = container.children;
  ok(rect);
  equal(rect.label, 'rect#A&B');
  equal(rect.start, source.indexOf(leaf));
  equal(rect.end, rect.start + leaf.length);
  equal(source.slice(container.start, container.end), group);
  equal(source.slice(rect.start + 1, rect.start + 1 + rect.tagName.length), 'rect');
  deepStrictEqual(text.children, []);
});

test('rejects unfinished and malformed input and recovers on the next edit', () => {
  const parser = new SvgOutlineParser();
  for (const source of ['', '<svg><', '<svg><g', '<svg><g></svg>', '<svg/><svg/>']) {
    deepStrictEqual(parser.parse(source), []);
  }
  const before = parser.parse('<svg><rect id="draft"/></svg>')[0]?.children[0];
  equal(before?.label, 'rect#draft');
  const after = parser.parse('<svg>\n  <rect id="final"/>\n</svg>')[0]?.children[0];
  equal(after?.label, 'rect#final');
  equal(after?.start, 8);
});
