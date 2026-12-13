import { adfToText } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const t = (text: string, marks?: unknown[]) => ({
  type: 'text',
  text,
  ...(marks ? { marks } : {}),
});

describe('adfToText', () => {
  it('joins paragraphs with new lines', () => {
    expect(adfToText(doc(p(t('Hi Dana,')), p(t('It is fixed.'))))).toBe('Hi Dana,\nIt is fixed.');
  });

  it('renders mentions with @ and keeps link targets', () => {
    const link = [{ type: 'link', attrs: { href: 'https://github.com/fernhill/app/pull/9' } }];
    const out = adfToText(
      doc(
        p(
          { type: 'mention', attrs: { id: 'x', text: '@Tom Reyes' } },
          t(' see '),
          t('the PR', link),
        ),
      ),
    );
    expect(out).toBe('@Tom Reyes see the PR (https://github.com/fernhill/app/pull/9)');
  });

  it('adds @ when the mention text lacks it, and does not repeat a link that is its own text', () => {
    const url = 'https://status.fernhill.example';
    const out = adfToText(
      doc(
        p(
          { type: 'mention', attrs: { text: 'Priya Shah' } },
          t(' '),
          t(url, [{ type: 'link', attrs: { href: url } }]),
        ),
      ),
    );
    expect(out).toBe(`@Priya Shah ${url}`);
  });

  it('turns list items and hard breaks into lines', () => {
    const list = {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [p(t('one'))] },
        { type: 'listItem', content: [p(t('two'))] },
      ],
    };
    expect(adfToText(doc(list, p(t('a'), { type: 'hardBreak' }, t('b'))))).toBe(
      '- one\n- two\na\nb',
    );
  });

  it('accepts a plain string and ignores malformed input', () => {
    expect(adfToText('plain words')).toBe('plain words');
    expect(adfToText(null)).toBe('');
    expect(adfToText({ type: 'doc', content: 'bad' })).toBe('');
    expect(adfToText(doc(p({ type: 'emoji', attrs: { shortName: ':tada:', text: '🎉' } })))).toBe(
      '🎉',
    );
  });
});
