# ReVibe Care: page and application map

## Applications

```
              ┌──────────────── Clients ────────────────┐
              │ apps/web     Next.js 15      :3000      │
              │ apps/mobile  Expo (iOS/Android/web)     │
              └───────────────────┬─────────────────────┘
                                  │ REST /v1  (@medtour/api-client)
              ┌───────────────────▼─────────────────────┐
              │ apps/api   NestJS 11 + Prisma    :4000  │
              │ auth · patients · care · diagnostics    │
              │ tourism · partners · finance            │
              │ marketplace · comms · ai · admin        │
              └─────────┬──────────┬──────────┬─────────┘
                    PostgreSQL    Redis    File uploads

Shared packages: packages/shared (roles, permissions, state machines, commission rules),
                 packages/ui-tokens (design tokens), packages/api-client (typed client)
Simulated by default: SMS/OTP, payment gateway, video, insurer and bank decisions, AI
```

## Role to portal

| Portal | Roles | Web | Mobile |
|---|---|---|---|
| patient | patient | yes | yes |
| doctor | doctor, nurse | yes | yes |
| hospital | hospital_admin, intl_patient_coordinator, quotation_officer | yes | web only |
| diagnostic | diagnostic_admin, lab_operator | yes | web only |
| agency | agency_owner, agent, sub_agent | yes | web only |
| affiliate | affiliate | yes | web only |
| insurer / bank | insurer_rep, bank_rep (`/app/partner`) | yes | web only |
| admin | super_admin, ops_admin, verification_officer, case_manager, finance_officer, support_agent, compliance_officer, content_manager, ai_supervisor | yes | web only |

## Web pages (`apps/web`, 66 routes)

**Public:** `/` · `/login` · `/register` · `/doctors` · `/doctors/[slug]` · `/hospitals` · `/hospitals/[slug]` · `/treatments` · `/treatments/[slug]` · `/insurance` · `/partners` · `/pages/[slug]` (CMS) · `/r/[code]` (referral link) · `/docs`

**Shared by all signed-in roles:** `/app` (redirects to the role's portal) · `/app/messages`, `/app/messages/[id]` · `/app/notifications` · `/app/support`, `/app/support/[id]` · `/app/settings` (MFA, sessions) · `/app/settings/integrations` (API keys, webhooks)

**Treatment-abroad cases (patient, agency, case managers):** `/app/cases` · `/app/cases/new` · `/app/cases/[id]`

**Patient** `/app/patient`: symptom-check · appointments, appointments/[id] · records, records/[id] · prescriptions · tests · insurance · financing · payments · privacy · profile

**Doctor** `/app/doctor` (today's queue): appointments, appointments/[id] (consultation) · profile

**Hospital** `/app/hospital` (quotation inbox): cases/[id] · catalogue

**Diagnostic** `/app/diagnostic` · **Agency** `/app/agency`: leads

**Affiliate** `/app/affiliate`: leads · network · wallet

**Insurer / bank** `/app/partner`

**Admin** `/app/admin`: ai · verifications · users · finance · commissions · tickets · platform · audit · cms

## Mobile screens (`apps/mobile`)

- Patient tabs: Home · Doctors · Visits · Records · Abroad
- Doctor tabs: Today · Appointments · Account
- Stack screens: `login` · `doctor/[slug]` · `appointment/[id]` · `record/[id]` · `case/new` · `case/[id]` · `symptom-check` · `prescriptions` · `notifications` · `messages` · `messages/[id]` · `consult/[id]` · `unsupported` (other roles are sent to the web)
