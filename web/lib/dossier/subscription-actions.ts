'use server';

import { sendMailViaBrevo } from '@/lib/email/brevo';
import { getAdminDb } from '@/lib/firebase/firebase-admin-app';
import { verifyFirebaseIdToken } from '@/lib/firebase/page-visit-admin';
import {
  type DocumentData,
  FieldValue,
  Timestamp,
} from 'firebase-admin/firestore';
import {
  type Caller,
  type DossierResult,
  type StoredSubscription,
  type SubscriptionStore,
  confirmSubscription,
  setPaused,
  startSubscription,
  unsubscribe,
  updateParliaments,
} from './subscription-service';
import { type TopicsError, planTopicsWrite } from './topics-service';

const COLLECTION = 'dossier_subscriptions';

function toDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function fromFirestore(data: DocumentData) {
  return {
    status: data.status,
    email: data.email ?? null,
    parliaments: data.parliaments ?? [],
    confirm_token_hash: data.confirm_token_hash ?? null,
    confirm_expires_at: toDate(data.confirm_expires_at),
    requested_at: toDate(data.requested_at),
    confirmed_at: toDate(data.confirmed_at),
    consent_text_version: data.consent_text_version ?? null,
  } satisfies StoredSubscription;
}

const firestoreStore: SubscriptionStore = {
  async get(uid) {
    const snapshot = await getAdminDb().collection(COLLECTION).doc(uid).get();
    const data = snapshot.data();
    return data ? fromFirestore(data) : null;
  },
  async set(uid, data) {
    await getAdminDb()
      .collection(COLLECTION)
      .doc(uid)
      .set({ ...data, updated_at: Timestamp.now() });
  },
  async delete(uid) {
    await getAdminDb().collection(COLLECTION).doc(uid).delete();
  },
  async findByTokenHash(hash) {
    const snapshot = await getAdminDb()
      .collection(COLLECTION)
      .where('confirm_token_hash', '==', hash)
      .limit(1)
      .get();
    const found = snapshot.docs[0];
    return found ? { uid: found.id, data: fromFirestore(found.data()) } : null;
  },
};

async function callerFrom(idToken: string): Promise<Caller | null> {
  try {
    const decoded = await verifyFirebaseIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      anonymous: decoded.firebase.sign_in_provider === 'anonymous',
    };
  } catch {
    return null;
  }
}

function deps() {
  return { store: firestoreStore, now: new Date() };
}

const UNAUTHENTICATED: DossierResult = {
  ok: false,
  error: 'unauthenticated',
};

export async function startDossierSubscription(
  idToken: string,
  parliaments: string[],
): Promise<DossierResult> {
  const caller = await callerFrom(idToken);
  if (!caller) {
    return UNAUTHENTICATED;
  }
  return startSubscription(
    { caller, parliaments },
    {
      ...deps(),
      sendMail: sendMailViaBrevo,
      siteUrl: process.env.SITE_URL ?? 'https://wahl.chat',
    },
  );
}

export async function confirmDossierSubscription(
  token: string,
): Promise<DossierResult> {
  return confirmSubscription({ token }, deps());
}

export async function updateDossierParliaments(
  idToken: string,
  parliaments: string[],
): Promise<DossierResult> {
  const caller = await callerFrom(idToken);
  if (!caller) {
    return UNAUTHENTICATED;
  }
  return updateParliaments({ caller, parliaments }, deps());
}

export async function setDossierPaused(
  idToken: string,
  paused: boolean,
): Promise<DossierResult> {
  const caller = await callerFrom(idToken);
  if (!caller) {
    return UNAUTHENTICATED;
  }
  return setPaused({ caller, paused }, deps());
}

export async function unsubscribeDossier(
  idToken: string,
): Promise<DossierResult> {
  const caller = await callerFrom(idToken);
  if (!caller) {
    return UNAUTHENTICATED;
  }
  return unsubscribe({ caller }, { ...deps(), forgetTopics });
}

export type TopicsResult =
  | { ok: true }
  | { ok: false; error: TopicsError | 'unauthenticated' };

/** Stores the reader's topics, note and kinds. Only the server writes these
 * fields (the Firestore rules refuse clients), so a consent on the doc is
 * proof the reader gave it: it is stamped here, never sent by the client. */
export async function saveDossierTopics(
  idToken: string,
  input: {
    topics: string[];
    note: string | null;
    kinds: string[];
    consentGiven: boolean;
  },
): Promise<TopicsResult> {
  const caller = await callerFrom(idToken);
  if (!caller || caller.anonymous) {
    return { ok: false, error: 'unauthenticated' };
  }
  const ref = getAdminDb().collection('users').doc(caller.uid);
  // A transaction, so a withdrawal in another tab cannot slip in between
  // reading the consent and writing topics under it.
  return getAdminDb().runTransaction(async (tx) => {
    const stored = (await tx.get(ref)).data()?.dossier_topics_consent;
    const plan = planTopicsWrite(
      input,
      {
        consent:
          stored && typeof stored.version === 'string'
            ? { version: stored.version }
            : null,
      },
      new Date(),
    );
    if (!plan.ok) {
      return plan;
    }
    const { topics, note, kinds, consent } = plan.write;
    tx.set(
      ref,
      {
        dossier_topics: topics,
        dossier_kinds: kinds,
        dossier_topics_note: note ?? FieldValue.delete(),
        ...(consent && {
          dossier_topics_consent: {
            at: Timestamp.fromDate(consent.at),
            version: consent.version,
          },
        }),
      },
      { merge: true },
    );
    return { ok: true } as const;
  });
}

/** Withdrawing the topics consent deletes what it covered. The kinds stay:
 * they were never under it. Any signed-in caller may withdraw, anonymous or
 * not: a withdrawal must never be refused. */
export async function deleteDossierTopics(
  idToken: string,
): Promise<TopicsResult> {
  const caller = await callerFrom(idToken);
  if (!caller) {
    return { ok: false, error: 'unauthenticated' };
  }
  await getAdminDb().collection('users').doc(caller.uid).set(
    {
      dossier_topics: FieldValue.delete(),
      dossier_topics_note: FieldValue.delete(),
      dossier_topics_consent: FieldValue.delete(),
    },
    { merge: true },
  );
  return { ok: true };
}

/** Topics live on the user's own doc; `set` with merge also works for a user
 * who never stored any. The chosen kinds go too: without a dossier they
 * serve nothing. */
async function forgetTopics(uid: string): Promise<void> {
  await getAdminDb().collection('users').doc(uid).set(
    {
      dossier_topics: FieldValue.delete(),
      dossier_topics_note: FieldValue.delete(),
      dossier_topics_consent: FieldValue.delete(),
      dossier_kinds: FieldValue.delete(),
    },
    { merge: true },
  );
}
