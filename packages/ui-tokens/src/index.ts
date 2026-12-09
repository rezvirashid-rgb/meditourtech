/** Design tokens shared by web (Tailwind CSS variables) and mobile (React Native StyleSheet). */
export const colors = {
  navy: '#0B2545',
  navy700: '#13315C',
  teal: '#13807A',
  turquoise: '#5EC2B7',
  turquoise100: '#E3F5F3',
  charcoal: '#1F2933',
  muted: '#52606D',
  border: '#E4E7EB',
  bg: '#FFFFFF',
  bgSoft: '#F5F7FA',
  success: '#16A34A',
  warning: '#D97706',
  error: '#DC2626',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const space = (n: number) => n * 4;
export const font = { family: 'Inter, "Noto Sans Bengali", system-ui, sans-serif', sizes: { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, hero: 40 } } as const;

/** Status → tone, shared by web and mobile status chips. */
export function statusTone(status: string): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (/^(completed|paid|succeeded|verified|approved|accepted|delivered|issued|disbursed|earned|processed|converted|booked|confirmed|closed|resolved|active)$/.test(status)) return 'success';
  if (/^(pending|requested|submitted|under_review|processing|awaiting_approval|quotes_requested|docs_pending|info_requested|needs_review|new|contacted|qualified|open|financing|patient_deciding|quotes_received|hospital_selected|in_consultation|checked_in|in_treatment|travelling|partially_refunded)$/.test(status)) return 'warning';
  if (/^(failed|rejected|cancelled|reversed|declined|expired|suspended|no_show|deny|duplicate|lost|withdrawn|refunded)$/.test(status)) return 'error';
  if (/^(draft|on_hold|unpaid)$/.test(status)) return 'neutral';
  return 'info';
}
