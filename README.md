# ReVibe Care: medical tourism & healthcare ecosystem (POC)

A B2C + B2B platform for Bangladesh-first care and treatment abroad (India, Thailand, Singapore,
Malaysia, UAE). It connects patients, doctors, hospitals, diagnostic centres, agencies, affiliates,
insurers and banks, with department AI agents behind a provider-agnostic gateway.

> **Proof of concept.** Payments, SMS, video, insurer/bank decisions and (by default) AI are
> **simulated** and labelled as such in the UI. No real money moves and no real messages are sent.

## Monorepo

| Path | What |
|---|---|
| `apps/api` | NestJS 11 + Prisma 6 (PostgreSQL). REST under `/v1`, signed webhooks, partner API keys, FHIR export |
| `apps/web` | Next.js 15 web app: public site plus every portal (patient, doctor, hospital, diagnostic, agency, affiliate, insurer/bank, admin) |
| `apps/mobile` | Expo (iOS, Android, web) app for patients and doctors |
| `packages/shared` | Roles, permissions, state machines, commission/finance rules (shared by API, web and mobile) |
| `packages/api-client` | Typed fetch client with refresh-token rotation (web + mobile) |
| `packages/ui-tokens` | Design tokens (colours, radius, spacing, status tones) |
| `infra/docker-compose.yml` | Postgres, Redis, MinIO, Mailpit |

See [docs/SITEMAP.md](docs/SITEMAP.md) for the full page and application map.

## Run locally

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d
cp apps/api/.env.example apps/api/.env      # then set real JWT secrets and PHI_ENCRYPTION_KEY
pnpm db:migrate && pnpm db:seed
pnpm --filter "./packages/*" build
pnpm --filter @medtour/api dev              # http://localhost:4000/v1
pnpm --filter @medtour/web dev              # http://localhost:3000
```

### Mobile app

```bash
pnpm --filter @medtour/mobile start         # Expo dev server: scan the QR code with Expo Go
pnpm --filter @medtour/mobile web           # or run the same app in a browser
```

In development the app calls the API on the machine running the Expo dev server, at port 4000. To use
a deployed API, set `EXPO_PUBLIC_API_URL`, e.g. `https://api.example.com/v1`. Tokens are kept in the
iOS Keychain or Android Keystore (`expo-secure-store`).

The mobile app covers patients (booking, payment, symptom check, records with AI summaries,
prescriptions, treatment-abroad cases with quote comparison and deposits, chat) and doctors (today's
queue, consultation with SOAP notes, clinical assistant review and prescription signing). Partner and
staff portals stay on the web for now.

## Demo accounts

Every account uses the password `Demo@1234`.

`patient@`, `doctor@`, `assistant@` (front desk), `hospital@`, `diagnostic@`, `agency@`, `agent@`, `affiliate@`, `insurer@`, `bank@`,
`admin@`, `ops@`, `finance@`, `cm@` (case manager), `support@`, `compliance@` — all `@revibecare.demo`.

`patient@` is 66, so insurance products with a maximum age of 65 correctly reject that account. Use
`patient3@revibecare.demo` to try the insurance journey.

## Patient and doctor features (Release 1: "Connect & trust")

- **Find a doctor:** filters for available today, gender, maximum fee and rated 4+; sorting by soonest slot, fee or experience; each card shows the next free slot; patients can save favourites under "My doctors".
- **Verified reviews:** only the patient who attended a completed visit can review it, once and within 30 days. Doctors with no reviews show "New" rather than a made-up rating. Doctors can reply publicly.
- **Booking for family:** pick "Myself" or a family member when booking.
- **Pre-visit form:** the patient describes symptoms and ticks reports to share. Each share creates a consent for that doctor only, which expires 30 days after the visit; unticking revokes it.
- **Reschedule and cancel:** reschedules are free up to 2 hours before the visit (2 at most). Patient cancellations get a full refund 24+ hours ahead, 50% from 2 to 24 hours, none under 2 hours. A doctor's cancellation is always a full refund. Refunds are recorded as due, and finance processes them through the payment gateway.
- **Reminders:** in-app and simulated SMS reminders 24 hours and 2 hours before each appointment.
- **Doctor availability:** leave dates (doctors see who is already booked), an emergency pause on new bookings, and an optional cap on patients per session.

The policy rules live in `packages/shared/src/status.ts`, so web, mobile and API agree.

## Patient and doctor features (Release 2: "Better consultations")

- **Faster, safer prescribing:** generic-name autocomplete from a reference list of about 90 common medicines (no brand names), templates, "Repeat last Rx" and "Save as template". A live panel flags allergy conflicts, interactions (within the prescription and with current medications) and duplicates. Signing is blocked on an allergy hit until the doctor ticks an override and gives a reason, which goes to the audit log. Interactions only warn. The checks are decision support from a limited, non-exhaustive list.
- **Visit summary in plain language:** AI drafts it from the doctor's own note and signed prescription (simulated unless a provider is configured). The doctor edits and approves it. Patients only ever see the approved text, and are notified when it is ready.
- **Follow-up:** after a completed visit the patient can message the doctor until the doctor's follow-up window closes (7 days by default, set on the profile page; 0 turns it off). The doctor can always reply. "Book follow-up visit" opens the doctor's page at half the chamber fee, on the suggested date.
- **Tests from a prescription:** the patient picks a centre for each prescribed test and books it in one step. The booking is linked to the prescribing doctor, who is notified when the report is ready. Access to the report still follows the care-relationship and consent rules.
- **Earnings:** completed consultations, fees collected online and at the chamber, the 10% platform fee on online payments, net, and a daily chart. Settlement is marked SIMULATED: the payment provider settles online fees; ReVibe Care does not hold doctors' funds.
- **Front-desk assistant:** doctors add assistants from the profile page. Assistants see the day's queue, add walk-ins (the patient gets a token and can later sign in by OTP), check patients in, mark no-shows and record chamber cash. They cannot open notes, prescriptions or records. The waiting-room screen (`/queue/<doctor-slug>`) shows token numbers only. Demo assistant: `assistant@revibecare.demo`.

Prescribing helpers live in `packages/shared/src/prescribing.ts`, and the drug list is in `apps/api/prisma/drugs-data.ts`.

## AI

AI runs on the simulated provider unless `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` are set.

- Every agent output is decision support for a human: summaries and differentials are marked for
  clinician review, and every review is recorded.
- No agent diagnoses, signs a prescription, approves a loan or a policy, moves money, or decides
  that a patient must travel.
- Actions with side effects, such as requesting hospital quotes, wait in an approval queue.

## Safety and compliance guardrails

- Medical records are only visible to hospitals, agencies and partners when the patient has
  given consent for that case. Every read is written to the access log. Affiliates never see clinical
  data.
- The platform does not store card data. Checkout hands off to the payment gateway, and the ledger
  records gateway references only.
- Commissions come only from qualifying paid services, never from recruiting other affiliates.
- Insurance and loan decisions belong to the insurer or bank. ReVibe Care facilitates the application and
  is not an insurer or lender.
- The production model assumes the gateway or hospital collects patient funds. Holding third-party
  funds needs a licence.

## Tests

```bash
pnpm typecheck
pnpm --filter @medtour/shared test
pnpm --filter @medtour/api test             # needs the database from docker compose
```
