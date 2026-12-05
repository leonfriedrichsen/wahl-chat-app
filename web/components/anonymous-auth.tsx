'use client';

import {
  auth,
  getUser,
  updateUser as updateUserFirebase,
} from '@/lib/firebase/firebase';
import {
  type UserInfo,
  type UserMetadata,
  signInAnonymously,
} from 'firebase/auth';
import type { Timestamp } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';

export type WahlChatUser = {
  survey_status?: {
    // where closed just means that the user clicked on the close button on the top right corner of the banner
    state: 'opened' | 'closed';
    timestamp: Date | Timestamp;
  } | null;
  newsletter_allowed?: boolean;
  clicked_away_login_reminder?: Date | Timestamp;
  keep_up_to_date_email?: string;
  // Interest in the upcoming personalised daily newsletter. Topic interests are
  // deliberately not stored alongside it: together with an email address they
  // come close to political-opinion data (GDPR Art. 9).
  daily_digest_waitlist?: {
    email: string;
    region: string;
    joined_at: Date | Timestamp;
  };
  /** Set by the dossier sign-up before the dossier had an onboarding;
   * these readers are offered it once. The product was called "briefing"
   * then, and these two fields keep that name: they are already stored on
   * the waitlist readers' docs. */
  briefings_waitlist?: boolean;
  briefings_waitlist_at?: Date | Timestamp;
  dossiers_onboarding_dismissed_at?: Date | Timestamp;
  /** Topics for the dossier, with the explicit Art. 9 consent they were
   * given under. The address lives elsewhere (`dossier_subscriptions`). */
  dossier_topics?: string[];
  /** Free text: what else the reader would want to read about. Covered by
   * the same consent as the topics, and deleted with them. */
  dossier_topics_note?: string;
  /** Debates, votes or both. Not under the topics consent, so withdrawing
   * it leaves them. Read through `parseDossierKinds`. */
  dossier_kinds?: string[];
  dossier_topics_consent?: {
    at: Date | Timestamp;
    version: string;
  };
  // Opt-in to storing the reader's opinions on feed items (GDPR Art. 9).
  // Set and removed only by the web server, see `api/feed-opinions`.
  feed_opinion_consent?: {
    version: number;
    given_at: Date | Timestamp;
  };
};

export type SerializableFirebaseUser = UserInfo & {
  uid: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  providerData: UserInfo[];
  metadata: UserMetadata;
};

export type FullUser = SerializableFirebaseUser & WahlChatUser;

type AnonymousAuthContextType = {
  user: FullUser | null;
  loading: boolean;
  updateUser: (data: Partial<WahlChatUser>) => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AnonymousAuthContext = createContext<AnonymousAuthContextType>({
  user: null,
  loading: true,
  updateUser: async () => {},
  refreshUser: async () => {},
});

export const useAnonymousAuth = () => {
  return useContext(AnonymousAuthContext);
};

export function AnonymousAuthProvider({
  children,
  user: initialUser,
}: {
  children: React.ReactNode;
  user: FullUser | null;
}) {
  const t = useTranslations('errors');
  const [user, setUser] = useState<FullUser | null>(initialUser);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    auth.onAuthStateChanged(async (user) => {
      if (user) {
        setUser(user);

        fetchUser(user.uid);
      } else {
        createSession();
      }
    });
  }, []);

  async function fetchUser(uid: string) {
    const user = await getUser(uid);
    setUser((currUser) => {
      if (!currUser) {
        return null;
      }

      return {
        ...currUser,
        ...user,
      };
    });
    setLoading(false);
  }

  async function updateUser(data: Partial<WahlChatUser>) {
    if (!user?.uid) return;

    await updateUserFirebase(user?.uid, data);
    await fetchUser(user?.uid);
  }

  async function refreshUser() {
    setLoading(true);

    const user = auth.currentUser;

    setUser((currUser) =>
      currUser
        ? {
            ...currUser,
            ...user,
          }
        : null,
    );

    if (user) await fetchUser(user.uid);
  }

  async function createSession() {
    try {
      await signInAnonymously(auth);
    } catch (error) {
      console.error(error);

      toast.error(t('reloadPage'));
    }
  }

  return (
    <AnonymousAuthContext.Provider
      value={{ user, updateUser, loading, refreshUser }}
    >
      {children}
    </AnonymousAuthContext.Provider>
  );
}
