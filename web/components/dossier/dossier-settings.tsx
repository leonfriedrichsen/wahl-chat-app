'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import LoginButton from '@/components/auth/login-button';
import {
  ResponsiveDialog,
  ResponsiveDialogScrollContent,
} from '@/components/chat/responsive-drawer-dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  CHOOSE_PARLIAMENTS,
  type DossierSubscription,
  LANDTAGE_NOTE,
  consentCoversNote,
  hasDossierInterest,
  isDossierSubscribed,
  normalizeDossierNote,
} from '@/lib/dossier/subscription';
import {
  setDossierPaused,
  startDossierSubscription,
  unsubscribeDossier,
  updateDossierParliaments,
} from '@/lib/dossier/subscription-actions';
import {
  deleteDossierTopics,
  saveDossierTopics,
} from '@/lib/firebase/firebase';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { toastDossierError, withIdToken } from './dossier-client';
import DossierOnboarding from './dossier-onboarding';
import {
  ParliamentPicker,
  TopicPicker,
  TopicsConsent,
  TopicsNote,
} from './dossier-pickers';
import { useDossierSubscription } from './use-dossier-subscription';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold">{title}</h2>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}

const STATUS_TEXT: Record<
  Exclude<DossierSubscription['status'], 'unsubscribed'>,
  (email: string | null) => ReactNode
> = {
  pending: (email) => (
    <>
      Bitte bestätige deine E-Mail-Adresse. Wir haben dir einen Link an{' '}
      <strong>{email}</strong> geschickt.
    </>
  ),
  active: (email) => (
    <>
      Du bekommst nach jeder Sitzungswoche eine E-Mail an{' '}
      <strong>{email}</strong>.
    </>
  ),
  paused: (email) => (
    <>
      Pausiert. Wir schicken vorerst nichts an <strong>{email}</strong>.
    </>
  ),
};

function sameSet<T>(a: T[], b: T[]): boolean {
  return a.length === b.length && a.every((v) => b.includes(v));
}

function EmailSection({
  subscription,
}: {
  subscription: DossierSubscription;
}) {
  const { refreshUser } = useAnonymousAuth();
  const [busy, setBusy] = useState(false);

  if (subscription.status === 'unsubscribed') {
    return null;
  }

  // Status changes apply at once: they are actions, not edits to a form.
  const run = async (
    action: (idToken: string) => ReturnType<typeof unsubscribeDossier>,
    success: string,
  ) => {
    setBusy(true);
    const result = await withIdToken(action);
    setBusy(false);
    if (result.ok) {
      toast.success(success);
    } else {
      toastDossierError(result);
    }
  };

  return (
    <Section
      title="E-Mail"
      description={STATUS_TEXT[subscription.status](subscription.email)}
    >
      <div className="flex flex-wrap gap-2">
        {subscription.status === 'pending' && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(
                (idToken) =>
                  startDossierSubscription(idToken, subscription.parliaments),
                'Wir haben dir die E-Mail noch einmal geschickt.',
              )
            }
          >
            E-Mail erneut senden
          </Button>
        )}
        {subscription.status === 'active' && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(
                (idToken) => setDossierPaused(idToken, true),
                'Dein Dossier ist pausiert.',
              )
            }
          >
            Pausieren
          </Button>
        )}
        {subscription.status === 'paused' && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(
                (idToken) => setDossierPaused(idToken, false),
                'Dein Dossier läuft wieder.',
              )
            }
          >
            Fortsetzen
          </Button>
        )}
        {/* Asked first: it deletes the address and the topics, which no
            button brings back. */}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" disabled={busy}>
              Abmelden
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Vom Dossier abmelden?</AlertDialogTitle>
              <AlertDialogDescription>
                Wir löschen deine E-Mail-Adresse aus dem Verteiler und deine
                gewählten Themen. Wenn du das Dossier später wieder möchtest,
                richtest du es neu ein.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  await run(
                    unsubscribeDossier,
                    'Du bist abgemeldet. Deine Adresse und Themen sind gelöscht.',
                  );
                  // The server deleted the topics; the page must not keep
                  // showing them.
                  await refreshUser();
                }}
              >
                Abmelden
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Section>
  );
}

