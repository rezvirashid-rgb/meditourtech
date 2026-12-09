'use client';
import { useParams } from 'next/navigation';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function CmsPage() {
  const { slug } = useParams<{ slug: string }>();
  const p = useApi<{ title: string; body: string; updatedAt: string }>(`/cms/pages/${slug}`);
  return (
    <>
      <PublicNav />
      <article className="mx-auto max-w-3xl px-4 py-10">
        {p.loading && <Loading />}
        <Alert tone="error">{p.error}</Alert>
        {p.data && (
          <>
            <h1 className="text-3xl font-semibold text-navy">{p.data.title}</h1>
            <div className="mt-6 space-y-4 whitespace-pre-line text-sm leading-relaxed text-charcoal">{p.data.body}</div>
          </>
        )}
      </article>
      <Footer />
    </>
  );
}
