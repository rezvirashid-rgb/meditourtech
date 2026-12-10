/* eslint-disable no-console */
/**
 * Demo seed. ALL names, hospitals, organisations and people are fictional.
 * Every demo account uses the password  Demo@1234
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DRUGS, INTERACTIONS } from './drugs-data';

const prisma = new PrismaClient();
const PASSWORD = 'Demo@1234';
const taka = (n: number) => Math.round(n * 100); // major → minor units

let seq = 0;
const pick = <T>(arr: readonly T[], i: number) => arr[i % arr.length];

async function user(email: string, fullName: string, roles: string[], phone?: string) {
  const passwordHash = await bcrypt.hash(PASSWORD, 8);
  return prisma.user.upsert({
    where: { email },
    update: { roles, fullName },
    create: { email, fullName, roles, passwordHash, phone: phone ?? `+88017${String(10000000 + ++seq).slice(-8)}` },
  });
}

async function org(type: string, name: string, country = 'BD', city?: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return prisma.organization.upsert({ where: { slug }, update: {}, create: { type, name, slug, country, city, verificationStatus: 'verified' } });
}

async function member(userId: string, orgId: string, role: string, title?: string) {
  const exists = await prisma.membership.findFirst({ where: { userId, orgId } });
  return exists ?? prisma.membership.create({ data: { userId, orgId, role, title } });
}

const FIRST = ['Arif', 'Nusrat', 'Tanvir', 'Farhana', 'Sabbir', 'Mahmuda', 'Rafiq', 'Sharmin', 'Imran', 'Tahmina', 'Jahid', 'Rumana', 'Kamrul', 'Shirin', 'Habib', 'Lubna', 'Nasir', 'Popy', 'Zahid', 'Ayesha', 'Mehedi', 'Sumaiya', 'Rakib', 'Nadia', 'Shafiq'];
const LAST = ['Hossain', 'Rahman', 'Chowdhury', 'Islam', 'Ahmed', 'Karim', 'Sarker', 'Akter', 'Haque', 'Uddin', 'Mia', 'Begum', 'Talukder', 'Bhuiyan', 'Molla'];
const CITIES = ['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh'];

const DOCTOR_SPECS: [string, string[]][] = [
  ['Cardiology', ['MBBS', 'MD (Cardiology)']],
  ['General Medicine', ['MBBS', 'FCPS (Medicine)']],
  ['Neurology', ['MBBS', 'MD (Neurology)']],
  ['Orthopedics', ['MBBS', 'MS (Ortho)']],
  ['Gastroenterology', ['MBBS', 'MD (Gastroenterology)']],
  ['Obstetrics & Gynecology', ['MBBS', 'FCPS (Gynae & Obs)']],
  ['Pediatrics', ['MBBS', 'DCH', 'FCPS (Paediatrics)']],
  ['Oncology', ['MBBS', 'FCPS (Oncology)']],
  ['Nephrology', ['MBBS', 'MD (Nephrology)']],
  ['Endocrinology', ['MBBS', 'MD (Endocrinology)']],
  ['Dermatology', ['MBBS', 'DDV']],
  ['ENT', ['MBBS', 'FCPS (ENT)']],
  ['Pulmonology', ['MBBS', 'MD (Chest Diseases)']],
];

const HOSPITALS = [
  { name: 'Lotus Valley Multispeciality Hospital', country: 'IN', city: 'Chennai', acc: ['JCI', 'NABH'], specs: ['Cardiology', 'Cardiac Surgery', 'Orthopedics', 'Oncology', 'Transplant Surgery'], cur: 'INR', resp: 24 },
  { name: 'Riverside Heart & Spine Institute', country: 'IN', city: 'Kolkata', acc: ['NABH'], specs: ['Cardiology', 'Cardiac Surgery', 'Neurosurgery', 'Orthopedics'], cur: 'INR', resp: 24 },
  { name: 'Deccan Cancer & Transplant Centre', country: 'IN', city: 'Hyderabad', acc: ['NABH'], specs: ['Oncology', 'Transplant Surgery', 'Nephrology', 'Hepatology'], cur: 'INR', resp: 48 },
  { name: 'Siam Riverside International Hospital', country: 'TH', city: 'Bangkok', acc: ['JCI'], specs: ['Cardiology', 'Orthopedics', 'IVF & Fertility', 'Oncology'], cur: 'THB', resp: 24 },
  { name: 'Andaman Wellness Medical Centre', country: 'TH', city: 'Phuket', acc: ['JCI'], specs: ['Orthopedics', 'General Surgery', 'IVF & Fertility'], cur: 'THB', resp: 48 },
  { name: 'Marina Bay Specialist Hospital', country: 'SG', city: 'Singapore', acc: ['JCI'], specs: ['Oncology', 'Neurosurgery', 'Cardiac Surgery', 'Transplant Surgery'], cur: 'SGD', resp: 24 },
  { name: 'Orchard Heart Centre', country: 'SG', city: 'Singapore', acc: ['JCI'], specs: ['Cardiology', 'Cardiac Surgery'], cur: 'SGD', resp: 12 },
  { name: 'Petaling Medical City', country: 'MY', city: 'Kuala Lumpur', acc: ['MSQH', 'JCI'], specs: ['Cardiology', 'Orthopedics', 'Oncology', 'IVF & Fertility'], cur: 'MYR', resp: 24 },
  { name: 'Penang Straits Hospital', country: 'MY', city: 'Penang', acc: ['MSQH'], specs: ['Orthopedics', 'Cardiology', 'General Surgery', 'Ophthalmology'], cur: 'MYR', resp: 48 },
  { name: 'Gulf Crescent Specialty Hospital', country: 'AE', city: 'Dubai', acc: ['JCI'], specs: ['Oncology', 'Neurosurgery', 'Orthopedics', 'Cardiology'], cur: 'AED', resp: 24 },
  { name: 'Al Noor Bay Medical Center', country: 'AE', city: 'Abu Dhabi', acc: ['JCI'], specs: ['Transplant Surgery', 'Nephrology', 'Cardiac Surgery'], cur: 'AED', resp: 48 },
  { name: 'Ganges Bridge Eye & ENT Hospital', country: 'IN', city: 'Delhi', acc: ['NABH'], specs: ['Ophthalmology', 'ENT'], cur: 'INR', resp: 24 },
];

// [slug, name, specialty, base price in INR major units, LOS days]
const TREATMENTS: [string, string, string, number, number][] = [
  ['cabg-bypass-surgery', 'Coronary Artery Bypass Grafting (CABG)', 'Cardiac Surgery', 450000, 8],
  ['angioplasty-stent', 'Coronary Angioplasty with Stent', 'Cardiology', 220000, 3],
  ['heart-valve-replacement', 'Heart Valve Replacement', 'Cardiac Surgery', 550000, 9],
  ['total-knee-replacement', 'Total Knee Replacement (single)', 'Orthopedics', 280000, 5],
  ['total-hip-replacement', 'Total Hip Replacement', 'Orthopedics', 330000, 6],
  ['spinal-fusion', 'Spinal Fusion Surgery', 'Neurosurgery', 400000, 6],
  ['kidney-transplant', 'Kidney Transplant (living donor)', 'Transplant Surgery', 1100000, 21],
  ['liver-transplant', 'Liver Transplant (living donor)', 'Transplant Surgery', 2600000, 28],
  ['breast-cancer-surgery', 'Breast Cancer Surgery (mastectomy)', 'Oncology', 300000, 4],
  ['chemotherapy-cycle', 'Chemotherapy (per cycle, standard)', 'Oncology', 60000, 1],
  ['ivf-cycle', 'IVF Cycle (single)', 'IVF & Fertility', 250000, 2],
  ['cataract-surgery', 'Cataract Surgery (per eye, premium lens)', 'Ophthalmology', 60000, 1],
  ['brain-tumour-surgery', 'Brain Tumour Surgery (craniotomy)', 'Neurosurgery', 700000, 8],
  ['gallbladder-removal', 'Laparoscopic Cholecystectomy', 'General Surgery', 120000, 2],
];
const CURRENCY_FACTOR: Record<string, number> = { INR: 1, THB: 2.6, SGD: 0.036, MYR: 0.12, AED: 0.105 }; // rough relative price level vs INR base
const PRICE_LEVEL: Record<string, number> = { IN: 1, TH: 1.6, SG: 3.8, MY: 1.4, AE: 2.4 };

async function main() {
  console.log('Seeding demo data (fictional)…');

  // ── platform staff ──
  const platform = await org('platform', 'ReVibe Care Platform', 'BD', 'Dhaka');
  const admin = await user('admin@revibecare.demo', 'Shahnaz Parvin (Super Admin)', ['super_admin', 'ai_supervisor']);
  const ops = await user('ops@revibecare.demo', 'Rezaul Karim (Ops)', ['ops_admin', 'verification_officer']);
  const finance = await user('finance@revibecare.demo', 'Moumita Das (Finance)', ['finance_officer']);
  const cm1 = await user('cm@revibecare.demo', 'Fahim Ahmed (Case Manager)', ['case_manager']);
  const cm2 = await user('cm2@revibecare.demo', 'Tasnim Hossain (Case Manager)', ['case_manager']);
  const support = await user('support@revibecare.demo', 'Sadia Islam (Support)', ['support_agent']);
  const compliance = await user('compliance@revibecare.demo', 'Anwar Hossain (Compliance)', ['compliance_officer', 'content_manager']);
  for (const u of [admin, ops, finance, cm1, cm2, support, compliance]) await member(u.id, platform.id, 'org_member');

  // ── doctors (25) ──
  const doctors = [];
  for (let i = 0; i < 25; i++) {
    const [spec, quals] = pick(DOCTOR_SPECS, i);
    const name = `${pick(FIRST, i + 3)} ${pick(LAST, i * 7 + 1)}`;
    const email = i === 0 ? 'doctor@revibecare.demo' : `doctor${i + 1}@revibecare.demo`;
    const u = await user(email, `Dr. ${name}`, ['doctor']);
    const slug = `dr-${name.toLowerCase().replace(/\s+/g, '-')}-${i + 1}`;
    const d = await prisma.doctor.upsert({
      where: { userId: u.id },
      update: {},
      create: {
        userId: u.id,
        slug,
        bmdcNumber: `A-${40000 + i * 137}`,
        specialties: [spec],
        qualifications: quals,
        yearsExperience: 6 + ((i * 3) % 22),
        languages: ['Bangla', 'English'],
        bio: `Consultant in ${spec} with a focus on evidence-based, patient-centred care. (Fictional demo profile.)`,
        city: i < 12 ? 'Dhaka' : pick(CITIES, i),
        hospitalAffiliation: pick(['Green Crescent General Hospital', 'Meghna Medical College Hospital', 'Padma City Clinic', 'Karnaphuli Specialist Hospital'], i),
        consultationFeeMinor: taka(800 + (i % 6) * 200),
        onlineFeeMinor: taka(600 + (i % 6) * 150),
        avgConsultMinutes: 10 + (i % 3) * 5,
        verificationStatus: i === 24 ? 'pending' : 'verified',
        rating: 4.2 + ((i * 7) % 8) / 10,
      },
    });
    if (!(await prisma.schedule.count({ where: { doctorId: d.id } }))) {
      for (const weekday of [0, 1, 2, 3, 4, 6]) {
        await prisma.schedule.create({ data: { doctorId: d.id, weekday, startTime: i % 2 ? '17:00' : '10:00', endTime: i % 2 ? '21:00' : '14:00', mode: 'both', location: d.hospitalAffiliation, slotMinutes: d.avgConsultMinutes } });
      }
    }
    doctors.push(d);
  }

  // ── patients (20) with family & history ──
  const patients = [];
  for (let i = 0; i < 20; i++) {
    const name = `${pick(FIRST, i * 5 + 2)} ${pick(LAST, i * 3)}`;
    const email = i === 0 ? 'patient@revibecare.demo' : `patient${i + 1}@revibecare.demo`;
    const u = await user(email, name, ['patient']);
    const p = await prisma.patientProfile.upsert({
      where: { userId: u.id },
      update: {},
      create: { userId: u.id, dateOfBirth: new Date(1960 + ((i * 3) % 40), i % 12, 1 + (i % 27)), gender: i % 2 ? 'female' : 'male', bloodGroup: pick(['A+', 'B+', 'O+', 'AB+', 'O-'], i), city: pick(CITIES, i), heightCm: 150 + (i % 30), weightKg: 50 + (i % 35) },
    });
    if (!(await prisma.medicalCondition.count({ where: { patientId: p.id } }))) {
      if (i % 3 === 0) await prisma.medicalCondition.create({ data: { patientId: p.id, name: 'Type 2 diabetes mellitus', status: 'active' } });
      if (i % 4 === 0) await prisma.medicalCondition.create({ data: { patientId: p.id, name: 'Hypertension', status: 'active' } });
      if (i % 5 === 0) await prisma.allergy.create({ data: { patientId: p.id, substance: 'Penicillin', reaction: 'Rash', severity: 'moderate' } });
      if (i % 3 === 0) await prisma.medication.create({ data: { patientId: p.id, name: 'Metformin', dosage: '500 mg', frequency: 'twice daily' } });
      if (i % 2 === 0) await prisma.familyMember.create({ data: { patientId: p.id, fullName: `${pick(FIRST, i + 11)} ${pick(LAST, i * 3)}`, relation: pick(['mother', 'father', 'spouse', 'child'], i), gender: i % 4 ? 'female' : 'male' } });
    }
    patients.push(p);
  }

  // ── international hospitals, departments, packages ──
  const treatments = [];
  for (const [slug, name, specialty] of TREATMENTS) {
    treatments.push(await prisma.treatment.upsert({ where: { slug }, update: {}, create: { slug, name, specialty, description: `${name}. Package prices are indicative ranges published by partner hospitals.` } }));
  }
  const hospitals = [];
  for (let i = 0; i < HOSPITALS.length; i++) {
    const H = HOSPITALS[i];
    const o = await org('hospital', H.name, H.country, H.city);
    const h = await prisma.hospital.upsert({
      where: { orgId: o.id },
      update: {},
      create: {
        orgId: o.id,
        slug: o.slug,
        country: H.country,
        city: H.city,
        description: `${H.name} is a fictional demo partner hospital in ${H.city} with a dedicated international patient desk.`,
        accreditations: H.acc,
        specialties: H.specs,
        beds: 250 + i * 40,
        languages: ['English', ...(H.country === 'IN' ? ['Hindi', 'Bangla'] : []), ...(H.country === 'AE' ? ['Arabic'] : [])],
        intlServices: ['visa_assistance', 'airport_pickup', 'interpreter', 'accommodation'],
        rating: 4.3 + (i % 6) / 10,
        responseHours: H.resp,
      },
    });
    if (!(await prisma.hospitalDepartment.count({ where: { hospitalId: h.id } }))) {
      for (const s of H.specs) await prisma.hospitalDepartment.create({ data: { hospitalId: h.id, name: s } });
      for (const [slug, name, specialty, inr, los] of TREATMENTS) {
        if (!H.specs.includes(specialty)) continue;
        const t = treatments.find((x) => x.slug === slug)!;
        const base = inr * PRICE_LEVEL[H.country] * CURRENCY_FACTOR[H.cur] * (0.9 + (i % 4) * 0.07);
        await prisma.treatmentPackage.create({
          data: {
            hospitalId: h.id,
            treatmentId: t.id,
            name: `${name} — standard package`,
            priceMinMinor: Math.round(base) * 100,
            priceMaxMinor: Math.round(base * 1.35) * 100,
            currency: H.cur,
            lengthOfStayDays: los,
            inclusions: ['Surgeon & anaesthetist fees', 'Hospital stay (ward)', 'Standard medicines & consumables', 'Pre-operative tests'],
            exclusions: ['Implants above standard grade', 'Extra stay beyond package', 'Treatment of unrelated conditions', 'Flights & hotel'],
          },
        });
      }
    }
    const email = i === 0 ? 'hospital@revibecare.demo' : `hospital${i + 1}@revibecare.demo`;
    const hu = await user(email, `${pick(FIRST, i + 7)} ${pick(LAST, i + 4)} (Intl Desk)`, ['hospital_admin', 'intl_patient_coordinator', 'quotation_officer']);
    await member(hu.id, o.id, 'org_admin', 'International Patient Coordinator');
    hospitals.push(h);
  }

  // ── diagnostic centres ──
  const TESTS: [string, string, number, number, string?][] = [
    ['Complete Blood Count (CBC)', 'Haematology', 400, 6],
    ['HbA1c', 'Biochemistry', 900, 12, 'No fasting needed'],
    ['Fasting Blood Sugar', 'Biochemistry', 200, 4, '8–10 hours fasting'],
    ['Lipid Profile', 'Biochemistry', 1200, 12, '10–12 hours fasting'],
    ['Serum Creatinine', 'Biochemistry', 450, 6],
    ['Thyroid Profile (TSH, FT4)', 'Hormone', 1500, 24],
    ['ECG', 'Cardiac', 500, 1],
    ['Echocardiography', 'Cardiac', 2500, 2],
    ['Chest X-ray (PA view)', 'Imaging', 600, 2],
    ['MRI Brain', 'Imaging', 9000, 24],
    ['Ultrasound Whole Abdomen', 'Imaging', 2000, 2],
  ];
  for (let i = 0; i < 3; i++) {
    const name = ['Shapla Diagnostic & Imaging', 'Jamuna Lab Services', 'Kapotaksha Diagnostic Centre'][i];
    const o = await org('diagnostic_centre', name, 'BD', pick(['Dhaka', 'Chattogram', 'Khulna'], i));
    const dc = await prisma.diagnosticCentre.upsert({ where: { orgId: o.id }, update: {}, create: { orgId: o.id, address: `${12 + i} Demo Road, ${o.city}`, homeCollection: i !== 2 } });
    if (!(await prisma.diagnosticTest.count({ where: { centreId: dc.id } }))) {
      for (const [tname, cat, price, tat, prep] of TESTS) await prisma.diagnosticTest.create({ data: { centreId: dc.id, name: tname, category: cat, priceMinor: taka(price * (1 + i * 0.08)), turnaroundHours: tat, preparation: prep } });
    }
    const du = await user(i === 0 ? 'diagnostic@revibecare.demo' : `diagnostic${i + 1}@revibecare.demo`, `${pick(FIRST, i + 9)} ${pick(LAST, i + 2)} (Lab Manager)`, ['diagnostic_admin', 'lab_operator']);
    await member(du.id, o.id, 'org_admin', 'Lab Manager');
  }

  // ── agencies & agents ──
  for (let i = 0; i < 3; i++) {
    const name = ['Bridge Care Medical Travel', 'Sonar Bangla Health Tours', 'Bay Health Connect'][i];
    const o = await org('agency', name, 'BD', pick(['Dhaka', 'Chattogram', 'Sylhet'], i));
    await prisma.agency.upsert({ where: { orgId: o.id }, update: {}, create: { orgId: o.id, licenseNo: `TRL-${2200 + i}` } });
    const owner = await user(i === 0 ? 'agency@revibecare.demo' : `agency${i + 1}@revibecare.demo`, `${pick(FIRST, i + 13)} ${pick(LAST, i + 6)} (Agency Owner)`, ['agency_owner']);
    await member(owner.id, o.id, 'org_owner', 'Managing Director');
    const agentsPer = i === 0 ? 4 : 2;
    for (let j = 0; j < agentsPer; j++) {
      const email = i === 0 && j === 0 ? 'agent@revibecare.demo' : `agent${i + 1}-${j + 1}@revibecare.demo`;
      const a = await user(email, `${pick(FIRST, i * 4 + j + 15)} ${pick(LAST, j + 8)} (Agent)`, ['agent']);
      await member(a.id, o.id, 'org_member', 'Patient Relationship Agent');
      await prisma.agentProfile.upsert({ where: { userId: a.id }, update: {}, create: { userId: a.id, agencyOrgId: o.id } });
    }
  }

  // ── affiliates: 15 in an approved 3-level tree ──
  const affiliates = [];
  for (let i = 0; i < 15; i++) {
    const email = i === 0 ? 'affiliate@revibecare.demo' : `affiliate${i + 1}@revibecare.demo`;
    const u = await user(email, `${pick(FIRST, i + 17)} ${pick(LAST, i + 10)}`, ['affiliate']);
    const a = await prisma.affiliate.upsert({ where: { userId: u.id }, update: {}, create: { userId: u.id, code: `MTDEMO${String(i + 1).padStart(2, '0')}`, category: pick(['independent_agent', 'consultant', 'student', 'nurse', 'corporate'], i), status: 'active', kycStatus: i < 10 ? 'verified' : 'pending' } });
    affiliates.push(a);
  }
  // level tree: 0 → 1,2 ; 1 → 3,4,5 ; 2 → 6,7 ; 3 → 8,9 ; 4 → 10 ; 6 → 11,12 ; rest unattached / pending
  const edges: [number, number, boolean][] = [[0, 1, true], [0, 2, true], [1, 3, true], [1, 4, true], [1, 5, true], [2, 6, true], [2, 7, true], [3, 8, true], [3, 9, true], [4, 10, true], [6, 11, true], [6, 12, true], [0, 13, false]];
  for (const [p, c, approved] of edges) {
    await prisma.referralRelationship.upsert({ where: { childId: affiliates[c].id }, update: {}, create: { parentId: affiliates[p].id, childId: affiliates[c].id, approvedAt: approved ? new Date() : null, approvedBy: approved ? ops.id : null } });
  }

  // ── commission rules (paid only on qualifying revenue events) ──
  if (!(await prisma.commissionRule.count())) {
    await prisma.commissionRule.createMany({
      data: [
        { name: 'Treatment booking — standard', eventType: 'treatment_booking', basis: 'percent', poolBps: 500, capMinor: taka(150000), levelSplitsBps: [6000, 2500, 1500], priority: 0 },
        { name: 'Treatment booking — JCI partner promo', eventType: 'treatment_booking', hospitalId: hospitals[0].id, basis: 'percent', poolBps: 700, capMinor: taka(200000), levelSplitsBps: [6000, 2500, 1500], priority: 10 },
        { name: 'Consultation referral', eventType: 'consultation', basis: 'percent', poolBps: 1000, levelSplitsBps: [8000, 2000], priority: 0 },
        { name: 'Diagnostic test referral', eventType: 'diagnostic_test', basis: 'percent', poolBps: 800, levelSplitsBps: [7000, 3000], priority: 0 },
        { name: 'Insurance policy issued', eventType: 'insurance_policy', basis: 'flat', flatMinor: taka(500), levelSplitsBps: [10000], priority: 0 },
        { name: 'Loan disbursed (facilitation)', eventType: 'loan_disbursement', basis: 'flat', flatMinor: taka(1000), levelSplitsBps: [10000], priority: 0 },
      ],
    });
  }

  // ── ledger chart of accounts ──
  const ACCOUNTS: [string, string, string][] = [
    ['platform:gateway_clearing', 'Payment gateway clearing', 'asset'],
    ['platform:revenue', 'Platform fee revenue', 'revenue'],
    ['platform:commission_expense', 'Partner commission expense', 'expense'],
    ['platform:refunds', 'Refunds payable', 'liability'],
    ['platform:tax_withheld', 'Tax withheld on payouts', 'liability'],
    ['platform:provider_payable', 'Payable to providers (hospitals, doctors, labs)', 'liability'],
  ];
  for (const [code, name, type] of ACCOUNTS) await prisma.ledgerAccount.upsert({ where: { code }, update: {}, create: { code, name, type, ownerType: 'platform' } });

  // ── insurers & banks (marketplace — decisions are always theirs) ──
  const insurers = [
    { name: 'Shield Life & Health Insurance', products: [['Family Health Shield', 'health', 500000, 18000, false], ['Medical Travel Cover', 'travel_medical', 2000000, 9000, true]] },
    { name: 'Nirapod General Insurance', products: [['Critical Illness Plus', 'critical_illness', 1000000, 15000, true], ['Basic Hospital Cash', 'health', 200000, 6000, false]] },
  ] as const;
  for (let i = 0; i < insurers.length; i++) {
    const I = insurers[i];
    const o = await org('insurer', I.name);
    const prov = await prisma.insuranceProvider.upsert({ where: { orgId: o.id }, update: {}, create: { orgId: o.id } });
    if (!(await prisma.insuranceProduct.count({ where: { providerId: prov.id } }))) {
      for (const [name, type, cover, premium, abroad] of I.products) {
        await prisma.insuranceProduct.create({ data: { providerId: prov.id, name, type, coverageMinor: taka(cover), baseAnnualPremiumMinor: taka(premium), coversAbroad: abroad, coverages: ['Hospitalisation', 'Surgery', ...(abroad ? ['Treatment abroad (network hospitals)'] : [])], exclusions: ['Pre-existing conditions in first 2 years', 'Cosmetic procedures'] } });
      }
    }
    const iu = await user(i === 0 ? 'insurer@revibecare.demo' : `insurer${i + 1}@revibecare.demo`, `${pick(FIRST, i + 19)} ${pick(LAST, i + 12)} (Underwriter)`, ['insurer_rep']);
    await member(iu.id, o.id, 'org_member', 'Underwriter');
  }
  const banks = [
    { name: 'Prottasha Bank PLC', products: [['Health Care Loan', 11.5, 50000, 2000000, 6, 36]] },
    { name: 'Sabuj Finance Ltd', products: [['Medical Treatment Abroad Loan', 13, 200000, 5000000, 12, 48]] },
  ] as const;
  for (let i = 0; i < banks.length; i++) {
    const B = banks[i];
    const o = await org('bank', B.name);
    const bank = await prisma.bank.upsert({ where: { orgId: o.id }, update: {}, create: { orgId: o.id } });
    if (!(await prisma.loanProduct.count({ where: { bankId: bank.id } }))) {
      for (const [name, rate, min, max, minM, maxM] of B.products) {
        await prisma.loanProduct.create({ data: { bankId: bank.id, name, annualRatePercent: rate, minAmountMinor: taka(min), maxAmountMinor: taka(max), minMonths: minM, maxMonths: maxM, requirements: ['NID', 'Salary certificate / income proof', '6 months bank statement', 'Hospital estimate or quotation'] } });
      }
    }
    const bu = await user(i === 0 ? 'bank@revibecare.demo' : `bank${i + 1}@revibecare.demo`, `${pick(FIRST, i + 21)} ${pick(LAST, i + 13)} (Credit Officer)`, ['bank_rep']);
    await member(bu.id, o.id, 'org_member', 'Credit Officer');
  }

  // ── Release 1: doctor gender for filters, verified reviews from completed visits, one doctor on leave ──
  const REVIEW_TEXTS = [
    'Listened carefully and explained the test results in simple Bangla. Waiting time was short.',
    'Very thorough. Clear prescription and follow-up plan.',
    'Video call was smooth and the doctor reviewed my old reports before the call.',
    'Good doctor but the chamber was running about 30 minutes late.',
    'Kind and patient with my mother. Recommended.',
    null,
  ];
  for (let i = 0; i < doctors.length; i++) {
    const d = doctors[i];
    await prisma.doctor.update({ where: { id: d.id }, data: { gender: (i + 3) % 25 % 2 === 0 ? 'male' : 'female' } });
    if (i >= 12 || d.verificationStatus !== 'verified' || (await prisma.review.count({ where: { doctorId: d.id } }))) continue;
    const n = 2 + (i % 4);
    for (let k = 0; k < n; k++) {
      const p = patients[1 + ((i * 3 + k) % (patients.length - 1))]; // the main demo patient keeps a clean history
      const at = new Date(Date.now() - (3 + k * 4 + i) * 86400_000);
      at.setUTCHours(5, 0, 0, 0);
      const a = await prisma.appointment.create({ data: { patientId: p.id, doctorId: d.id, scheduledAt: at, mode: k % 2 ? 'online' : 'in_person', status: 'completed', feeMinor: d.consultationFeeMinor, paymentStatus: 'paid', tokenNumber: k + 1 } });
      const rating = [5, 5, 4, 5, 3, 4][(i + k) % 6];
      await prisma.review.create({ data: { appointmentId: a.id, doctorId: d.id, patientId: p.id, rating, text: REVIEW_TEXTS[(i + k) % REVIEW_TEXTS.length], createdAt: new Date(at.getTime() + 86400_000) } });
    }
    const agg = await prisma.review.aggregate({ where: { doctorId: d.id }, _avg: { rating: true }, _count: true });
    await prisma.doctor.update({ where: { id: d.id }, data: { reviewCount: agg._count, rating: Math.round((agg._avg.rating ?? 0) * 10) / 10 } });
  }
  for (const d of doctors) if (d.verificationStatus === 'verified' && !(await prisma.review.count({ where: { doctorId: d.id } }))) await prisma.doctor.update({ where: { id: d.id }, data: { reviewCount: 0, rating: 0 } });
  // The main demo patient has one completed, not-yet-reviewed visit so the review flow can be tried.
  if (!(await prisma.appointment.count({ where: { patientId: patients[0].id, doctorId: doctors[2].id, status: 'completed' } }))) {
    const at = new Date(Date.now() - 2 * 86400_000);
    at.setUTCHours(11, 0, 0, 0);
    await prisma.appointment.create({ data: { patientId: patients[0].id, doctorId: doctors[2].id, scheduledAt: at, mode: 'online', status: 'completed', feeMinor: doctors[2].onlineFeeMinor, paymentStatus: 'paid', tokenNumber: 1, reason: 'Follow-up on blood pressure' } });
  }
  if (!(await prisma.scheduleException.count({ where: { doctorId: doctors[3].id } }))) {
    const day = (n: number) => new Date(Date.now() + 6 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
    await prisma.scheduleException.create({ data: { doctorId: doctors[3].id, startDate: day(2), endDate: day(5), reason: 'Attending a medical conference' } });
  }

  // ── Release 2: prescribing reference data, templates, assistant ──
  for (const [name, drugClass, forms, strengths, commonDoses, allergyGroups] of DRUGS)
    await prisma.drug.upsert({ where: { name }, update: { drugClass, forms, strengths, commonDoses, allergyGroups }, create: { name, drugClass, forms, strengths, commonDoses, allergyGroups } });
  for (const [a, b, severity, note] of INTERACTIONS) await prisma.drugInteraction.upsert({ where: { a_b: { a, b } }, update: { severity, note }, create: { a, b, severity, note } });
  if (!(await prisma.rxTemplate.count({ where: { doctorId: doctors[0].id } }))) {
    await prisma.rxTemplate.create({
      data: {
        doctorId: doctors[0].id,
        name: 'Viral fever (adult)',
        diagnosis: 'Acute viral fever',
        advice: 'Drink plenty of fluids and rest. Come back if fever lasts more than 3 days, or with rash, bleeding or breathing difficulty.',
        items: [
          { drug: 'Paracetamol 500 mg', dose: '1 tab', frequency: '3 times daily', duration: '5 days', instructions: 'After food' },
          { drug: 'Cetirizine 10 mg', dose: '1 tab', frequency: 'at night', duration: '5 days', instructions: '' },
        ],
        investigations: ['CBC', 'Dengue NS1'],
      },
    });
    await prisma.rxTemplate.create({
      data: {
        doctorId: doctors[0].id,
        name: 'Hypertension follow-up',
        diagnosis: 'Essential hypertension',
        advice: 'Reduce salt, walk 30 minutes daily, check BP at home and keep a log.',
        items: [{ drug: 'Amlodipine 5 mg', dose: '1 tab', frequency: 'once daily', duration: '30 days', instructions: 'Morning' }],
        investigations: ['Lipid profile', 'Serum creatinine'],
      },
    });
  }
  const assistant = await user('assistant@revibecare.demo', 'Rina Akter (Front desk)', ['doctor_assistant']);
  await prisma.doctorAssistant.upsert({ where: { doctorId_userId: { doctorId: doctors[0].id, userId: assistant.id } }, update: {}, create: { doctorId: doctors[0].id, userId: assistant.id } });
  // Backfill completedAt for completed visits seeded before Release 2.
  await prisma.$executeRawUnsafe(`UPDATE "Appointment" SET "completedAt" = "scheduledAt" + interval '20 minutes' WHERE status = 'completed' AND "completedAt" IS NULL`);

  // ── CMS ──
  for (const [slug, title, body] of [
    ['about', 'About ReVibe Care', 'ReVibe Care connects patients in Bangladesh with verified doctors, diagnostic centres and international hospitals. (Demo content.)'],
    ['ai-policy', 'How we use AI', 'AI features give general guidance and clinician-reviewed suggestions. They never diagnose, prescribe or decide where you are treated.'],
    ['privacy', 'Privacy', 'Your medical records are shared only with your consent. Every access is logged.'],
  ]) await prisma.cmsPage.upsert({ where: { slug }, update: {}, create: { slug, title, body, published: true } });

  console.log(`Done. ${doctors.length} doctors, ${patients.length} patients, ${hospitals.length} hospitals, ${affiliates.length} affiliates. Password for all demo accounts: ${PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
