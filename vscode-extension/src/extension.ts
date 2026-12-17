import * as vscode from 'vscode';
import { SvgDecorationProvider } from './SvgDecorationProvider';
import { SvgOutlineProvider } from './SvgOutlineProvider';

export function activate(context: vscode.ExtensionContext): void {
  const badges = new SvgDecorationProvider();
  context.subscriptions.push(
    badges,
    vscode.window.registerFileDecorationProvider(badges),
    vscode.languages.registerDocumentSymbolProvider({ pattern: '**/*.[sS][vV][gG]' }, new SvgOutlineProvider())
  );
}
