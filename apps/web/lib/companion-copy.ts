import type { Lang } from './lang';

interface Part { id: 'before' | 'there' | 'home'; title: string; line: string; help: string[]; self: string[] }
interface CompanionCopy {
  title: string; lead: string; helpLabel: string; selfLabel: string; parts: Part[];
  listTitle: string; listLead: string; listDone: (n: number, of: number) => string; list: { id: string; text: string; hint?: string }[];
  urgentTitle: string; urgent: string; privacyTitle: string; privacy: string; next: string; nextLead: string; hospitals: string; doctors: string;
}

export const COMPANION: Record<Lang, CompanionCopy> = {
  en: {
    title: 'For the person holding their hand',
    lead: 'You came to look after someone. This guide shows how to help them at each part of the journey, and how to look after yourself on the way.',
    helpLabel: 'How you can help them', selfLabel: 'For yourself',
    parts: [
      { id: 'before', title: 'Before you travel', line: 'Getting ready is easier with two.', help: ['Write down their symptoms, medicines and allergies together, in their words.', 'Go to the consultation with them if they want you there. One of you listens, the other takes notes.', 'Look at hospitals and prices side by side. Say what you think, and let them choose.', 'Keep paper copies of their reports, and a photo of each on your phone.'], self: ['Check your own passport and visa. Some countries have a separate visa for attendants, so ask the embassy early.', 'Tell your work and family how long you may be away, and allow a few extra days.', 'Pack your own medicines too.'] },
      { id: 'there', title: 'At the hospital', line: 'You don’t need to know everything. You need to know whom to ask.', help: ['On the first day, ask for the ward name, the visiting hours and the number to call at night.', 'Ask each morning what will happen today, and write it down.', 'Tell the nurses about anything that changes, even if it seems small.', 'Before leaving, ask for the discharge summary, prescriptions and the follow-up date in writing.'], self: ['Ask whether you may sleep in the room. If not, choose somewhere to stay close by.', 'Eat proper meals, and sleep when they sleep.', 'Share updates with family once a day, so your phone doesn’t take over.'] },
      { id: 'home', title: 'Back home', line: 'Recovery is slow, and that is normal.', help: ['Put the medicine times on paper, somewhere you both can see.', 'Ask the doctor which signs mean “call us today” and which mean “go to emergency now”. Keep that list by the bed.', 'Book the follow-up visit before the date the doctor gave.', 'Let them do what they safely can. It helps them feel like themselves again.'], self: ['Accept help with cooking, errands and visits.', 'Take an hour a day that is only yours.', 'If you feel low or worn out for more than two weeks, speak to a doctor. Carers need care as well.'] },
    ],
    listTitle: 'Your own travel list', listLead: 'This is for you, not for the patient. It is saved only on this device.', listDone: (n, of) => `${n} of ${of} ready`,
    list: [
      { id: 'passport', text: 'Passport', hint: 'Many countries ask for at least six months left on it' },
      { id: 'visa', text: 'Visa for yourself' },
      { id: 'ticket', text: 'Ticket, on the same trip as the patient' },
      { id: 'stay', text: 'A place to stay near the hospital' },
      { id: 'money', text: 'Money for food, transport and a few extra days' },
      { id: 'medicine', text: 'Your own medicines' },
      { id: 'phone', text: 'A phone plan that works abroad, and a charger' },
      { id: 'contact', text: 'One person at home to call if plans change' },
    ],
    urgentTitle: 'If something feels wrong', urgent: 'In the hospital, tell the nearest nurse at once. At home in Bangladesh, call 999. Don’t wait for a reply on this website.',
    privacyTitle: 'Their records stay theirs', privacy: 'You see medical documents only if the patient shows them to you. If they prefer to keep something private, that is their right, and you can still help.',
    next: 'Keep walking together', nextLead: 'Look at the next step with them.', hospitals: 'See hospitals', doctors: 'Find a doctor',
  },
  bn: {
    title: 'যিনি হাত ধরে আছেন, তাঁর জন্য',
    lead: 'আপনি কারও খেয়াল রাখতে এসেছেন। যাত্রার প্রতিটি অংশে তাঁকে কীভাবে সাহায্য করবেন, আর পথে নিজের খেয়াল কীভাবে রাখবেন, এই নির্দেশিকা তা দেখায়।',
    helpLabel: 'তাঁকে যেভাবে সাহায্য করবেন', selfLabel: 'নিজের জন্য',
    parts: [
      { id: 'before', title: 'যাওয়ার আগে', line: 'দুজনে মিলে প্রস্তুতি সহজ হয়।', help: ['তাঁর লক্ষণ, ওষুধ ও অ্যালার্জি একসাথে লিখুন, তাঁর নিজের ভাষায়।', 'তিনি চাইলে ডাক্তারের কাছে সাথে যান। একজন শুনবেন, অন্যজন লিখে রাখবেন।', 'হাসপাতাল ও দাম পাশাপাশি দেখুন। নিজের মত বলুন, সিদ্ধান্ত তাঁকে নিতে দিন।', 'রিপোর্টের কাগজের কপি রাখুন, আর প্রতিটির ছবি ফোনে রাখুন।'], self: ['নিজের পাসপোর্ট ও ভিসা দেখে নিন। কিছু দেশে রোগীর সঙ্গীর জন্য আলাদা ভিসা আছে, তাই আগেভাগে দূতাবাসে জিজ্ঞেস করুন।', 'কর্মস্থল ও পরিবারকে জানান কতদিন লাগতে পারে, কয়েক দিন বাড়তি ধরে রাখুন।', 'নিজের ওষুধও সাথে নিন।'] },
      { id: 'there', title: 'হাসপাতালে', line: 'সব জানার দরকার নেই। কাকে জিজ্ঞেস করবেন, তা জানলেই হবে।', help: ['প্রথম দিনেই ওয়ার্ডের নাম, দেখা করার সময় ও রাতে ফোন করার নম্বর জেনে নিন।', 'প্রতিদিন সকালে জিজ্ঞেস করুন আজ কী হবে, আর লিখে রাখুন।', 'কোনো পরিবর্তন দেখলে নার্সকে জানান, ছোট মনে হলেও।', 'ছাড়া পাওয়ার আগে ডিসচার্জ সামারি, প্রেসক্রিপশন ও ফলো-আপের তারিখ লিখিতভাবে চেয়ে নিন।'], self: ['রুমে রাতে থাকা যাবে কি না জিজ্ঞেস করুন। না গেলে কাছাকাছি থাকার জায়গা নিন।', 'ঠিকমতো খান, আর তিনি ঘুমালে আপনিও ঘুমান।', 'দিনে একবার পরিবারকে খবর দিন, যাতে সারাক্ষণ ফোনে থাকতে না হয়।'] },
      { id: 'home', title: 'বাড়ি ফিরে', line: 'সেরে উঠতে সময় লাগে, এটাই স্বাভাবিক।', help: ['ওষুধের সময় কাগজে লিখে দুজনেই দেখতে পান এমন জায়গায় রাখুন।', 'কোন লক্ষণে আজই ফোন করতে হবে আর কোনটিতে এখনই জরুরি বিভাগে যেতে হবে, ডাক্তারের কাছে জেনে নিন। তালিকাটি বিছানার পাশে রাখুন।', 'ডাক্তারের দেওয়া তারিখের আগেই ফলো-আপ বুক করুন।', 'নিরাপদে যা পারেন তা তাঁকে নিজে করতে দিন। এতে তিনি নিজেকে ফিরে পান।'], self: ['রান্না, কেনাকাটা বা দেখাশোনায় অন্যের সাহায্য নিন।', 'দিনে এক ঘণ্টা কেবল নিজের জন্য রাখুন।', 'দুই সপ্তাহের বেশি মন খারাপ বা খুব ক্লান্ত লাগলে ডাক্তারের সাথে কথা বলুন। যিনি যত্ন নেন, তাঁরও যত্ন দরকার।'] },
    ],
    listTitle: 'আপনার নিজের যাত্রার তালিকা', listLead: 'এটি আপনার জন্য, রোগীর জন্য নয়। কেবল এই ডিভাইসেই সংরক্ষিত থাকে।', listDone: (n, of) => `${String(of).replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c])}টির মধ্যে ${String(n).replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c])}টি প্রস্তুত`,
    list: [
      { id: 'passport', text: 'পাসপোর্ট', hint: 'অনেক দেশে অন্তত ছয় মাস মেয়াদ থাকতে হয়' },
      { id: 'visa', text: 'নিজের ভিসা' },
      { id: 'ticket', text: 'রোগীর সাথে একই যাত্রার টিকিট' },
      { id: 'stay', text: 'হাসপাতালের কাছে থাকার জায়গা' },
      { id: 'money', text: 'খাবার, যাতায়াত ও বাড়তি কয়েক দিনের টাকা' },
      { id: 'medicine', text: 'নিজের ওষুধ' },
      { id: 'phone', text: 'বিদেশে চলে এমন ফোন সংযোগ ও চার্জার' },
      { id: 'contact', text: 'পরিকল্পনা বদলালে ফোন করার মতো দেশে একজন' },
    ],
    urgentTitle: 'কিছু ঠিক মনে না হলে', urgent: 'হাসপাতালে থাকলে সাথে সাথে কাছের নার্সকে জানান। বাংলাদেশে বাড়িতে থাকলে ৯৯৯ নম্বরে ফোন করুন। এই ওয়েবসাইটে উত্তরের অপেক্ষা করবেন না।',
    privacyTitle: 'তাঁর রেকর্ড তাঁরই', privacy: 'রোগী দেখালে তবেই আপনি চিকিৎসার কাগজ দেখবেন। তিনি কিছু ব্যক্তিগত রাখতে চাইলে সেটি তাঁর অধিকার, তবু আপনি সাহায্য করতে পারেন।',
    next: 'একসাথে এগিয়ে চলুন', nextLead: 'পরের ধাপটি তাঁর সাথে দেখুন।', hospitals: 'হাসপাতাল দেখুন', doctors: 'ডাক্তার খুঁজুন',
  },
};