/**
 * Parliaments and topics, edited together and saved with one button. The
 * pickers follow the stored values until the reader changes something; the
 * save bar only appears then. Withdrawing the topic consent stays a separate,
 * immediate action, since it deletes data rather than editing it; it sits in
 * the explanation, where it cannot be mistaken for one more topic.
 */
function PreferencesForm({
  subscription,
}: {
  subscription: DossierSubscription;
}) {
  const { user, refreshUser } = useAnonymousAuth();
  const savedParliaments = subscription.parliaments;
  const savedTopics = user?.dossier_topics ?? [];
  const savedNote = user?.dossier_topics_note ?? null;
  const hasConsent = !!user?.dossier_topics_consent;

  // Null while unedited, so the pickers follow the stored values.
  const [parliamentsDraft, setParliamentsDraft] = useState<
    DigestParliamentId[] | null
  >(null);
  const [topicsDraft, setTopicsDraft] = useState<string[] | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const parliaments = parliamentsDraft ?? savedParliaments;
  const topics = topicsDraft ?? savedTopics;
  const parliamentsChanged = !sameSet(parliaments, savedParliaments);
  const topicsChanged = !sameSet(topics, savedTopics);
  const note = noteDraft ?? savedNote ?? '';
  const normalizedNote = normalizeDossierNote(note);
  const noteChanged = normalizedNote !== savedNote;
  const dirty = parliamentsChanged || topicsChanged || noteChanged;
  // Topics are stored only under a consent; it is asked again whenever none
  // is stored (after it was withdrawn). A note needs a consent whose text
  // named it; clearing one needs no consent at all.
  const needsConsent =
    (topicsChanged && !hasConsent) ||
    (noteChanged &&
      normalizedNote !== null &&
      !consentCoversNote(user?.dossier_topics_consent));
  const canSave =
    dirty &&
    !busy &&
    parliaments.length > 0 &&
    hasDossierInterest(topics, note) &&
    (!needsConsent || consent);

  const reset = () => {
    setParliamentsDraft(null);
    setTopicsDraft(null);
    setNoteDraft(null);
    setConsent(false);
  };

  const save = async () => {
    if (!user) {
      return;
    }
    setBusy(true);
    try {
      if (parliamentsChanged) {
        const result = await withIdToken((idToken) =>
          updateDossierParliaments(idToken, parliaments),
        );
        if (!result.ok) {
          toastDossierError(result);
          return;
        }
      }
      if (topicsChanged || noteChanged) {
        await saveDossierTopics(user.uid, {
          topics,
          note: normalizedNote,
          consentGiven: needsConsent && consent,
        });
        await refreshUser();
      }
      reset();
      toast.success('Deine Änderungen sind gespeichert.');
    } catch (error) {
      console.error('Could not save dossier settings', error);
      toast.error('Das hat nicht geklappt. Bitte versuche es noch einmal.');
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (!user) {
      return;
    }
    setBusy(true);
    try {
      await deleteDossierTopics(user.uid);
      await refreshUser();
      reset();
      toast.success(
        'Deine Themen sind gelöscht. Die E-Mails bekommst du weiter.',
      );
    } catch (error) {
      console.error('Could not delete dossier topics', error);
      toast.error('Das hat nicht geklappt. Bitte versuche es noch einmal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Section
        title="Parlamente"
        description={
          CHOOSE_PARLIAMENTS
            ? 'Nach den Sitzungswochen dieser Parlamente bekommst du eine E-Mail.'
            : `Bundestag. ${LANDTAGE_NOTE}`
        }
      >
        {CHOOSE_PARLIAMENTS && (
          <ParliamentPicker
            value={parliaments}
            onChange={setParliamentsDraft}
            disabled={busy}
          />
        )}
      </Section>

      <Section
        title="Themen"
        description={
          <>
            Dein Dossier zeigt Debatten und Abstimmungen zu diesen Themen. Sie
            bleiben bei wahl.chat und stehen nie in einer E-Mail.
            {hasConsent && (
              <>
                {' '}
                Du kannst deine Themen jederzeit{' '}
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-foreground disabled:opacity-50"
                  disabled={busy}
                  onClick={withdraw}
                >
                  löschen
                </button>
                , damit nimmst du auch deine Einwilligung zurück. Beim Abmelden
                werden sie ebenfalls gelöscht.
              </>
            )}
          </>
        }
      >
        {/* Deleting the topics leaves the subscription running, so the
            reader is told the emails continue and what to do about it. */}
        {!hasDossierInterest(savedTopics, savedNote) && (
          <p className="rounded-lg border border-border p-3 text-sm">
            Du hast keine Themen gespeichert, die E-Mails nach Sitzungswochen
            bekommst du aber weiter. Wähle neue Themen, beschreib, was dich
            interessiert, oder melde dich oben ab, wenn du keine E-Mails mehr
            möchtest.
          </p>
        )}
        <TopicPicker value={topics} onChange={setTopicsDraft} disabled={busy} />
        <TopicsNote
          value={note}
          onChange={setNoteDraft}
          topicsChosen={topics.length > 0}
          disabled={busy}
        />
        {needsConsent && (
          <TopicsConsent
            checked={consent}
            onChange={setConsent}
            disabled={busy}
          />
        )}
      </Section>

      {dirty && (
        <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-border bg-background px-4 py-3 md:mx-0 md:px-0">
          <span className="mr-auto text-sm text-muted-foreground">
            Ungespeicherte Änderungen
          </span>
          <Button type="button" variant="ghost" disabled={busy} onClick={reset}>
            Verwerfen
          </Button>
          <Button type="button" disabled={!canSave} onClick={save}>
            Speichern
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * Before the dossier is set up there is nothing to manage: the page offers
 * the onboarding, which asks for parliaments, topics and consent in order.
 * Topics a reader stored before unsubscribing stay deletable here.
 */
function NotSetUp({ onStart }: { onStart: () => void }) {
  const { user, refreshUser } = useAnonymousAuth();
  const [busy, setBusy] = useState(false);

  const deleteLeftoverTopics = async () => {
    if (!user) {
      return;
    }
    setBusy(true);
    try {
      await deleteDossierTopics(user.uid);
      await refreshUser();
      toast.success('Deine Themen sind gelöscht.');
    } catch (error) {
      console.error('Could not delete dossier topics', error);
      toast.error('Das hat nicht geklappt. Bitte versuche es noch einmal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border p-5">
      <p className="text-[15px] leading-snug">
        Du hast noch kein Dossier eingerichtet. Wähle Parlamente und Themen,
        dann bekommst du nach jeder Sitzungswoche eine kurze E-Mail.
      </p>
      <Button type="button" className="self-start" onClick={onStart}>
        Dossier einrichten
      </Button>
      {user?.dossier_topics_consent && (
        <p className="text-xs text-muted-foreground">
          Von einer früheren Einrichtung sind noch Themen gespeichert.{' '}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-xs"
            disabled={busy}
            onClick={deleteLeftoverTopics}
          >
            Themen löschen
          </Button>
        </p>
      )}
    </div>
  );
}

/** Everything a reader can change about their dossier, in one place. */
function DossierSettings() {
  const { user, loading } = useAnonymousAuth();
  const signedIn = !!user && !user.isAnonymous;
  const { subscription, loaded } = useDossierSubscription(
    signedIn ? user.uid : undefined,
  );
  const [onboarding, setOnboarding] = useState(false);

  if (loading && !user) {
    return null;
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-4 pt-8">
        <h1 className="text-2xl font-bold">Dossier</h1>
        <p className="text-muted-foreground">
          Melde dich an, um dein Dossier einzurichten oder zu ändern.
        </p>
        <LoginButton
          purpose="briefings"
          noUserChildren={<Button className="self-start">Anmelden</Button>}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pt-8">
      <h1 className="text-2xl font-bold">Dossier</h1>
      {loaded &&
        (subscription && isDossierSubscribed(subscription) ? (
          <>
            <EmailSection subscription={subscription} />
            <PreferencesForm subscription={subscription} />
          </>
        ) : (
          <NotSetUp onStart={() => setOnboarding(true)} />
        ))}

      <ResponsiveDialog open={onboarding} onOpenChange={setOnboarding}>
        <ResponsiveDialogScrollContent>
          <DossierOnboarding onDone={() => setOnboarding(false)} />
        </ResponsiveDialogScrollContent>
      </ResponsiveDialog>
    </div>
  );
}

export default DossierSettings;
