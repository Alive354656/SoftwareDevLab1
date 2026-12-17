import { SaxesParser } from 'saxes';

export interface OutlineElement {
  readonly tagName: string;
  readonly label: string;
  readonly start: number;
  readonly end: number;
  readonly children: readonly OutlineElement[];
}

interface OpenElement {
  tagName: string;
  label: string;
  start: number;
  children: OutlineElement[];
}

/** Parses editor text into an element tree with half-open UTF-16 source ranges. */
export class SvgOutlineParser {
  parse(source: string): readonly OutlineElement[] {
    const roots: OutlineElement[] = [];
    const stack: OpenElement[] = [];
    const xml = new SaxesParser({ xmlns: false });

    xml.on('opentag', tag => {
      // XML forbids a literal "<" in attribute values, so this finds the
      // opening delimiter even for multiline tags or values containing ">".
      const start = source.lastIndexOf('<', xml.position - 1);
      const id = tag.attributes.id;
      stack.push({
        tagName: tag.name,
        label: id ? `${tag.name}#${id}` : tag.name,
        start,
        children: [],
      });
    });

    xml.on('closetag', () => {
      const element = stack.pop()!;
      const siblings = stack.at(-1)?.children ?? roots;
      siblings.push({ ...element, end: xml.position });
    });

    try {
      xml.write(source).close();
    } catch {
      // A character typed mid-tag can invalidate the whole tree. A later
      // request parses the current document afresh when editing continues.
      return [];
    }
    return roots;
  }
}
