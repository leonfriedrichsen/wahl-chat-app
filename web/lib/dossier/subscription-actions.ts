'use server';

import { sendMailViaBrevo } from '@/lib/email/brevo';
import { verifyFirebaseIdToken } from '@/lib/firebase/auth-admin';
import { getAdminDb } from '@/lib/firebase/firebase-admin-app';
import {
  type DocumentData,
  FieldValue,
  Timestamp,
} from 'firebase-admin/firestore';
import { forgottenTopicsFields } from './forget-topics';
import { type SettingsChange, planSettingsSave } from './settings-service';
import {
  type Caller,
  type DossierResult,
  type StoredSubscription,
  type SubscriptionStore,
  confirmSubscription,
  setPaused,
  startSubscription,
  unsubscribe,
} from './subscription-service';
import {
  type StartWithTopicsResult,
  type TopicsError,
  type TopicsInput,
  type TopicsWrite,
  planTopicsWrite,
  startWithTopics,
} from './topics-service';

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
  update(uid, change) {
    const ref = getAdminDb().collection(COLLECTION).doc(uid);
    return getAdminDb().runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      const { next, value } = change(data ? fromFirestore(data) : null);
      if (next === null) {
        tx.delete(ref);
      } else if (next) {
        tx.set(ref, { ...next, updated_at: Timestamp.now() });
      }
      return value;
    });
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
  | { ok: false; error: TopicsError | 'not_subscribed' | 'unauthenticated' };

function storedConsentOf(data: DocumentData | undefined) {
  const stored = data?.dossier_topics_consent;
  return stored && typeof stored.version === 'string'
    ? { version: stored.version }
    : null;
}

/** The `users/{uid}` fields for a planned topics write, merged into the doc.
 * Only the server writes these fields (the Firestore rules refuse clients),
 * so a consent on the doc is proof the reader gave it: it is stamped here,
 * never sent by the client. */
function topicsFields({ topics, note, kinds, consent }: TopicsWrite) {
  return {
    dossier_topics: topics,
    dossier_kinds: kinds,
    dossier_topics_note: note ?? FieldValue.delete(),
    ...(consent && {
      dossier_topics_consent: {
        at: Timestamp.fromDate(consent.at),
        version: consent.version,
      },
    }),
  };
}

/** Writes the reader's topics, note and kinds. */
function writeTopics(
  uid: string,
  input: TopicsInput,
): Promise<{ ok: true } | { ok: false; error: TopicsError }> {
  const ref = getAdminDb().collection('users').doc(uid);
  // A transaction, so a withdrawal in another tab cannot slip in between
  // reading the consent and writing topics under it.
  return getAdminDb().runTransaction(async (tx) => {
    const plan = planTopicsWrite(
      input,
      { consent: storedConsentOf((await tx.get(ref)).data()) },
      new Date(),
    );
    if (!plan.ok) {
      return plan;
    }
    tx.set(ref, topicsFields(plan.write), { merge: true });
    return { ok: true } as const;
  });
}

export type SettingsResult = TopicsResult;

/** Saves the settings page: parliaments, topics, note and kinds of an
 * existing dossier, in one transaction, so a refused or failed part never
 * leaves the others half saved. Without a dossier there is nothing they would
 * serve: a new dossier stores its topics through `startDossier`, together
 * with the confirm mail. */
export async function saveDossierSettings(
  idToken: string,
  change: { parliaments?: string[]; topics?: TopicsInput },
): Promise<SettingsResult> {
  const caller = await callerFrom(idToken);
  if (!caller || caller.anonymous) {
    return { ok: false, error: 'unauthenticated' };
  }
  const db = getAdminDb();
  const subscriptionRef = db.collection(COLLECTION).doc(caller.uid);
  const userRef = db.collection('users').doc(caller.uid);
  // A transaction, so neither an unsubscribe nor a consent withdrawal in
  // another tab can slip in between the checks and the writes.
  return db.runTransaction(async (tx) => {
    const [subscription, user] = await tx.getAll(subscriptionRef, userRef);
    const stored = subscription.data();
    const plan = planSettingsSave(
      change satisfies SettingsChange,
      {
        subscription: stored ? fromFirestore(stored) : null,
        topicsConsent: storedConsentOf(user.data()),
      },
      new Date(),
    );
    if (!plan.ok) {
      return plan;
    }
    if (plan.parliaments) {
      tx.update(subscriptionRef, {
        parliaments: plan.parliaments,
        updated_at: Timestamp.now(),
      });
    }
    if (plan.topics) {
      tx.set(userRef, topicsFields(plan.topics), { merge: true });
    }
    return { ok: true } as const;
  });
}

/** The onboarding's „Link senden": starts the double opt-in and stores the
 * chosen topics only once the confirm mail went out. */
export async function startDossier(
  idToken: string,
  input: TopicsInput & { parliaments: string[] },
): Promise<StartWithTopicsResult> {
  const caller = await callerFrom(idToken);
  if (!caller || caller.anonymous) {
    return { ok: false, error: 'unauthenticated' };
  }
  const { parliaments, ...topics } = input;
  return startWithTopics(topics, {
    storedConsent: async () =>
      storedConsentOf(
        (await getAdminDb().collection('users').doc(caller.uid).get()).data(),
      ),
    start: () =>
      startSubscription(
        { caller, parliaments },
        {
          ...deps(),
          sendMail: sendMailViaBrevo,
          siteUrl: process.env.SITE_URL ?? 'https://wahl.chat',
        },
      ),
    saveTopics: () => writeTopics(caller.uid, topics),
    now: new Date(),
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

async function forgetTopics(uid: string): Promise<void> {
  await getAdminDb()
    .collection('users')
    .doc(uid)
    .set(forgottenTopicsFields(), { merge: true });
}
