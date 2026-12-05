'use client';

import { TopicDot } from '@/components/daily/topic-chip';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Link } from '@/i18n/navigation';
import { topicKey } from '@/lib/daily/topics';
import {
  DOSSIER_PARLIAMENTS,
  DOSSIER_TOPICS_NOTE_MAX,
  DOSSIER_TOPIC_KEYS,
} from '@/lib/dossier/subscription';
import type { DigestParliamentId } from '@/lib/firebase/firebase.types';
import { cn } from '@/lib/utils';
import { CheckIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';

const CHIP =
  'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
const CHIP_ON = 'border-foreground bg-foreground text-background';
const CHIP_OFF = 'border-border bg-background hover:bg-muted';

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

/** Each topic as the feed's filter shows it, colour dot and one-word label,
 * so a chosen topic reads the same here as on the cards it selects. */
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
  return (
    <div className="flex flex-wrap gap-2">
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
    </div>
  );
}

/** What else the reader would want to read about, beside the chips or
 * instead of them. It tells us which topics the chips are missing; it does
 * not change what the dossier shows. */
export function TopicsNote({
  value,
  onChange,
  topicsChosen,
  disabled,
}: {
  value: string;
  onChange: (note: string) => void;
  /** Without a topic the dossier covers them all; the reader is told so
   * while they rely on the note alone. */
  topicsChosen: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const noteOnly = !topicsChosen && value.trim().length > 0;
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
        {noteOnly
          ? 'Ohne gewähltes Thema zeigt dir dein Dossier vorerst alle Debatten und Abstimmungen. Deinen Text lesen wir, um zu sehen, welche Themen wir noch nicht abdecken.'
          : 'Hilft uns zu sehen, welche Themen wir noch nicht abdecken.'}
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
