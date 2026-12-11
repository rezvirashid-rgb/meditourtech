'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Award, Star } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Badge, Card, LinkButton, Loading } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { countryName } from '@/lib/types';

type T = {
  id: string;
  name: string;
  specialty: string;
  description: string;
  fxNote: string;
  packages: {
    id: string;
    name: string;
    priceMinMinor: number;
    priceMaxMinor: number;
    currency: string;
    lengthOfStayDays: number;
    inclusions: string[];
    indicativeBdtMinMinor: number;
    indicativeBdtMaxMinor: number;
    hospital: { id: string; slug: string; country: string; city: string; accreditations: string[]; rating: number; org: { name: string } };
  }[];
};

export default function TreatmentPage() {
  const { slug } = useParams<{ slug: string }>();
  const t = useApi<T>(`/treatments/${slug}`);
  if (!t.data) return <><PublicNav /><Loading /></>;
  const x = t.data;
  return (
    <>
      <PublicNav />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="text-sm text-teal">{x.specialty}</div>
        <h1 className="text-3xl font-semibold text-navy">{x.name}</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">{x.description}</p>
        <div className="mt-4"><Alert>{x.fxNote} Final prices come only from a hospital’s written quotation after it reviews your reports.</Alert></div>
        <Card className="mt-6" title={`${x.packages.length} hospital packages`} actions={<LinkButton href={`/app/cases/new?treatment=${x.id}`}>Get quotations</LinkButton>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs uppercase text-muted"><th className="py-2">Hospital</th><th>Package</th><th>Stay</th><th className="text-right">Local price</th><th className="text-right">≈ BDT</th></tr></thead>
              <tbody>
                {x.packages.map((p) => (
                  <tr key={p.id} className="border-b border-line/60 align-top last:border-0">
                    <td className="py-3">
                      <Link href={`/hospitals/${p.hospital.slug}`} className="font-medium text-navy hover:text-teal">{p.hospital.org.name}</Link>
                      <div className="text-xs text-muted">{p.hospital.city}, {countryName(p.hospital.country)} {p.hospital.rating > 0 && <> · <Star className="inline h-3 w-3 text-warning" /> {p.hospital.rating.toFixed(1)}</>}</div>
                      <div className="mt-1 flex gap-1">{p.hospital.accreditations.map((a) => <Badge key={a}><Award className="h-3 w-3" />{a}</Badge>)}</div>
                    </td>
                    <td className="py-3">{p.name}<div className="text-xs text-muted">{p.inclusions.slice(0, 3).join(', ')}</div></td>
                    <td className="py-3">{p.lengthOfStayDays > 0 ? `${p.lengthOfStayDays} days` : '—'}</td>
                    <td className="py-3 text-right">{money(p.priceMinMinor, p.currency)}{p.priceMaxMinor > p.priceMinMinor && ` – ${money(p.priceMaxMinor, p.currency)}`}</td>
                    <td className="py-3 text-right font-medium text-navy">{money(p.indicativeBdtMinMinor)}{p.indicativeBdtMaxMinor > p.indicativeBdtMinMinor && ` – ${money(p.indicativeBdtMaxMinor)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <Footer />
    </>
  );
}
