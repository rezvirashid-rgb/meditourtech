import type { PackageAudience, PackageFocus, TestGroup } from '@medtour/shared';
import type { Lang } from './lang';

const en = {
  nav: { doctors: 'Find doctors', hospitals: 'Hospitals abroad', treatments: 'Treatments', companions: 'For companions', insurance: 'Insurance & financing', partners: 'Partners', signIn: 'Sign in', start: 'Get started', dashboard: 'My dashboard', menu: 'Menu', close: 'Close menu' },
  groups: { consult: 'Doctor and physical check', heart: 'Heart', cancer: 'Cancer screening', imaging: 'Scans and X-rays', genes: 'Genes and wellbeing', lab: 'Blood, urine and stool', other: 'Other' } as Record<TestGroup, string>,
  audience: { women: 'For women', men: 'For men', anyone: 'For anyone' } as Record<PackageAudience, string>,
  audienceAll: 'Everyone',
  focus: { heart: 'Heart', cancer: 'Cancer screening', genes: 'Genes', full_body: 'Full body' } as Record<PackageFocus, string>,
  focusAll: 'All checks',
  pk: {
    title: 'Packages', who: 'Who is it for?', what: 'What should it check?', sort: 'Order', low: 'Lowest price first', high: 'Highest price first',
    count: (n: number, of: number) => (n === of ? `${n} ${n === 1 ? 'package' : 'packages'}` : `${n} of ${of} packages`),
    none: 'No package matches these choices.', clear: 'Show all packages',
    tests: (n: number) => `${n} ${n === 1 ? 'test' : 'tests'} listed`, more: (n: number) => `${n} more, confirmed in the quotation`,
    see: 'See what is included', note: 'Before you go', ask: 'Ask for a quotation', stay: (n: number) => `About ${n} days`,
    compare: 'Compare', inCompare: 'Comparing', full: 'You can compare up to three', bar: (n: number) => (n < 2 ? 'Pick one more to compare' : `${n} packages ready to compare`), open: 'Compare side by side', reset: 'Clear', close: 'Close',
    price: 'Price', hospital: 'Hospital', forWhom: 'Who it is for', notIncluded: 'Not included', dash: 'Not listed',
    about: (s: string) => `about ${s}`, fx: 'Taka amounts use indicative exchange rates and are for comparison only. The final price comes only from the hospital’s written quotation.',
    focusNote: 'Filters use the tests we have on file. Some lists are incomplete, so ask the hospital if a test matters to you.',
  },
  hospital: {
    journey: 'Your journey here', journeyLead: 'What happens once you choose this hospital.', about: 'About the hospital', departments: 'Departments', services: 'For international patients',
    ask: 'Ready to ask?', askLead: 'Open a case and our team helps you collect documents and request quotations. You decide nothing yet.', askBtn: 'Start a case', beds: 'beds', back: 'All hospitals',
    with: 'Coming with someone?', withLead: 'See what to bring, where to be and how to look after yourself.', withBtn: 'Guide for companions', accredited: 'Accreditation',
  },
  hospitals: { title: 'Hospitals abroad', lead: 'Accredited hospitals, shown side by side. Your records are shared with a hospital only when you allow it.', all: 'All countries', country: 'Country', packages: (n: number) => `${n} packages`, see: 'Visit', none: 'No hospitals match these choices.', clear: 'Show all hospitals' },
  treatments: { title: 'What would you like checked?', lead: 'Choose a check to see prices at every hospital that offers it. A doctor decides whether a treatment is right for you.', back: 'All treatments', across: 'Compare hospitals for this check' },
};
type PagesCopy = typeof en;

