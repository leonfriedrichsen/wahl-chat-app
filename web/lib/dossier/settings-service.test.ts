import { describe, expect, it } from 'bun:test';
import { planSettingsSave } from './settings-service';
import { DOSSIER_TOPIC_KEYS, TOPICS_CONSENT_VERSION } from './subscription';
import type { StoredSubscription } from './subscription-service';

const NOW = new Date('2026-12-05T10:00:00Z');
const TOPIC = DOSSIER_TOPIC_KEYS[0];

const active: StoredSubscription = {
  status: 'active',
  email: 'max@example.org',
  parliaments: ['bundestag'],
  confirm_token_hash: null,
  confirm_expires_at: null,
  requested_at: NOW,
  confirmed_at: NOW,
  consent_text_version: 'v1',
};

const topicsInput = (topics: string[], consentGiven = false) => ({
  topics,
  note: null,
  kinds: ['debate', 'vote'],
  consentGiven,
});

describe('planSettingsSave', () => {
  it('plans parliaments and topics together', () => {
    expect(
      planSettingsSave(
        { parliaments: ['bundestag'], topics: topicsInput([TOPIC], true) },
        { subscription: active, topicsConsent: null },
        NOW,
      ),
    ).toEqual({
      ok: true,
      parliaments: ['bundestag'],
      topics: {
        topics: [TOPIC],
        note: null,
        kinds: ['debate', 'vote'],
        consent: { at: NOW, version: TOPICS_CONSENT_VERSION },
      },
    });
  });

  it('leaves out what was not changed', () => {
    expect(
      planSettingsSave(
        { parliaments: ['bundestag'] },
        { subscription: active, topicsConsent: null },
        NOW,
      ),
    ).toEqual({ ok: true, parliaments: ['bundestag'], topics: null });
  });

  it('refuses the whole save when the topics are refused', () => {
    expect(
      planSettingsSave(
        { parliaments: ['bundestag'], topics: topicsInput([TOPIC]) },
        { subscription: active, topicsConsent: null },
        NOW,
      ),
    ).toEqual({ ok: false, error: 'consent_required' });
  });

  it('refuses the whole save when the parliaments are refused', () => {
    expect(
      planSettingsSave(
        { parliaments: ['landtag_xx'], topics: topicsInput([]) },
        {
          subscription: active,
          topicsConsent: { version: TOPICS_CONSENT_VERSION },
        },
        NOW,
      ),
    ).toEqual({ ok: false, error: 'invalid' });
  });

  it('refuses without a dossier', () => {
    for (const subscription of [
      null,
      { ...active, status: 'unsubscribed' as const },
    ]) {
      expect(
        planSettingsSave(
          { parliaments: ['bundestag'] },
          { subscription, topicsConsent: null },
          NOW,
        ),
      ).toEqual({ ok: false, error: 'not_subscribed' });
    }
  });
});
