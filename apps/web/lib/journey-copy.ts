import type { JourneyStage } from '@medtour/shared';
import type { Lang } from './lang';

export interface StageCopy {
  id: JourneyStage;
  title: string;
  /** one short reassuring line */
  line: string;
  what: string;
  you: string;
  beside: string;
  end: string;
  cta: string;
  href: string;
}
interface JourneyCopy {
  /** row labels change with the reader, so “for you” always means the person reading */
  labels: { what: string; you: string; beside: string; patient: string; meBeside: string; end: string; step: (n: number) => string; pause: string; play: string; nav: string };
  stages: StageCopy[];
}

export const JOURNEY: Record<Lang, JourneyCopy> = {
  en: {
    labels: { what: 'What happens', you: 'For you', beside: 'For the person beside you', patient: 'For the patient', meBeside: 'For you, beside them', end: 'By the end', step: (n) => `Step ${n} of 7`, pause: 'Pause motion', play: 'Play motion', nav: 'Journey steps' },
    stages: [
      { id: 'reach_out', title: 'Reach out', line: 'You don’t have to carry the worry alone.', what: 'You say what is troubling you, in your own words. Nothing is decided yet.', you: 'Describe your symptoms, or go straight to a specialist if you know who you need.', beside: 'Sit with them while they begin. Help them remember when it started and what has changed.', end: 'You know which kind of doctor to see.', cta: 'Check symptoms', href: '/app/patient/symptom-check' },
      { id: 'understand', title: 'Understand', line: 'Stillness comes from knowing.', what: 'A doctor looks at your reports and explains what they mean.', you: 'Keep every report in one private place. You decide who may see it.', beside: 'Write down questions together, and listen for the answers they may miss.', end: 'A clear picture, and a recommendation from a doctor.', cta: 'Find a doctor', href: '/doctors' },
      { id: 'choose', title: 'Choose', line: 'Every path is lit, so you can see where it leads.', what: 'You compare accredited hospitals, packages and prices side by side.', you: 'Take your time. Ask for quotations, and choose only when you feel ready.', beside: 'Look at the same facts together. You can weigh the options; the choice stays theirs.', end: 'One hospital you both feel comfortable with.', cta: 'See hospitals', href: '/hospitals' },
      { id: 'prepare', title: 'Prepare', line: 'A steady bridge, one plank at a time.', what: 'Documents, visa, travel and payment are gathered into one list.', you: 'Tick things off as they are ready, and keep your medicines and reports with you.', beside: 'You are travelling too. Check your own passport, visa, ticket and place to stay.', end: 'Both of you ready to leave, with nothing forgotten.', cta: 'Ways to pay', href: '/insurance' },
      { id: 'treatment', title: 'Treatment', line: 'You are in caring hands.', what: 'The hospital team looks after the treatment and tells you what each day involves.', you: 'Rest, ask anything, and say when something hurts or feels wrong.', beside: 'Know the ward, the visiting hours and whom to ask. Eat, sleep and take breaks as well.', end: 'Treatment done, and a written plan for going home.', cta: 'See treatments', href: '/treatments' },
      { id: 'recover', title: 'Recover', line: 'Growth is quiet. Give it time.', what: 'Home again, with medicines, rest and follow-up visits.', you: 'Follow the plan you were given, and book your follow-up before you need it.', beside: 'Learn the medicine times and the warning signs the doctor told you to watch for.', end: 'A follow-up doctor who knows your story.', cta: 'Book a follow-up', href: '/doctors' },
      { id: 'bloom', title: 'Bloom', line: 'You walked the whole path, together.', what: 'The journey is complete, and your records stay with you.', you: 'Keep your reports and prescriptions ready for any future visit.', beside: 'You carried a lot too. Now take some time for yourself.', end: 'Your whole story in one place, whenever you need it.', cta: 'Create your account', href: '/register' },
    ],
  },
  bn: {
    labels: { what: 'কী হয়', you: 'আপনার জন্য', beside: 'যিনি আপনার পাশে আছেন তাঁর জন্য', patient: 'রোগীর জন্য', meBeside: 'আপনার জন্য, যিনি পাশে আছেন', end: 'এই ধাপ শেষে', step: (n) => `ধাপ ${'০১২৩৪৫৬৭'[n]} / ৭`, pause: 'অ্যানিমেশন থামান', play: 'অ্যানিমেশন চালু করুন', nav: 'যাত্রার ধাপ' },
    stages: [
      { id: 'reach_out', title: 'শুরু করুন', line: 'দুশ্চিন্তা একা বইতে হবে না।', what: 'কী কষ্ট হচ্ছে তা নিজের ভাষায় বলুন। এখনই কোনো সিদ্ধান্ত নিতে হবে না।', you: 'লক্ষণগুলো লিখুন, অথবা কাকে দেখাবেন জানা থাকলে সরাসরি বিশেষজ্ঞের কাছে যান।', beside: 'শুরুর সময় পাশে বসুন। কবে শুরু হয়েছে, কী বদলেছে তা মনে করতে সাহায্য করুন।', end: 'কোন ধরনের ডাক্তার দেখাতে হবে তা জানা থাকবে।', cta: 'লক্ষণ যাচাই করুন', href: '/app/patient/symptom-check' },
      { id: 'understand', title: 'বুঝে নিন', line: 'জানলে মন শান্ত হয়।', what: 'ডাক্তার আপনার রিপোর্ট দেখে তার অর্থ বুঝিয়ে বলেন।', you: 'সব রিপোর্ট এক নিরাপদ জায়গায় রাখুন। কে দেখবে, তা আপনিই ঠিক করবেন।', beside: 'একসাথে প্রশ্নগুলো লিখে রাখুন, আর যে উত্তরগুলো তাঁর কান এড়িয়ে যেতে পারে তা মন দিয়ে শুনুন।', end: 'পরিষ্কার ধারণা এবং ডাক্তারের পরামর্শ।', cta: 'ডাক্তার খুঁজুন', href: '/doctors' },
      { id: 'choose', title: 'বেছে নিন', line: 'প্রতিটি পথেই আলো, কোথায় যায় তা দেখা যায়।', what: 'স্বীকৃত হাসপাতাল, প্যাকেজ ও খরচ পাশাপাশি তুলনা করুন।', you: 'সময় নিন। কোটেশন চান, প্রস্তুত মনে হলে তবেই বেছে নিন।', beside: 'একই তথ্য একসাথে দেখুন। মতামত দিতে পারেন, তবে সিদ্ধান্ত রোগীর।', end: 'এমন একটি হাসপাতাল, যেখানে দুজনেই স্বস্তি বোধ করেন।', cta: 'হাসপাতাল দেখুন', href: '/hospitals' },
      { id: 'prepare', title: 'প্রস্তুতি', line: 'মজবুত সেতু, এক এক পা করে।', what: 'কাগজপত্র, ভিসা, ভ্রমণ ও পেমেন্ট এক তালিকায় গুছিয়ে নেওয়া হয়।', you: 'যা প্রস্তুত তা টিক দিন। ওষুধ ও রিপোর্ট সাথে রাখুন।', beside: 'আপনিও যাচ্ছেন। নিজের পাসপোর্ট, ভিসা, টিকিট ও থাকার জায়গা দেখে নিন।', end: 'দুজনেই যাওয়ার জন্য প্রস্তুত, কিছু বাদ পড়েনি।', cta: 'পেমেন্টের উপায়', href: '/insurance' },
      { id: 'treatment', title: 'চিকিৎসা', line: 'আপনি যত্নের হাতে আছেন।', what: 'হাসপাতালের দল চিকিৎসা করে এবং প্রতিদিন কী হবে তা জানায়।', you: 'বিশ্রাম নিন, যা জানতে চান জিজ্ঞেস করুন, ব্যথা বা অস্বস্তি হলে বলুন।', beside: 'ওয়ার্ড, দেখা করার সময় এবং কাকে জিজ্ঞেস করবেন জেনে রাখুন। নিজেও খান, ঘুমান, বিশ্রাম নিন।', end: 'চিকিৎসা শেষ, সাথে বাড়ি ফেরার লিখিত পরিকল্পনা।', cta: 'চিকিৎসা দেখুন', href: '/treatments' },
      { id: 'recover', title: 'সেরে ওঠা', line: 'বেড়ে ওঠা নীরবে হয়। সময় দিন।', what: 'বাড়ি ফেরা, সাথে ওষুধ, বিশ্রাম ও ফলো-আপ।', you: 'দেওয়া পরিকল্পনা মেনে চলুন, আর আগেভাগেই ফলো-আপ বুক করুন।', beside: 'ওষুধের সময় এবং ডাক্তার যেসব বিপদচিহ্ন খেয়াল রাখতে বলেছেন তা জেনে রাখুন।', end: 'এমন একজন ফলো-আপ ডাক্তার, যিনি আপনার কথা জানেন।', cta: 'ফলো-আপ বুক করুন', href: '/doctors' },
      { id: 'bloom', title: 'প্রস্ফুটিত', line: 'পুরো পথ একসাথে হেঁটেছেন।', what: 'যাত্রা সম্পূর্ণ, আপনার রেকর্ড আপনার কাছেই থাকবে।', you: 'ভবিষ্যতের জন্য রিপোর্ট ও প্রেসক্রিপশন হাতের কাছে রাখুন।', beside: 'আপনিও অনেক কিছু সামলেছেন। এবার নিজের জন্য একটু সময় নিন।', end: 'আপনার পুরো গল্প এক জায়গায়, যখনই দরকার।', cta: 'অ্যাকাউন্ট খুলুন', href: '/register' },
    ],
  },
};
