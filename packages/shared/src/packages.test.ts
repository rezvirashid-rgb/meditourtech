import { describe, expect, it } from 'vitest';
import { groupOf, summarisePackage } from './packages';

const t = { slug: 'x', name: 'Full Body Health Check' };

describe('package summary', () => {
  it('groups tests by what a patient would call them', () => {
    expect(groupOf('Lipid profile')).toBe('lab');
    expect(groupOf('Electrocardiogram (EKG)')).toBe('heart');
    expect(groupOf('Tumour markers: CEA for GI cancer AFP for liver cancer')).toBe('cancer');
    expect(groupOf('Ultrasonogram of the abdomen (Screening)')).toBe('imaging');
    expect(groupOf('Clinical examination and consultation by cardiologist')).toBe('heart');
    expect(groupOf('Vision test')).toBe('consult');
    expect(groupOf('Ancestry discovery')).toBe('genes');
    expect(groupOf('Coronavirus risk assessment')).toBe('genes');
    expect(groupOf('Refreshment voucher')).toBe('other');
  });
  it('never loses a test: unknown ones go to Other, cut-off ones are counted', () => {
    const s = summarisePackage({ name: 'Check', inclusions: ['Refreshment voucher', 'HbA1c', 'hba1c', '+14 more', 'Overnight fasting required'], treatment: t });
    expect(s.listed).toBe(2);
    expect(s.unlisted).toBe(14);
    expect(s.notes).toEqual(['Overnight fasting required']);
    expect(s.groups.map((g) => g.group)).toEqual(['lab', 'other']);
  });
  it('tells women’s packages from men’s', () => {
    const of = (name: string, treatment = t) => summarisePackage({ name, inclusions: [], treatment }).audience;
    expect(of('Executive Female Check-up')).toBe('women');
    expect(of('Executive Male Check-up')).toBe('men');
    expect(of('Whole Body Check')).toBe('anyone');
    expect(of('Vitality', { slug: 'w', name: 'Women’s Health Check' })).toBe('women');
    expect(of('Vitality', { slug: 'm', name: 'Men’s Health Check' })).toBe('men');
  });
  it('does not call a package without a stress test a heart package', () => {
    const focus = (name: string) => summarisePackage({ name, inclusions: ['Resting ECG'], treatment: { slug: 'm', name: 'Men’s Health Check' } }).focus;
    expect(focus('Holistic Male Without Stress Test')).toEqual([]);
    expect(summarisePackage({ name: 'Holistic', inclusions: ['Biological age'], treatment: t }).focus).not.toContain('genes');
    expect(focus('Executive Health Check With Stress Test (Male)')).toEqual(['heart']);
  });
});
