'use client';

import { useAnonymousAuth } from '@/components/anonymous-auth';
import {
  ResponsiveDialogDescription,
  ResponsiveDialogTitle,
} from '@/components/chat/responsive-drawer-dialog';
import { Button } from '@/components/ui/button';
import type { FeedKind } from '@/lib/daily/filter';
import {
  CHOOSE_PARLIAMENTS,
  DEFAULT_DOSSIER_PARLIAMENTS,
  needsTopicsConsent,
  normalizeDossierNote,
  parseDossierKinds,
} from '@/lib/dossier/subscription';
import { startDossier } from '@/lib/dossier/subscription-actions';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { getAuth } from 'firebase/auth';
import { ChevronLeftIcon, MailCheckIcon, MailIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { useDossierErrors } from './dossier-client';
import {
  KindPicker,
  ParliamentPicker,
  TopicPicker,
  TopicsConsent,
  TopicsNote,
} from './dossier-pickers';

type Step = 'parliaments' | 'topics' | 'email' | 'sent';

const STEPS: Step[] = CHOOSE_PARLIAMENTS
  ? ['parliaments', 'topics', 'email']
  : ['topics', 'email'];

/**
 * One onboarding step: progress, title, content, then the buttons.
 * "Zurück" sits next to "Weiter", so the way on is always where the thumb
 * already is.
 */
function StepLayout({
  step,
  title,
  description,
  children,
  primary,
  onBack,
}: {
  step: Step;
  title: string;
  description: ReactNode;
  children?: ReactNode;
  primary: ReactNode;
  onBack?: () => void;
}) {
  const t = useTranslations('dossier.onboarding');
  const index = STEPS.indexOf(step);
  return (
    <div className="flex flex-col gap-6 p-4 md:p-0">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div aria-hidden className="flex flex-1 gap-1.5">
            {STEPS.map((s, i) => (
              <span
                key={s}
                className={cn(
                  'h-1 flex-1 rounded-full',
                  i <= index ? 'bg-foreground' : 'bg-muted',
                )}
              />
            ))}
          </div>
          <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
            <span aria-hidden>
              {index + 1}/{STEPS.length}
            </span>
            <span className="sr-only">
              {t('step', { current: index + 1, total: STEPS.length })}
            </span>
          </span>
        </div>
        <ResponsiveDialogTitle className="text-left text-2xl font-extrabold leading-tight tracking-tight">
          {title}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="text-left text-[15px] leading-snug text-muted-foreground">
          {description}
        </ResponsiveDialogDescription>
      </div>
      {children}
      <div className="flex gap-2">
        {onBack && (
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4"
            onClick={onBack}
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
            {t('back')}
          </Button>
        )}
        <div className="flex-1">{primary}</div>
      </div>
    </div>
  );
}

/**
 * Sets up the dossier for a signed-in reader: which parliaments, which
 * topics (with their own consent), then the double opt-in for the email.
 * Renders inside a ResponsiveDialog it does not own.
 */
function DossierOnboarding({ onDone }: { onDone: () => void }) {
  const { user, refreshUser } = useAnonymousAuth();
  const t = useTranslations('dossier');
  const errors = useDossierErrors();
  const [step, setStep] = useState<Step>(STEPS[0]);
  const [parliaments, setParliaments] = useState<DigestParliamentId[]>(
    DEFAULT_DOSSIER_PARLIAMENTS,
  );
  const [topics, setTopics] = useState<string[]>(user?.dossier_topics ?? []);
  const [note, setNote] = useState(user?.dossier_topics_note ?? '');
  const [kinds, setKinds] = useState<FeedKind[]>(() =>
    parseDossierKinds(user?.dossier_kinds),
  );
  const [topicsConsent, setTopicsConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const consentNeeded = needsTopicsConsent(topics, note);

  // Topics are stored only with the confirm mail, never on „Weiter": a reader
  // who stops before „Link senden" must leave no Art. 9 data behind.
  const sendConfirmMail = async () => {
    setBusy(true);
    try {
      const idToken = await getAuth().currentUser?.getIdToken();
      if (!idToken) {
        errors.toast({ ok: false, error: 'unauthenticated' });
        return;
      }
      const result = await startDossier(idToken, {
        parliaments,
        topics,
        note: normalizeDossierNote(note),
        kinds,
        consentGiven: consentNeeded && topicsConsent,
      });
      if (!result.ok) {
        if (result.error === 'consent_required') {
          toast.error(t('onboarding.topicsSaveFailed'));
          setStep('topics');
        } else {
          errors.toast({ ok: false, error: result.error });
        }
        return;
      }
      if (!result.topicsSaved) {
        toast.error(t('onboarding.topicsSaveFailed'));
      }
      await refreshUser();
      if (result.status === 'pending') {
        setStep('sent');
      } else {
        toast.success(t('onboarding.selectionSaved'));
        onDone();
      }
    } catch (error) {
      console.error('Could not start the dossier', error);
      errors.toast({ ok: false, error: 'send_failed' });
    } finally {
      setBusy(false);
    }
  };

  const primaryClass = 'h-11 w-full text-[15px] font-semibold';

  if (step === 'parliaments') {
    return (
      <StepLayout
        step={step}
        title={t('onboarding.parliaments.title')}
        description={t('onboarding.parliaments.description')}
        primary={
          <Button
            type="button"
            className={primaryClass}
            disabled={parliaments.length === 0}
            onClick={() => setStep('topics')}
          >
            {t('onboarding.next')}
          </Button>
        }
      >
        <ParliamentPicker value={parliaments} onChange={setParliaments} />
      </StepLayout>
    );
  }

  if (step === 'topics') {
    return (
      <StepLayout
        step={step}
        title={t('onboarding.topics.title')}
        description={
          CHOOSE_PARLIAMENTS
            ? t('onboarding.topics.descriptionChoose')
            : `${t('onboarding.topics.descriptionBundestag')} ${t('landtageNote')}`
        }
        onBack={CHOOSE_PARLIAMENTS ? () => setStep('parliaments') : undefined}
        primary={
          <Button
            type="button"
            className={primaryClass}
            disabled={consentNeeded && !topicsConsent}
            onClick={() => setStep('email')}
          >
            {t('onboarding.next')}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <TopicPicker value={topics} onChange={setTopics} disabled={busy} />
          <KindPicker value={kinds} onChange={setKinds} disabled={busy} />
          <TopicsNote value={note} onChange={setNote} disabled={busy} />
          {consentNeeded && (
            <TopicsConsent
              checked={topicsConsent}
              onChange={setTopicsConsent}
              disabled={busy}
            />
          )}
        </div>
      </StepLayout>
    );
  }

  if (step === 'email') {
    return (
      <StepLayout
        step={step}
        title={t('onboarding.email.title')}
        description={t('onboarding.email.description')}
        onBack={() => setStep('topics')}
        primary={
          <Button
            type="button"
            className={primaryClass}
            disabled={busy}
            onClick={sendConfirmMail}
          >
            {t('onboarding.email.send')}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
            <MailIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <span className="min-w-0 truncate text-[15px] font-semibold">
              {user?.email}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {/* Legal review: email consent text; see EMAIL_CONSENT_VERSION. */}
            {t('onboarding.email.consent')}
          </p>
        </div>
      </StepLayout>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 p-4 pt-6 text-center md:p-0 md:pt-4">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted">
        <MailCheckIcon className="size-7" aria-hidden />
      </span>
      <div className="flex flex-col gap-2">
        <ResponsiveDialogTitle className="text-center text-2xl font-extrabold tracking-tight">
          {t('onboarding.sent.title')}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className="text-center text-[15px] leading-snug text-muted-foreground">
          {t.rich('onboarding.sent.description', {
            email: user?.email ?? '',
            address: (chunks) => (
              <span className="break-all font-semibold text-foreground">
                {chunks}
              </span>
            ),
          })}
        </ResponsiveDialogDescription>
      </div>
      <div className="flex w-full flex-col gap-2 pt-2">
        <Button type="button" className={primaryClass} onClick={onDone}>
          {t('onboarding.sent.done')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full text-muted-foreground"
          disabled={busy}
          onClick={sendConfirmMail}
        >
          {t('onboarding.sent.resend')}
        </Button>
      </div>
    </div>
  );
}

export default DossierOnboarding;
