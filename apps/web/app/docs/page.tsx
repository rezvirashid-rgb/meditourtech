'use client';
import { Footer, PublicNav } from '@/components/shell';
import { Card } from '@/components/ui';

const API = process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000';

export default function DocsPage() {
  return (
    <>
      <PublicNav />
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
        <h1 className="text-3xl font-semibold text-navy">Developer documentation</h1>
        <Card title="OpenAPI">
          <p className="text-sm text-muted">The complete, interactive API reference is generated from the server and kept in sync with every release.</p>
          <a className="mt-3 inline-block text-sm font-medium text-teal" href={`${API}/docs`} target="_blank" rel="noreferrer">Open the API reference →</a>
        </Card>
        <Card title="Partner API (API keys)">
          <pre className="overflow-x-auto rounded-xl bg-soft p-3 text-xs">{`curl -X POST ${API}/v1/partner/leads \\
  -H "X-API-Key: mtk_..." -H "Content-Type: application/json" \\
  -d '{"fullName":"Rahim Uddin","phone":"01711000000","interest":"Knee replacement abroad"}'`}</pre>
          <p className="mt-2 text-sm text-muted">Organisation admins create keys under <b>API & webhooks</b>. Scopes: <code>leads.create</code>, <code>leads.read.own</code>, <code>hospitals.read</code>, <code>doctors.read</code>.</p>
        </Card>
        <Card title="Webhooks">
          <p className="text-sm text-muted">Each delivery carries <code>X-MedTour-Signature: t=&lt;unix&gt;,v1=&lt;hex&gt;</code>, where v1 = HMAC-SHA256(secret, `$&#123;t&#125;.$&#123;body&#125;`). Reject deliveries older than 5 minutes. Payloads contain only IDs: fetch the details with your API key, so medical data never travels in webhooks.</p>
        </Card>
      </div>
      <Footer />
    </>
  );
}
