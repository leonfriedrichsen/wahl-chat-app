'use client';

import { TopicDot } from '@/components/daily/topic-chip';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Link } from '@/i18n/navigation';
import type { FeedKind } from '@/lib/daily/filter';
import { topicKey } from '@/lib/daily/topics';
import {
  DOSSIER_KINDS,
  DOSSIER_PARLIAMENTS,
  DOSSIER_TOPICS_NOTE_MAX,
  DOSSIER_TOPIC_KEYS,
} from '@/lib/dossier/subscription';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import {
  CheckIcon,
  type LucideIcon,
  MessageCircleIcon,
  VoteIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId } from 'react';

// The feed filter's pill, drawn with the app's tokens: the dossier pages do
// not carry the feed's theme variables.
const CHIP =
  'inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
const CHIP_ON = 'bg-foreground text-background';
const CHIP_OFF = 'bg-muted hover:bg-border';

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

/** A labelled row of chips, like a section of the feed's filter panel. */
export function PickerGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2.5">
      <span id={id} className="text-[13px] font-semibold text-muted-foreground">
        {label}
      </span>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1.5">
        {children}
      </div>
    </div>
  );
}

/** The topics as the feed's filter shows them: "Alle Themen" first, then
 * each topic with its colour dot and one-word label, so a chosen topic reads
 * the same here as on the cards it selects. No topic means all of them. */
export function TopicPicker({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (topics: string[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('topics');
  const tFeed = useTranslations('feed');
  const all = value.length === 0;
  return (
    <PickerGroup label={tFeed('topics')}>
      <button
        type="button"
        aria-pressed={all}
        disabled={disabled}
        onClick={() => onChange([])}
        className={cn(CHIP, all ? CHIP_ON : CHIP_OFF)}
      >
        {tFeed('allTopics')}
        {all && <CheckIcon className="size-3.5" aria-hidden />}
      </button>
      {DOSSIER_TOPIC_KEYS.map((topic) => {
        const active = value.includes(topic);
        return (
          <button
            key={topic}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(toggle(value, topic))}
            className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
          >
            <TopicDot topic={topic} />
            {t(`${topicKey(topic)}.short`)}
          </button>
        );
      })}
    </PickerGroup>
  );
}

const KIND_ICONS: Record<FeedKind, LucideIcon> = {
  debate: MessageCircleIcon,
  vote: VoteIcon,
};

/** Debates, votes or both, as in the feed's filter. The last one cannot be
 * switched off, or the dossier would be empty by choice. */
export function KindPicker({
  value,
  onChange,
  disabled,
}: {
  value: FeedKind[];
  onChange: (kinds: FeedKind[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('feed');
  return (
    <PickerGroup label={t('contents')}>
      {DOSSIER_KINDS.map((kind) => {
        const Icon = KIND_ICONS[kind];
        const active = value.includes(kind);
        const last = active && value.length === 1;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => {
              if (!last) {
                onChange(
                  DOSSIER_KINDS.filter(
                    (k) => (k === kind) !== value.includes(k),
                  ),
                );
              }
            }}
            className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
          >
            <Icon className="size-4" aria-hidden />
            {t(`kinds.${kind}`)}
            {active && <CheckIcon className="size-3.5" aria-hidden />}
          </button>
        );
      })}
    </PickerGroup>
  );
}

/** What else the reader would want to read about, beside the chips. It
 * tells us which topics the chips are missing; it does not change what the
 * dossier shows. */
export function TopicsNote({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (note: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Worüber würdest du sonst noch gerne informiert werden?
      </label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={DOSSIER_TOPICS_NOTE_MAX}
        disabled={disabled}
        rows={2}
        placeholder="Ein Thema, das hier fehlt, oder eine Frage, die dich beschäftigt"
        className="min-h-[64px] resize-none"
      />
      <p className="text-xs text-muted-foreground">
        Freiwillig. Hilft uns zu sehen, welche Themen wir noch nicht abdecken.
      </p>
    </div>
  );
}

export function ParliamentPicker({
  value,
  onChange,
  disabled,
}: {
  value: DigestParliamentId[];
  onChange: (parliaments: DigestParliamentId[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {DOSSIER_PARLIAMENTS.map((parliament) => {
        const active = value.includes(parliament.id);
        return (
          <button
            key={parliament.id}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(toggle(value, parliament.id))}
            className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
          >
            {active && <CheckIcon className="size-3.5" aria-hidden />}
            {parliament.label}
          </button>
        );
      })}
    </div>
  );
}

/** The explicit consent topic interests need: they can reveal a political
 * opinion (GDPR Art. 9), so it is never ticked for the reader. */
export function TopicsConsent({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 rounded-lg bg-muted p-3">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(state) => onChange(state === true)}
        disabled={disabled}
        className="mt-0.5"
      />
      <label htmlFor={id} className="text-xs leading-relaxed">
        Ich willige ein, dass wahl.chat meine gewählten Themen speichert, um mir
        dazu passende Inhalte aus dem Parlament zu zeigen, und meinen
        freiwilligen Freitext, um zu erfahren, welche Themen noch fehlen. Beides
        kann Rückschlüsse auf politische Ansichten zulassen. Es bleibt bei
        wahl.chat und geht nicht an unseren E-Mail-Dienstleister. Ich kann die
        Einwilligung jederzeit in den Einstellungen widerrufen. Mehr in der{' '}
        <Link href="/datenschutz" target="_blank" className="underline">
          Datenschutzerklärung
        </Link>
        .
      </label>
    </div>
  );
}
