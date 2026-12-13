/** Turns a hospital's raw list of package inclusions into groups a patient can read. */
export const TEST_GROUPS = ['consult', 'heart', 'cancer', 'imaging', 'genes', 'lab', 'other'] as const;
export type TestGroup = (typeof TEST_GROUPS)[number];
export type PackageFocus = 'heart' | 'cancer' | 'genes' | 'full_body';
export type PackageAudience = 'women' | 'men' | 'anyone';

const LAB = /blood|\bcbc\b|ha?emogram|ha?emoglobin|sugar|glucose|hba[1i]c|hb a1|lipid|cholesterol|lipoprotein|kidney|renal|creatinine|\burea\b|uric|liver|\bsgot\b|alkaline|albumin|bilirubin|thyroid|\btsh\b|\bfree t[34]\b|\bt[34]\b|vitamin|calcium|electrolyte|hbsag|hepatitis|hcv|\bhiv\b|syphilis|vdrl|urine|stool|\besr\b|erythrocyte|cortisol|ferritin/i;

/** First match wins, so the order matters. */
const RULES: [TestGroup, RegExp][] = [
  ['lab', /^(additional )?blood tests?\b/i],
  ['cancer', /tumou?r|cancer|\bcea\b|fetoprotein|\bafp\b|ca[ -]*125|\bpsa\b|pap smear|\bhpv\b|mammogra|occult/i],
  ['heart', /\becg\b|\bekg\b|electrocardio|echocardio|stress test|cardiolog|angiogram|calcium scor/i],
  ['lab', LAB],
  ['genes', /ancestry|admixture|^nutrition$|^personality$|skin health|fitness and sports|weight management|^bone health$|risk assessment|^allergies$|^immunity$|drug response|genetic|\bgenes?\b/i],
  ['imaging', /x-?ray|ultraso|\bct\b|\bmri\b|\bscan\b|dexa/i],
  ['consult', /consult|examination|vital signs|vision|audiogram|physical/i],
];

const MORE = /^\+\s*(\d+)\s*more$/i;
const NOTE = /fasting (is )?required|no fasting|years? & above/i;

export function groupOf(item: string): TestGroup {
  return RULES.find(([, re]) => re.test(item))?.[0] ?? 'other';
}

export interface PackageSummary {
  groups: { group: TestGroup; items: string[] }[];
  /** tests we know by name */
  listed: number;
  /** tests the hospital includes that we hold only as a number */
  unlisted: number;
  /** preparation notes that arrived mixed in with the tests */
  notes: string[];
  audience: PackageAudience;
  focus: PackageFocus[];
}

export function summarisePackage(p: { name: string; inclusions: string[]; treatment?: { slug: string; name: string } | null }): PackageSummary {
  const by = new Map<TestGroup, string[]>();
  const notes: string[] = [];
  const seen = new Set<string>();
  let unlisted = 0;
  for (const raw of p.inclusions) {
    const item = raw.trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    const more = MORE.exec(item);
    if (more) unlisted += Number(more[1]);
    else if (NOTE.test(item)) notes.push(item);
    else {
      const g = groupOf(item);
      by.set(g, [...(by.get(g) ?? []), item]);
    }
  }
  const groups = TEST_GROUPS.filter((g) => by.has(g)).map((group) => ({ group, items: by.get(group)! }));
  const label = `${p.name} ${p.treatment?.name ?? ''}`;
  const audience: PackageAudience = /\b(female|wom[ae]n)/i.test(p.name) ? 'women' : /\b(male|m[ae]n)\b/i.test(p.name) ? 'men' : /\bwomen/i.test(label) ? 'women' : /\bmen/i.test(label) ? 'men' : 'anyone';
  const named = p.name.replace(/without stress test/i, '');
  const focus: PackageFocus[] = [];
  // a resting ECG is routine; these are what make a package a heart package
  if (/cardio|heart|stress test|angiogram/i.test(named) || p.inclusions.some((i) => /stress test|cardiolog|angiogram|echocardio/i.test(i))) focus.push('heart');
  if (/cancer|lung/i.test(p.name) || by.has('cancer')) focus.push('cancer');
  if (/\bgenes?\b|genetic|dna/i.test(p.name) || by.has('genes')) focus.push('genes');
  if (/full body|whole.?body/i.test(label)) focus.push('full_body');
  return { groups, listed: groups.reduce((n, g) => n + g.items.length, 0), unlisted, notes, audience, focus };
}
