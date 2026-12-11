'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Award, BedDouble, CheckCircle2, Clock, Languages, MapPin } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Badge, Card, LinkButton, Loading } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { countryName, type HospitalCard } from '@/lib/types';

type Pkg = { id: string; name: string; priceMinMinor: number; priceMaxMinor: number; currency: string; lengthOfStayDays: number; inclusions: string[]; exclusions: string[]; treatment: { slug: string; name: string; specialty: string } };

export default function HospitalPage() {
  const { slug } = useParams<{ slug: string }>();
  const h = useApi<HospitalCard & { packages: Pkg[] }>(`/hospitals/${slug}`);
  if (!h.data) return <><PublicNav /><Loading /></>;
  const x = h.data;
  return (
    <>
      <PublicNav />
      <div className="bg-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <div className="text-sm text-turquoise">{countryName(x.country)}</div>
          <h1 className="text-3xl font-semibold">{x.org.name}</h1>
          <div className="mt-3 flex flex-wrap gap-4 text-sm text-white/75">
            <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{x.city}</span>
            {x.beds && <span className="flex items-center gap-1"><BedDouble className="h-4 w-4" />{x.beds} beds</span>}
            {x.rating > 0 && <span className="flex items-center gap-1"><Clock className="h-4 w-4" />Typical reply in {x.responseHours} hours</span>}
            {x.languages.length > 0 && <span className="flex items-center gap-1"><Languages className="h-4 w-4" />{x.languages.join(', ')}</span>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">{x.accreditations.map((a) => <span key={a} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs"><Award className="h-3 w-3" />{a}</span>)}</div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="About"><p className="text-sm leading-relaxed">{x.description}</p></Card>
          <Card title="Treatment packages">
            <div className="space-y-3">
              {x.packages.map((p) => (
                <div key={p.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/treatments/${p.treatment.slug}`} className="font-medium text-navy hover:text-teal">{p.name}</Link>
                      <div className="text-xs text-muted">{p.treatment.specialty} {p.lengthOfStayDays > 0 && ` · about ${p.lengthOfStayDays} days`}</div>
                    </div>
                    <div className="text-right text-sm font-semibold text-navy">{money(p.priceMinMinor, p.currency)}{p.priceMaxMinor > p.priceMinMinor && ` – ${money(p.priceMaxMinor, p.currency)}`}</div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">{p.inclusions.map((i) => <Badge key={i} tone="success">{i}</Badge>)}</div>
                  {p.exclusions.length > 0 && <div className="mt-2 text-xs text-muted">Not included: {p.exclusions.join(', ')}</div>}
                </div>
              ))}
            </div>
          </Card>
          {x.departments.length > 0 && (
          <Card title="Departments">
            <div className="grid gap-2 sm:grid-cols-2">
              {x.departments.map((d) => <div key={d.id} className="rounded-xl bg-soft p-3 text-sm"><div className="font-medium">{d.name}</div>{d.headDoctor && <div className="text-xs text-muted">Head: {d.headDoctor}</div>}</div>)}
            </div>
          </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Request a quotation">
            <p className="text-sm text-muted">Open a treatment-abroad case. Our case managers help you collect documents and ask several hospitals to quote, so you can compare.</p>
            <div className="mt-4"><LinkButton href={`/app/cases/new?hospital=${x.id}`}>Start a case</LinkButton></div>
          </Card>
          {x.intlServices.length > 0 && (
          <Card title="International patient services">
            <ul className="space-y-2 text-sm">{x.intlServices.map((s) => <li key={s} className="flex items-center gap-2 capitalize"><CheckCircle2 className="h-4 w-4 text-success" />{s.replace(/_/g, ' ')}</li>)}</ul>
          </Card>
          )}
        </div>
      </div>
      <Footer />
    </>
  );
}