const d = (n: number) => String(n).replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c]);
const bn: PagesCopy = {
  nav: { doctors: 'ডাক্তার খুঁজুন', hospitals: 'বিদেশে হাসপাতাল', treatments: 'চিকিৎসা', companions: 'সঙ্গীদের জন্য', insurance: 'বিমা ও অর্থায়ন', partners: 'অংশীদার', signIn: 'সাইন ইন', start: 'শুরু করুন', dashboard: 'আমার ড্যাশবোর্ড', menu: 'মেনু', close: 'মেনু বন্ধ করুন' },
  groups: { consult: 'ডাক্তার ও শারীরিক পরীক্ষা', heart: 'হৃদ্‌যন্ত্র', cancer: 'ক্যান্সার স্ক্রিনিং', imaging: 'স্ক্যান ও এক্স-রে', genes: 'জিন ও সুস্থতা', lab: 'রক্ত, প্রস্রাব ও মল', other: 'অন্যান্য' },
  audience: { women: 'নারীদের জন্য', men: 'পুরুষদের জন্য', anyone: 'সবার জন্য' },
  audienceAll: 'সবাই',
  focus: { heart: 'হৃদ্‌যন্ত্র', cancer: 'ক্যান্সার স্ক্রিনিং', genes: 'জিন', full_body: 'পুরো শরীর' },
  focusAll: 'সব পরীক্ষা',
  pk: {
    title: 'প্যাকেজ', who: 'কার জন্য?', what: 'কী পরীক্ষা করাতে চান?', sort: 'সাজান', low: 'কম দাম আগে', high: 'বেশি দাম আগে',
    count: (n, of) => (n === of ? `${d(n)}টি প্যাকেজ` : `${d(of)}টির মধ্যে ${d(n)}টি প্যাকেজ`),
    none: 'এই পছন্দের সাথে কোনো প্যাকেজ মেলেনি।', clear: 'সব প্যাকেজ দেখুন',
    tests: (n) => `${d(n)}টি পরীক্ষা তালিকায় আছে`, more: (n) => `আরও ${d(n)}টি, কোটেশনে নিশ্চিত করা হবে`,
    see: 'কী কী আছে দেখুন', note: 'যাওয়ার আগে', ask: 'কোটেশন চান', stay: (n) => `প্রায় ${d(n)} দিন`,
    compare: 'তুলনা করুন', inCompare: 'তুলনায় আছে', full: 'একসাথে তিনটি পর্যন্ত তুলনা করা যায়', bar: (n) => (n < 2 ? 'তুলনার জন্য আরেকটি বেছে নিন' : `${d(n)}টি প্যাকেজ তুলনার জন্য প্রস্তুত`), open: 'পাশাপাশি তুলনা করুন', reset: 'মুছুন', close: 'বন্ধ করুন',
    price: 'দাম', hospital: 'হাসপাতাল', forWhom: 'কার জন্য', notIncluded: 'অন্তর্ভুক্ত নয়', dash: 'তালিকায় নেই',
    about: (s) => `প্রায় ${s}`, fx: 'টাকার অঙ্ক আনুমানিক বিনিময় হারে, কেবল তুলনার জন্য। চূড়ান্ত দাম কেবল হাসপাতালের লিখিত কোটেশনে জানানো হয়।',
    focusNote: 'আমাদের কাছে থাকা পরীক্ষার তালিকা থেকে বাছাই করা হয়। কিছু তালিকা অসম্পূর্ণ, তাই কোনো পরীক্ষা জরুরি হলে হাসপাতালকে জিজ্ঞেস করুন।',
  },
  hospital: {
    journey: 'এখানে আপনার যাত্রা', journeyLead: 'এই হাসপাতাল বেছে নেওয়ার পর যা যা হয়।', about: 'হাসপাতাল সম্পর্কে', departments: 'বিভাগ', services: 'বিদেশি রোগীদের জন্য',
    ask: 'জিজ্ঞেস করতে চান?', askLead: 'একটি কেস খুলুন। কাগজপত্র গোছানো ও কোটেশন চাইতে আমাদের দল সাহায্য করবে। এখনই কোনো সিদ্ধান্ত নিতে হবে না।', askBtn: 'কেস শুরু করুন', beds: 'শয্যা', back: 'সব হাসপাতাল',
    with: 'কেউ সাথে যাচ্ছেন?', withLead: 'কী সাথে নেবেন, কোথায় থাকবেন আর নিজের খেয়াল কীভাবে রাখবেন দেখুন।', withBtn: 'সঙ্গীদের নির্দেশিকা', accredited: 'স্বীকৃতি',
  },
  hospitals: { title: 'বিদেশে হাসপাতাল', lead: 'স্বীকৃত হাসপাতাল, পাশাপাশি। আপনি অনুমতি দিলে তবেই আপনার রেকর্ড কোনো হাসপাতালকে দেখানো হয়।', all: 'সব দেশ', country: 'দেশ', packages: (n) => `${d(n)}টি প্যাকেজ`, see: 'দেখুন', none: 'এই পছন্দের সাথে কোনো হাসপাতাল মেলেনি।', clear: 'সব হাসপাতাল দেখুন' },
  treatments: { title: 'কী পরীক্ষা করাতে চান?', lead: 'একটি পরীক্ষা বেছে নিন, যেসব হাসপাতালে তা হয় তাদের দাম দেখুন। কোন চিকিৎসা আপনার জন্য ঠিক, তা ডাক্তার জানাবেন।', back: 'সব চিকিৎসা', across: 'এই পরীক্ষার জন্য হাসপাতাল তুলনা করুন' },
};
export const PAGES: Record<Lang, PagesCopy> = { en, bn };
