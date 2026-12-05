import { describe, expect, it } from 'bun:test';
import {
  DOSSIER_TOPICS_NOTE_MAX,
  consentCoversNote,
  hasDossierInterest,
  isDossierSubscribed,
  normalizeDossierNote,
  parseDossierParliaments,
  parseDossierTopics,
} from './subscription';

describe('dossier selections', () => {
  it('accepts covered parliaments and drops duplicates', () => {
    expect(parseDossierParliaments(['bundestag', 'bundestag'])).toEqual([
      'bundestag',
    ]);
  });

  it('refuses parliaments the feed does not cover yet', () => {
    expect(parseDossierParliaments(['bundestag', 'landtag_st'])).toBeNull();
  });

  it('refuses an empty or malformed selection', () => {
    expect(parseDossierParliaments([])).toBeNull();
    expect(parseDossierParliaments('bundestag')).toBeNull();
    expect(parseDossierTopics([42])).toBeNull();
  });

  it('accepts known topics but not the catch-all', () => {
    expect(parseDossierTopics(['health_care', 'housing_rent'])).toEqual([
      'health_care',
      'housing_rent',
    ]);
    expect(parseDossierTopics(['other'])).toBeNull();
  });

  it('treats only a live or pending subscription as subscribed', () => {
    expect(isDossierSubscribed({ status: 'pending' })).toBe(true);
    expect(isDossierSubscribed({ status: 'paused' })).toBe(true);
    expect(isDossierSubscribed({ status: 'unsubscribed' })).toBe(false);
    expect(isDossierSubscribed(null)).toBe(false);
  });

  it('stores a trimmed note and nothing for a blank one', () => {
    expect(normalizeDossierNote('  Bahn und Pendeln  ')).toBe(
      'Bahn und Pendeln',
    );
    expect(normalizeDossierNote('   \n ')).toBeNull();
    expect(
      normalizeDossierNote('x'.repeat(DOSSIER_TOPICS_NOTE_MAX + 20)),
    ).toHaveLength(DOSSIER_TOPICS_NOTE_MAX);
  });

  it('lets only a consent that named the note cover it', () => {
    expect(consentCoversNote({ version: '2026-11-13' })).toBe(false);
    expect(consentCoversNote({ version: '2026-12-05' })).toBe(true);
    expect(consentCoversNote(undefined)).toBe(false);
  });

  it('takes topics, a note, or both, but not neither', () => {
    expect(hasDossierInterest(['housing_rent'], null)).toBe(true);
    expect(hasDossierInterest([], 'Bahnstrecken im Osten')).toBe(true);
    expect(hasDossierInterest(['housing_rent'], 'Mietpreisbremse')).toBe(true);
    expect(hasDossierInterest([], '   ')).toBe(false);
    expect(hasDossierInterest([], null)).toBe(false);
  });
});
