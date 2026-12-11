'use client';
import { Briefcase, Building2, FlaskConical, Network, ShieldCheck, Stethoscope } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Card, LinkButton } from '@/components/ui';

const TYPES = [
  { icon: Building2, role: 'hospital_admin', title: 'Hospitals abroad', body: 'Receive consented, pre-screened enquiries from Bangladesh, send quotations, and track admissions and settlements.' },
  { icon: Briefcase, role: 'agency_owner', title: 'Medical travel agencies', body: 'Manage leads, your agent team and patient cases in one pipeline. Request quotes from many hospitals at once.' },
  { icon: Network, role: 'affiliate', title: 'Affiliates & referrers', body: 'Share your link or QR code. Earn commission only when a referred patient pays for a service, never for recruiting other affiliates.' },
  { icon: FlaskConical, role: 'diagnostic_admin', title: 'Diagnostic centres', body: 'Publish tests and prices, accept bookings with home collection, and upload reports straight to the patient’s vault.' },
  { icon: Stethoscope, role: 'doctor', title: 'Doctors', body: 'Online and chamber appointments, a live queue, digital prescriptions and an AI assistant that drafts while you decide.' },
  { icon: ShieldCheck, role: '', title: 'Insurers & banks', body: 'Receive complete applications with the patient’s consent. Your underwriting and credit decisions stay yours.' },
];

export default function PartnersPage() {
  return (
    <>
      <PublicNav />
      <div className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-3xl font-semibold text-navy">Grow with Revibe Care</h1>
        <p className="mt-2 max-w-2xl text-muted">One network linking patients, doctors, hospitals, diagnostic centres, agencies, insurers and banks. It has open APIs, signed webhooks and FHIR export, so it can connect to the systems you already use.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {TYPES.map((t) => (
            <Card key={t.title}>
              <t.icon className="h-6 w-6 text-teal" />
              <div className="mt-3 font-semibold text-navy">{t.title}</div>
              <p className="mt-1 text-sm text-muted">{t.body}</p>
              <div className="mt-4">{t.role ? <LinkButton href={`/register?role=${t.role}`}>Apply to join</LinkButton> : <LinkButton variant="secondary" href="/pages/contact">Contact partnerships</LinkButton>}</div>
            </Card>
          ))}
        </div>
        <Card className="mt-8" title="Integrate">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Partner REST API with scoped API keys (create leads, read your leads, search hospitals and doctors)</li>
            <li>HMAC-signed outbound webhooks for case, quotation, payment and commission events, with retries and replay</li>
            <li>FHIR R4 Patient/$everything export, only with the patient’s consent</li>
          </ul>
          <div className="mt-4"><LinkButton variant="secondary" href="/docs">API documentation</LinkButton></div>
        </Card>
      </div>
      <Footer />
    </>
  );
}
