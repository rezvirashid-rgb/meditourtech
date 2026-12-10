export const ROLES = [
  'super_admin',
  'ops_admin',
  'verification_officer',
  'case_manager',
  'finance_officer',
  'support_agent',
  'compliance_officer',
  'content_manager',
  'ai_supervisor',
  'patient',
  'doctor',
  'doctor_assistant',
  'nurse',
  'affiliate',
  'hospital_admin',
  'intl_patient_coordinator',
  'quotation_officer',
  'diagnostic_admin',
  'lab_operator',
  'agency_owner',
  'agent',
  'sub_agent',
  'insurer_rep',
  'bank_rep',
] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: Role[] = [
  'super_admin',
  'ops_admin',
  'verification_officer',
  'case_manager',
  'finance_officer',
  'support_agent',
  'compliance_officer',
  'content_manager',
  'ai_supervisor',
];

export const ORG_TYPES = ['hospital', 'diagnostic_centre', 'agency', 'insurer', 'bank', 'corporate', 'platform'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

/** Roles that must enrol TOTP MFA before accessing sensitive data. */
export const MFA_REQUIRED_ROLES: Role[] = [...STAFF_ROLES, 'doctor', 'hospital_admin', 'agency_owner', 'insurer_rep', 'bank_rep'];

export type Portal =
  | 'patient'
  | 'doctor'
  | 'hospital'
  | 'diagnostic'
  | 'agency'
  | 'affiliate'
  | 'insurer'
  | 'bank'
  | 'admin';

export function portalForRole(role: Role): Portal {
  if (STAFF_ROLES.includes(role)) return 'admin';
  switch (role) {
    case 'patient':
      return 'patient';
    case 'doctor':
    case 'doctor_assistant':
    case 'nurse':
      return 'doctor';
    case 'hospital_admin':
    case 'intl_patient_coordinator':
    case 'quotation_officer':
      return 'hospital';
    case 'diagnostic_admin':
    case 'lab_operator':
      return 'diagnostic';
    case 'agency_owner':
    case 'agent':
    case 'sub_agent':
      return 'agency';
    case 'affiliate':
      return 'affiliate';
    case 'insurer_rep':
      return 'insurer';
    case 'bank_rep':
      return 'bank';
    default:
      return 'patient';
  }
}
