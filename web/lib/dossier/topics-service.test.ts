import { describe, expect, it } from 'bun:test';
import { DOSSIER_TOPIC_KEYS, TOPICS_CONSENT_VERSION } from './subscription';
import { planTopicsWrite } from './topics-service';

const NOW = new Date('2026-12-05T10:00:00Z');
const TOPIC = DOSSIER_TOPIC_KEYS[0];
const noConsent = { consent: null };
const currentConsent = { consent: { version: TOPICS_CONSENT_VERSION } };
const preNoteConsent = { consent: { version: '2026-11-13' } };

function plan(
  input: Partial<Parameters<typeof planTopicsWrite>[0]>,
  stored: Parameters<typeof planTopicsWrite>[1] = noConsent,
) {
  return planTopicsWrite(
    {
      topics: [],
      note: null,
      kinds: ['debate', 'vote'],
      consentGiven: false,
      ...input,
    },
    stored,
    NOW,
  );
}

describe('planTopicsWrite', () => {
  it('stores all topics without a consent', () => {
    expect(plan({})).toEqual({
      ok: true,
      write: {
        topics: [],
        note: null,
        kinds: ['debate', 'vote'],
        consent: null,
      },
    });
  });

  it('refuses topics without any consent', () => {
    expect(plan({ topics: [TOPIC] })).toEqual({
      ok: false,
      error: 'consent_required',
    });
  });

  it('refuses a note without any consent', () => {
    expect(plan({ note: 'Raumfahrt' })).toEqual({
      ok: false,
      error: 'consent_required',
    });
  });

  it('stamps a fresh consent with the server clock and current version', () => {
    const result = plan({
      topics: [TOPIC],
      note: ' Raumfahrt ',
      consentGiven: true,
    });
    expect(result).toEqual({
      ok: true,
      write: {
        topics: [TOPIC],
        note: 'Raumfahrt',
        kinds: ['debate', 'vote'],
        consent: { at: NOW, version: TOPICS_CONSENT_VERSION },
      },
    });
  });

  it('does not stamp a consent for a choice that needs none', () => {
    const result = plan({ consentGiven: true });
    expect(result.ok && result.write.consent).toBeNull();
  });

  it('keeps editing topics under a stored consent without re-stamping it', () => {
    const result = plan({ topics: [TOPIC] }, preNoteConsent);
    expect(result).toEqual({
      ok: true,
      write: {
        topics: [TOPIC],
        note: null,
        kinds: ['debate', 'vote'],
        consent: null,
      },
    });
  });

  it('refuses a note under a consent whose text did not name it', () => {
    expect(
      plan({ topics: [TOPIC], note: 'Raumfahrt' }, preNoteConsent),
    ).toEqual({
      ok: false,
      error: 'consent_required',
    });
  });

  it('accepts a note under a consent that names it', () => {
    expect(plan({ note: 'Raumfahrt' }, currentConsent).ok).toBe(true);
  });

  it('treats a blank note as no note', () => {
    const result = plan({ note: '   ' });
    expect(result.ok && result.write.note).toBeNull();
  });

  it.each([
    ['an unknown topic', { topics: ['not_a_topic'] }],
    ['topics that are not a list', { topics: 'housing' }],
    ['a note that is not a string', { note: ['a list'] }],
    ['a note over the limit', { note: 'x'.repeat(501) }],
    ['no kinds', { kinds: [] }],
    ['an unknown kind', { kinds: ['speech'] }],
  ])('refuses %s', (_, input) => {
    expect(plan(input, currentConsent)).toEqual({
      ok: false,
      error: 'invalid',
    });
  });
});
