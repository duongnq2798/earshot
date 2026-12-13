import { detectLanguage, FINDING_MIN, LLM_MIN, type NoteInput, scoreNote } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const person = (name: string) => ({
  accountId: name.toLowerCase().replace(/\s+/g, '-'),
  displayName: name,
});
const note = (text: string, extra: Partial<NoteInput> = {}): NoteInput => ({
  text,
  authorKind: 'human',
  reporter: person('Dana Whitfield'),
  participants: [person('Lee Okafor')],
  colleagues: ['Tom Reyes', 'Priya Shah'],
  projectKey: 'FERN',
  resolvedAfterMinutes: null,
  ...extra,
});
const codes = (input: NoteInput) => scoreNote(input).reasons.map((r) => r.code);

describe('scoreNote', () => {
  it('scores the hero note as a finding, with reasons and evidence', () => {
    const input = note(
      'Hi Dana, the export is fixed. Please try again and let us know if it fails.',
    );
    const result = scoreNote(input);
    expect(result.score).toBe(70);
    expect(result.route).toBe('finding');
    expect(codes(input)).toEqual(['greeting-customer', 'you-instruction', 'you-followup']);
    expect(result.reasons[0]?.text).toBe('Starts with a greeting to Dana (reporter)');
    expect(result.evidence).toBe('Hi Dana, the export is fixed.');
  });

  it('recognises a participant by first name', () => {
    const result = scoreNote(note('Hello Lee, your access is back.'));
    expect(result.reasons[0]?.text).toBe('Starts with a greeting to Lee (participant)');
    expect(result.score).toBe(55);
    expect(result.route).toBe('llm');
  });

  it('gives a generic customer greeting 25', () => {
    const result = scoreNote(note('Hi there, the outage is over.'));
    expect(result.score).toBe(25);
    expect(result.route).toBe('drop');
  });

  it('takes 40 off for greeting a colleague', () => {
    const input = note('Hi Tom, can you check this one?');
    expect(codes(input)).toEqual(['greeting-colleague', 'you-instruction']);
    expect(scoreNote(input).score).toBe(-25);
  });

  it("treats a customer's first name and a comma at the start as a greeting", () => {
    const result = scoreNote(note('Lee, thanks for joining. I have added you as an approver.'));
    expect(result.reasons[0]?.text).toBe('Starts with a greeting to Lee (participant)');
    expect(codes(note('Tom, the logs are in the usual place.'))).toContain('greeting-colleague');
  });

  it('counts words that point back to what the reader said or owns', () => {
    expect(
      codes(note('As you mentioned, the import skips the last row. We are fixing it.')),
    ).toContain('you-reader');
    expect(codes(note('The mailbox for your domain is verified at last.'))).toContain('you-reader');
  });

  it("counts opening thanks for the reader's details, but not the closing thanks", () => {
    const input = note(
      'Thank you for the screenshots. The cause is a cached setting on the server.',
    );
    expect(scoreNote(input).reasons).toContainEqual(
      expect.objectContaining({ code: 'reader-thanks', points: 15 }),
    );
    expect(codes(note('Thanks for your patience while we checked the server.'))).not.toContain(
      'reader-thanks',
    );
  });

  it('counts "it should work" as an outcome and "reply once it is done" as a follow-up', () => {
    expect(codes(note('Please clear the cache, it should work afterwards.'))).toContain(
      'you-outcome',
    );
    expect(
      codes(note('Change the mail setting and reply once it is done, then we check again.')),
    ).toContain('you-followup');
  });

  it('sends a note without a greeting that answers the reader to the language model', () => {
    const result = scoreNote(
      note(
        'We traced it: the record for your domain still points at the old server. Please update it and reply once it is done.',
      ),
    );
    expect(result.route).toBe('llm');
  });

  it('caps second person at 30', () => {
    const result = scoreNote(
      note('Please try again. You can now log in. Let us know. Could you confirm?'),
    );
    const you = result.reasons.filter((r) => r.code.startsWith('you-'));
    expect(you).toHaveLength(2);
    expect(you.reduce((sum, r) => sum + r.points, 0)).toBe(30);
  });

  it('adds 20 when resolved within 10 minutes, and not after', () => {
    const soon = scoreNote(note('Hi Dana, it is fixed now.', { resolvedAfterMinutes: 4 }));
    expect(soon.reasons.find((r) => r.code === 'resolved-after')?.text).toBe(
      'Resolved 4 minutes later with no public reply in between',
    );
    const one = scoreNote(note('Hi Dana, it is fixed now.', { resolvedAfterMinutes: 1 }));
    expect(one.reasons.find((r) => r.code === 'resolved-after')?.text).toBe(
      'Resolved 1 minute later with no public reply in between',
    );
    expect(codes(note('Hi Dana, it is fixed now.', { resolvedAfterMinutes: 11 }))).not.toContain(
      'resolved-after',
    );
  });

  it('takes off for mentions, internal references and very short notes', () => {
    const input = note('@Tom Reyes see ENG-12');
    expect(codes(input)).toEqual(['mention', 'internal-ref', 'short']);
    expect(scoreNote(input).score).toBe(-65);
  });

  it('does not treat an email address as a mention', () => {
    const input = note(
      'Write to support@fernhill.example if the login fails again, please try first.',
    );
    expect(codes(input)).not.toContain('mention');
  });

  it('ignores issue keys of its own project', () => {
    expect(codes(note('Same as FERN-190, please try again and let us know.'))).not.toContain(
      'internal-ref',
    );
  });

  it('names the author when it is not a person, with 0 points', () => {
    const result = scoreNote(
      note('Hi Dana, your request is resolved.', { authorKind: 'automation' }),
    );
    expect(result.reasons.at(-1)).toEqual({
      code: 'author',
      points: 0,
      text: 'Written by an automation rule',
    });
  });

  it('routes by threshold', () => {
    expect(FINDING_MIN).toBe(60);
    expect(LLM_MIN).toBe(30);
    const result = scoreNote(note('Fixed now, please try again and let us know.'));
    expect(result.score).toBe(30);
    expect(result.route).toBe('llm');
  });

  it('sends non-English notes to the language model whatever the score', () => {
    const result = scoreNote(
      note('Hallo Dana, der Export funktioniert wieder. Bitte versuchen Sie es erneut.'),
    );
    expect(result.language).toBe('other');
    expect(result.route).toBe('llm');
  });

  // Review Focus 1
  it('drops an empty note without crashing', () => {
    const result = scoreNote(note('   '));
    expect(result.route).toBe('drop');
    expect(result.evidence).toBe('');
  });

  // Review Focus 2
  it('scores a 20,000-character note quickly', () => {
    const long = `Hi Dana, ${'the export job was checked again and again. '.repeat(460)}`;
    expect(long.length).toBeGreaterThan(20_000);
    const started = performance.now();
    const result = scoreNote(note(long));
    expect(performance.now() - started).toBeLessThan(50);
    expect(result.evidence.length).toBeLessThanOrEqual(240);
  });

  // Review Focus 3
  it('copes with accents, regex characters and one-letter names', () => {
    const input = note('Hi Zoë, fixed now, please try again.', {
      reporter: person('Zoë Kraus'),
      participants: [person('J Smith')],
      colleagues: ['(Ops) Rae'],
    });
    expect(codes(input)[0]).toBe('greeting-customer');
    expect(codes(note('Hi J, all good.', { participants: [person('J Smith')] }))).not.toContain(
      'greeting-customer',
    );
  });
});

describe('detectLanguage', () => {
  it('tells English from other languages', () => {
    expect(detectLanguage('Hi Dana, the export is fixed. Please try again.')).toBe('en');
    expect(
      detectLanguage('Hallo Dana, der Export funktioniert wieder. Bitte erneut versuchen.'),
    ).toBe('other');
    expect(detectLanguage('Já está resolvido, obrigado pela paciência e até já.')).toBe('other');
    expect(detectLanguage('On it.')).toBe('en');
  });
});
