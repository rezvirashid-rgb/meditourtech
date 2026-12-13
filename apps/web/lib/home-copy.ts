export type Lang = 'en' | 'bn';

export const COPY = {
  en: {
    badge: 'Verified doctors · Accredited hospitals · Consent-first records',
    h1a: 'Your healing journey', h1b: 'starts with one step.',
    lead: 'From the first worry to the day you feel well again, we walk beside you — Bangladeshi specialists, secure records, and trusted hospitals in India, Thailand, Singapore, Malaysia and the UAE.',
    searchPh: 'Doctor, specialty or hospital', search: 'Search',
    jTitle: 'Seven gentle steps, one caring team', jLead: 'You never have to work out what comes next. Here is the path, and where we help along the way.',
    stages: [
      ['Reach out', 'Tell us what is worrying you. Not sure who to see? Describe your symptoms and we point you to the right specialty.', 'Check your symptoms', '/app/patient/symptom-check'],
      ['Understand', 'Meet a verified doctor by video or in the chamber. Your records stay in one safe place, shared only when you allow it.', 'Find a doctor', '/doctors'],
      ['Choose', 'Compare accredited hospitals and package prices side by side, so the decision is yours and well informed.', 'See hospitals', '/hospitals'],
      ['Prepare', 'Reports, travel, payment. Pay with bKash, Nagad, cards, insurance or a medical loan.', 'Ways to pay', '/insurance'],
      ['Treatment', 'Your hospital team looks after you, and your care team stays in touch with you and your family.', 'Treatments abroad', '/treatments'],
      ['Recover', 'Follow-up visits, prescriptions and reminders keep you supported once you are home.', 'Start your account', '/register'],
      ['Bloom', 'Feeling well again. Share your story to help the next person take their first step.', '', ''],
    ],
    tTitle: 'Begin with a health check', tLead: 'Indicative package prices published by hospitals. Final prices come with each hospital’s quotation.', pk: 'packages',
    dTitle: 'Where your journey can take you',
    trust: [
      ['Your records, your consent', 'Doctors, hospitals, insurers and banks see your documents only when you allow it. Every access is logged and visible to you.'],
      ['AI that supports clinicians', 'AI summaries are always reviewed by a doctor. It never diagnoses, prescribes or decides where you are treated.'],
      ['Verified partners', 'Doctors are checked against their BMDC registration; hospitals list their accreditations (JCI, NABH, MSQH).'],
    ],
    pTitle: 'Are you a hospital, agency, doctor or affiliate?', pBody: 'Join the network, receive qualified enquiries and track earnings transparently.', pBtn: 'Partner with us',
    begin: 'Begin your journey',
  },
  bn: {
    badge: 'যাচাইকৃত চিকিৎসক · স্বীকৃত হাসপাতাল · আপনার অনুমতিতে রেকর্ড',
    h1a: 'আপনার সুস্থতার যাত্রা', h1b: 'শুরু হয় একটি পদক্ষেপে।',
    lead: 'প্রথম দুশ্চিন্তা থেকে আবার সুস্থ হওয়ার দিন পর্যন্ত আমরা আপনার পাশে আছি — বাংলাদেশি বিশেষজ্ঞ, নিরাপদ রেকর্ড এবং ভারত, থাইল্যান্ড, সিঙ্গাপুর, মালয়েশিয়া ও সংযুক্ত আরব আমিরাতের বিশ্বস্ত হাসপাতাল।',
    searchPh: 'ডাক্তার, বিশেষত্ব বা হাসপাতাল', search: 'খুঁজুন',
    jTitle: 'সাতটি সহজ ধাপ, একটি যত্নশীল দল', jLead: 'এরপর কী করতে হবে তা নিয়ে আপনাকে ভাবতে হবে না। পথটি এখানে, আর প্রতিটি ধাপে আমরা কীভাবে সাহায্য করি তাও।',
    stages: [
      ['শুরু করুন', 'কী নিয়ে চিন্তিত তা আমাদের জানান। কোন ডাক্তার দেখাবেন বুঝতে পারছেন না? লক্ষণ লিখুন, আমরা সঠিক বিশেষত্ব দেখিয়ে দেব।', 'লক্ষণ যাচাই করুন', '/app/patient/symptom-check'],
      ['বুঝে নিন', 'ভিডিও বা চেম্বারে যাচাইকৃত ডাক্তারের সাথে দেখা করুন। আপনার রেকর্ড এক নিরাপদ জায়গায় থাকে, আপনি অনুমতি দিলেই কেবল শেয়ার হয়।', 'ডাক্তার খুঁজুন', '/doctors'],
      ['বেছে নিন', 'স্বীকৃত হাসপাতাল ও প্যাকেজের দাম পাশাপাশি তুলনা করুন, যাতে সিদ্ধান্তটি আপনার এবং জেনে-বুঝে নেওয়া হয়।', 'হাসপাতাল দেখুন', '/hospitals'],
      ['প্রস্তুতি', 'রিপোর্ট, ভ্রমণ, পেমেন্ট। বিকাশ, নগদ, কার্ড, বিমা বা মেডিকেল লোনে খরচ মেটান।', 'পেমেন্টের উপায়', '/insurance'],
      ['চিকিৎসা', 'হাসপাতালের দল আপনার যত্ন নেয়, আর আমাদের কেয়ার টিম আপনার ও পরিবারের সাথে যোগাযোগ রাখে।', 'বিদেশে চিকিৎসা', '/treatments'],
      ['সেরে ওঠা', 'ফলো-আপ ভিজিট, প্রেসক্রিপশন ও রিমাইন্ডার দেশে ফেরার পরও আপনাকে সহায়তা দেয়।', 'অ্যাকাউন্ট খুলুন', '/register'],
      ['প্রস্ফুটিত', 'আবার সুস্থ। আপনার গল্প শেয়ার করুন, যাতে পরের মানুষটি প্রথম পদক্ষেপ নিতে সাহস পায়।', '', ''],
    ],
    tTitle: 'শুরু হোক স্বাস্থ্য পরীক্ষা দিয়ে', tLead: 'হাসপাতালের প্রকাশিত আনুমানিক প্যাকেজ মূল্য। চূড়ান্ত মূল্য প্রতিটি হাসপাতালের কোটেশনে জানানো হয়।', pk: 'টি প্যাকেজ',
    dTitle: 'আপনার যাত্রা যেখানে নিয়ে যেতে পারে',
    trust: [
      ['আপনার রেকর্ড, আপনার সম্মতি', 'ডাক্তার, হাসপাতাল, বিমা কোম্পানি ও ব্যাংক আপনার নথি দেখতে পারে কেবল আপনি অনুমতি দিলে। প্রতিটি প্রবেশ নথিভুক্ত থাকে এবং আপনি দেখতে পান।'],
      ['এআই, যা চিকিৎসককে সহায়তা করে', 'এআই-এর সারসংক্ষেপ সবসময় ডাক্তার পর্যালোচনা করেন। এটি কখনো রোগ নির্ণয়, ওষুধ লেখা বা কোথায় চিকিৎসা হবে তা ঠিক করে না।'],
      ['যাচাইকৃত অংশীদার', 'ডাক্তারদের বিএমডিসি নিবন্ধন যাচাই করা হয়; হাসপাতালগুলো তাদের স্বীকৃতি (JCI, NABH, MSQH) প্রকাশ করে।'],
    ],
    pTitle: 'আপনি কি হাসপাতাল, এজেন্সি, ডাক্তার বা অ্যাফিলিয়েট?', pBody: 'নেটওয়ার্কে যোগ দিন, যোগ্য অনুসন্ধান পান এবং আয় স্বচ্ছভাবে দেখুন।', pBtn: 'আমাদের সাথে যুক্ত হন',
    begin: 'যাত্রা শুরু করুন',
  },
} as const;
