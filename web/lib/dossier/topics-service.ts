import type { FeedKind } from '@/lib/daily/filter';
import {
  DOSSIER_KINDS,
  DOSSIER_TOPICS_NOTE_MAX,
  TOPICS_CONSENT_VERSION,
  consentCoversNote,
  normalizeDossierNote,
  parseDossierTopics,
} from './subscription';

export type TopicsConsent = { at: Date; version: string };

/** What the server writes to `users/{uid}` for a dossier choice. `note` and
 * `consent` are null when the field is to be deleted or left as it is:
 * `consent` null keeps a stored consent untouched. */
export type TopicsWrite = {
  topics: string[];
  note: string | null;
  kinds: FeedKind[];
  consent: TopicsConsent | null;
};

export type TopicsError = 'invalid' | 'consent_required';

/**
 * Decides whether a dossier choice may be stored, and with which consent.
 * The server is the only writer of these fields, so this is where the
 * Art. 9 rule holds: topics or a note are stored only under an explicit
 * consent, either one stored earlier whose text covered them or one the
 * reader has just given. A fresh consent is stamped here, with the server's
 * clock and the current text version, never taken from the client.
 */
export function planTopicsWrite(
  input: {
    topics: unknown;
    note: unknown;
    kinds: unknown;
    consentGiven: unknown;
  },
  stored: { consent: { version: string } | null },
  now: Date,
): { ok: true; write: TopicsWrite } | { ok: false; error: TopicsError } {
  const topics =
    Array.isArray(input.topics) && input.topics.length === 0
      ? []
      : parseDossierTopics(input.topics);
  if (!topics) {
    return { ok: false, error: 'invalid' };
  }

  if (input.note !== null && typeof input.note !== 'string') {
    return { ok: false, error: 'invalid' };
  }
  if (
    typeof input.note === 'string' &&
    input.note.trim().length > DOSSIER_TOPICS_NOTE_MAX
  ) {
    return { ok: false, error: 'invalid' };
  }
  const note = normalizeDossierNote(input.note ?? '');

  // Unlike the stored value, a request with a broken selection is refused
  // rather than widened to both kinds.
  if (
    !Array.isArray(input.kinds) ||
    input.kinds.length === 0 ||
    !input.kinds.every((k) => DOSSIER_KINDS.includes(k as FeedKind))
  ) {
    return { ok: false, error: 'invalid' };
  }
  const kinds = [...new Set(input.kinds as FeedKind[])];

  if (input.consentGiven === true && (topics.length > 0 || note !== null)) {
    return {
      ok: true,
      write: {
        topics,
        note,
        kinds,
        consent: { at: now, version: TOPICS_CONSENT_VERSION },
      },
    };
  }

  const topicsCovered = topics.length === 0 || stored.consent !== null;
  const noteCovered = note === null || consentCoversNote(stored.consent);
  if (!topicsCovered || !noteCovered) {
    return { ok: false, error: 'consent_required' };
  }
  return { ok: true, write: { topics, note, kinds, consent: null } };
}
