import ConfirmDossier from '@/components/dossier/confirm-dossier';
import { resolveLocale } from '@/lib/seo';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'dossier.confirm' });
  return { title: t('title'), robots: 'noindex' };
}

async function ConfirmDossierPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return <ConfirmDossier token={typeof token === 'string' ? token : ''} />;
}

export default ConfirmDossierPage;
