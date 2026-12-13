interface AdfNode {
  type?: unknown;
  text?: unknown;
  attrs?: Record<string, unknown>;
  marks?: unknown;
  content?: unknown;
}

const BLOCKS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'panel',
  'tableCell',
  'tableHeader',
  'mediaSingle',
]);

function linkHref(marks: unknown): string | null {
  if (!Array.isArray(marks)) return null;
  for (const mark of marks) {
    const m = mark as AdfNode;
    if (m?.type === 'link' && typeof m.attrs?.href === 'string') return m.attrs.href;
  }
  return null;
}

/** Plain text of an Atlassian Document Format value (or a plain string), one block per line. */
export function adfToText(doc: unknown): string {
  if (typeof doc === 'string') return doc;
  const lines: string[] = [];
  let current = '';
  const flush = () => {
    const line = current.trim();
    if (line !== '' && line !== '-') lines.push(line);
    current = '';
  };
  const children = (node: AdfNode) => {
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  };
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    const node = value as AdfNode;
    switch (node.type) {
      case 'text': {
        const text = typeof node.text === 'string' ? node.text : '';
        const href = linkHref(node.marks);
        current += href && href !== text ? `${text} (${href})` : text;
        return;
      }
      case 'hardBreak':
        flush();
        return;
      case 'mention': {
        const name = String(node.attrs?.text ?? '');
        current += name.startsWith('@') ? name : `@${name}`;
        return;
      }
      case 'emoji':
        current += String(node.attrs?.text ?? node.attrs?.shortName ?? '');
        return;
      case 'inlineCard':
      case 'blockCard':
        current += String(node.attrs?.url ?? '');
        return;
      case 'listItem':
        flush();
        current = '- ';
        children(node);
        flush();
        return;
      default:
        children(node);
        if (typeof node.type === 'string' && BLOCKS.has(node.type)) flush();
    }
  };
  walk(doc);
  flush();
  return lines.join('\n');
}
