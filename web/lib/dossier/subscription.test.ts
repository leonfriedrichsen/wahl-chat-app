import { describe, expect, it } from 'bun:test';
import {
  DOSSIER_TOPICS_NOTE_MAX,
  consentCoversNote,
  isConfirmExpired,
  isDossierSubscribed,
  needsTopicsConsent,
  normalizeDossierNote,
  parseDossierKinds,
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
    const now = new Date('2026-12-12T12:00:00Z');
    const later = new Date('2026-12-13T12:00:00Z');
    expect(
      isDossierSubscribed(
        { status: 'pending', confirm_expires_at: later },
        now,
      ),
    ).toBe(true);
    expect(
      isDossierSubscribed({ status: 'paused', confirm_expires_at: null }, now),
    ).toBe(true);
    expect(
      isDossierSubscribed(
        { status: 'unsubscribed', confirm_expires_at: null },
        now,
      ),
    ).toBe(false);
    expect(isDossierSubscribed(null, now)).toBe(false);
  });

  it('stops counting a pending address once its link expired', () => {
    const expiry = new Date('2026-12-12T12:00:00Z');
    const pending = { status: 'pending', confirm_expires_at: expiry } as const;
    expect(isDossierSubscribed(pending, new Date('2026-12-12T11:59:59Z'))).toBe(
      true,
    );
    expect(isDossierSubscribed(pending, new Date('2026-12-12T12:00:01Z'))).toBe(
      false,
    );
    expect(isConfirmExpired(pending, new Date('2026-12-12T12:00:01Z'))).toBe(
      true,
    );
  });

  it('treats a pending address without an expiry as expired', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(
      isDossierSubscribed({ status: 'pending', confirm_expires_at: null }, now),
    ).toBe(false);
  });

  it('never treats a confirmed address as expired', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    expect(
      isConfirmExpired({ status: 'active', confirm_expires_at: null }, now),
    ).toBe(false);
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

  it('asks for the topics consent only for topics or a note', () => {
    expect(needsTopicsConsent(['housing_rent'], null)).toBe(true);
    expect(needsTopicsConsent([], 'Bahnstrecken im Osten')).toBe(true);
    expect(needsTopicsConsent([], '   ')).toBe(false);
    expect(needsTopicsConsent([], null)).toBe(false);
  });

  it('reads kinds, falling back to both for anything broken', () => {
    expect(parseDossierKinds(['vote'])).toEqual(['vote']);
    expect(parseDossierKinds(undefined)).toEqual(['debate', 'vote']);
    expect(parseDossierKinds([])).toEqual(['debate', 'vote']);
    expect(parseDossierKinds(['speech'])).toEqual(['debate', 'vote']);
  });
});
