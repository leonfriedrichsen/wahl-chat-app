import DossierSettings from '@/components/dossier/dossier-settings';
import { resolveLocale } from '@/lib/seo';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'dossier.settings' });
  return { title: t('metaTitle'), robots: 'noindex' };
}

function DossierSettingsPage() {
  return <DossierSettings />;
}

export default DossierSettingsPage;
