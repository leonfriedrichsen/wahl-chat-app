import { DAILY_TOPIC_KEYS } from '@/lib/daily/topics';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';

/**
 * The dossier subscription: who gets the email after a sitting week, for
 * which parliaments. Shared by the client (which only reads its own doc) and
 * the server (the only writer).
 *
 * Topic interests are deliberately NOT part of it. They live on the user's
 * own doc, so the address list a sending job reads never reveals what anyone
 * is interested in (GDPR Art. 9), and the email provider never sees them.
 */
export type DossierStatus = 'pending' | 'active' | 'paused' | 'unsubscribed';

export type DossierSubscription = {
  status: DossierStatus;
  email: string | null;
  parliaments: DigestParliamentId[];
  requested_at: Date | null;
  confirmed_at: Date | null;
};

/** The parliaments a dossier can follow: those the feed covers. A Landtag
 * joins when the feed takes it in (`in_feed` in the ingestion's
 * `feed/parliaments.py`); until then none is listed, not even as "coming",
 * because all sixteen are coming and the onboarding says so in one line. */
export const DOSSIER_PARLIAMENTS: {
  id: DigestParliamentId;
  label: string;
}[] = [{ id: 'bundestag', label: 'Bundestag' }];

/** With a single parliament there is nothing to choose, so the onboarding
 * skips the step and the settings only name it. */
export const CHOOSE_PARLIAMENTS = DOSSIER_PARLIAMENTS.length > 1;

export const DEFAULT_DOSSIER_PARLIAMENTS = DOSSIER_PARLIAMENTS.map((p) => p.id);

export const LANDTAGE_NOTE = 'Die Landtage folgen.';

/** `other` is the feed's bucket for items no topic fits; nobody subscribes
 * to it. */
export const DOSSIER_TOPIC_KEYS = DAILY_TOPIC_KEYS.filter(
  (key) => key !== 'other',
);

/** Bumped whenever the consent wording changes, so each stored consent says
 * which text the person agreed to. */
export const TOPICS_CONSENT_VERSION = '2026-12-05';
/** The first topics consent text that names the free-text note; an older
 * consent covers the chips only. Versions are ISO dates, so they compare as
 * strings. */
const NOTE_CONSENT_SINCE = '2026-12-05';
export const EMAIL_CONSENT_VERSION = '2026-11-13';

export const CONFIRM_TOKEN_TTL_MS = 48 * 60 * 60 * 1000;
/** A resend sooner than this is refused, so the confirm button cannot be
 * used to flood someone's inbox. */
export const RESEND_MIN_GAP_MS = 60 * 1000;

function parseSelection<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  if (!value.every((v) => typeof v === 'string' && allowed.includes(v as T))) {
    return null;
  }
  return [...new Set(value as T[])];
}

/** The parliaments a subscription may carry: listed, at least one.
 * Anything else is refused as a whole rather than silently trimmed. */
export function parseDossierParliaments(
  value: unknown,
): DigestParliamentId[] | null {
  return parseSelection(value, DEFAULT_DOSSIER_PARLIAMENTS);
}

export function parseDossierTopics(value: unknown): string[] | null {
  return parseSelection(value, DOSSIER_TOPIC_KEYS);
}

/** The free text under the topic chips: what else a reader would want to
 * read about. It tells us which topics we are missing, so it is kept short
 * enough to read through, not long enough to be a letter. The Firestore rules
 * enforce the same limit. */
export const DOSSIER_TOPICS_NOTE_MAX = 500;

/** The note as it is stored: trimmed, and null when nothing is left, so an
 * emptied field deletes the note instead of storing a blank. */
export function normalizeDossierNote(value: string): string | null {
  const trimmed = value.trim().slice(0, DOSSIER_TOPICS_NOTE_MAX).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Whether the reader has said what interests them: topics, the note, or
 * both. Either alone is enough. The list is ours, and a reader whose subject
 * is not on it should not have to tick something else to get through; that
 * would also spoil what the note is meant to teach us. With no topic chosen
 * the dossier covers every topic, as the feed does with no filter. */
export function hasDossierInterest(
  topics: readonly string[],
  note: string | null,
): boolean {
  return topics.length > 0 || normalizeDossierNote(note ?? '') !== null;
}

/** Whether a stored topics consent covers the note: consents given before
 * the note existed name a text that did not mention it. */
export function consentCoversNote(
  consent: { version: string } | null | undefined,
): boolean {
  return !!consent && consent.version >= NOTE_CONSENT_SINCE;
}

/** Whether the person has an email dossier running or on its way. */
export function isDossierSubscribed(
  subscription: Pick<DossierSubscription, 'status'> | null | undefined,
): boolean {
  return (
    subscription?.status === 'active' ||
    subscription?.status === 'pending' ||
    subscription?.status === 'paused'
  );
}
