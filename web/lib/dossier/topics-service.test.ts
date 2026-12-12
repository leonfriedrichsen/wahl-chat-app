import { describe, expect, it } from 'bun:test';
import { DOSSIER_TOPIC_KEYS, TOPICS_CONSENT_VERSION } from './subscription';
import { planTopicsWrite, startWithTopics } from './topics-service';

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

describe('startWithTopics', () => {
  function run(
    input: Partial<Parameters<typeof planTopicsWrite>[0]>,
    opts: {
      consent?: { version: string } | null;
      start?: 'pending' | 'active' | 'send_failed';
      save?: 'ok' | 'refused' | 'throws';
    } = {},
  ) {
    const calls: string[] = [];
    const result = startWithTopics(
      {
        topics: [],
        note: null,
        kinds: ['debate', 'vote'],
        consentGiven: false,
        ...input,
      },
      {
        storedConsent: async () => opts.consent ?? null,
        start: async () => {
          calls.push('start');
          const outcome = opts.start ?? 'pending';
          return outcome === 'send_failed'
            ? { ok: false, error: 'send_failed' }
            : { ok: true, status: outcome };
        },
        saveTopics: async () => {
          calls.push('save');
          if (opts.save === 'throws') {
            throw new Error('Firestore down');
          }
          return opts.save === 'refused'
            ? { ok: false, error: 'consent_required' }
            : { ok: true };
        },
        now: NOW,
      },
    );
    return { result, calls };
  }

  it('sends the mail first, then stores the topics', async () => {
    const { result, calls } = run({ topics: [TOPIC], consentGiven: true });
    expect(await result).toEqual({
      ok: true,
      status: 'pending',
      topicsSaved: true,
    });
    expect(calls).toEqual(['start', 'save']);
  });

  it('stores no topics when the mail cannot be sent', async () => {
    const { result, calls } = run(
      { topics: [TOPIC], consentGiven: true },
      { start: 'send_failed' },
    );
    expect(await result).toEqual({ ok: false, error: 'send_failed' });
    expect(calls).toEqual(['start']);
  });

  it('sends no mail for a choice that would be refused', async () => {
    const { result, calls } = run({ topics: [TOPIC] });
    expect(await result).toEqual({ ok: false, error: 'consent_required' });
    expect(calls).toEqual([]);
  });

  it('accepts topics under a stored consent', async () => {
    const { result } = run(
      { topics: [TOPIC] },
      { consent: currentConsent.consent },
    );
    expect(await result).toMatchObject({ ok: true, topicsSaved: true });
  });

  it('reports, not hides, a failed topics write after the mail', async () => {
    for (const save of ['refused', 'throws'] as const) {
      const { result } = run({ topics: [TOPIC], consentGiven: true }, { save });
      expect(await result).toEqual({
        ok: true,
        status: 'pending',
        topicsSaved: false,
      });
    }
  });

  it('passes an active subscription through', async () => {
    const { result } = run({}, { start: 'active' });
    expect(await result).toEqual({
      ok: true,
      status: 'active',
      topicsSaved: true,
    });
  });
});
