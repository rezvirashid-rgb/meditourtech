'use client';
import { Footer, PublicNav } from '@/components/shell';
import { EmiCalculator, InsuranceList } from '@/components/marketplace';

export default function InsurancePage() {
  return (
    <>
      <PublicNav />
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Insurance & medical financing</h1>
          <p className="text-sm text-muted">We help you compare and apply. Licensed insurers and banks make every underwriting and lending decision. ReVibe Care is not an insurer or a lender.</p>
        </div>
        <InsuranceList />
        <EmiCalculator />
      </div>
      <Footer />
    </>
  );
}
