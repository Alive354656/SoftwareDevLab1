import * as vscode from 'vscode';
import { SvgOutlineParser, type OutlineElement } from './SvgOutlineParser';

/** Adapts source offsets and element nesting to VS Code's native Outline. */
export class SvgOutlineProvider implements vscode.DocumentSymbolProvider {
  constructor(private readonly parser = new SvgOutlineParser()) {}

  provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] {
    const roots: vscode.DocumentSymbol[] = [];
    const elements = this.parser.parse(document.getText());
    // Each frame remembers where to resume the siblings after finishing a subtree.
    const stack = [{ elements, symbols: roots, next: 0 }];
    while (stack.length) {
      const frame = stack.at(-1)!;
      const element = frame.elements[frame.next++];
      if (!element) {
        stack.pop();
        continue;
      }
      const symbol = this.createSymbol(document, element);
      frame.symbols.push(symbol);
      if (element.children.length) {
        stack.push({ elements: element.children, symbols: symbol.children, next: 0 });
      }
    }
    return roots;
  }

  private createSymbol(document: vscode.TextDocument, element: OutlineElement): vscode.DocumentSymbol {
    const nameStart = element.start + 1;
    return new vscode.DocumentSymbol(
      element.label,
      '',
      element.children.length ? vscode.SymbolKind.Object : vscode.SymbolKind.Field,
      new vscode.Range(document.positionAt(element.start), document.positionAt(element.end)),
      new vscode.Range(document.positionAt(nameStart), document.positionAt(nameStart + element.tagName.length)),
    );
  }
}
