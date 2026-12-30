// What the professor says. One of these sets is picked per class.
export const LECTURES: Record<string, string[][]> = {
  lt1: [
    ['Aaj ka topic simple hai. Bas dhyan mat hatana.', 'Yeh step trivial hai, khud kar lena.', 'Quiz 2 Friday ko hai. Portion? Sab kuch.'],
    ['Peeche waale, awaaz aa rahi hai? Nahi? Accha hai.', 'Shortest Remaining Time: jaise yeh class, khatam hi nahi hoti.', 'Any doubts? No? Good, quiz mein dekhte hain.'],
    ['8:07 ho gaye, darwaza band kar do.', 'Yeh derivation compre mein pakka aayegi. Shayad.', 'Last row, uth jao. Class khatam hone waali hai.'],
  ],
  lt2: [
    ['Projector ko chhodo, board pe karte hain.', 'Semicolon bhool gaye? Zero marks.', 'Yeh code mere laptop pe chalta hai.'],
    ['Attendance sheet ghoom rahi hai. Ek hi sign karna.', 'Loop 8 se 9 tak chalega. Neend 8 se 9 tak nahi.', 'Baaki tutorial mein dekh lena.'],
    ['Yeh billi kisne banayi hai board pe?', 'Chalo, acchi billi hai. Rehne do.', 'Agli class mein isi se shuru karenge.'],
  ],
};

export const NIGHT_LINE = 'LT raat 9 se subah 7 tak band. Itni raat ko toh prof bhi lite le rahe hain.';
export const COPY_LINE = 'Aaj yahan class nahi hai, chaabi security ke paas hai. LT-1 ya LT-2 try karo.';

// ---------------------------------------------------------------- the DLTs along the D-Spine (see dlt.ts)
export const DLT_LECTURES: string[][] = [
  ['AC thoda kam karo, sab so jaoge.', 'Yeh slide drive pe hai. Drive ka link? Slide pe hai.', 'Agla lecture extra class hai. Saturday, 8 baje.'],
  ['Seat number dekh ke baitho, quiz isi order mein hoga.', 'Yeh proof do line ka hai. Agle paanch board bhar jayenge.', 'Mic band hai? Koi baat nahi, main zor se bolunga.'],
  ['Laptop band. Haan, last row bhi.', 'Is topic se compre mein ek sawaal pakka.', 'Any doubts? No? Good, quiz mein dekhte hain.'],
];

export const DLT_STUDY: string[][] = [
  ['Bhai, pen hai extra?', 'Yeh wala tut solve hua kya?', 'Domino\'s chalein? Bas aadha ghanta.'],
  ['Shhh. Peeche group study chal rahi hai.', 'Kitna syllabus bacha? Mera poora.', 'Charger wali seat mil gayi, jeet gaye.'],
];

export const DLT_STUDENTS = [
  'Sir, slides upload kar denge?',
  'Bas attendance ke liye baithe hain.',
  'AC itna tez kyun hai yahan?',
  'Yeh formula quiz mein aayega kya?',
  'DLT ki seats LT se toh achhi hain.',
  'Class ke baad D-Mess ya Domino\'s?',
];

export const DLT_STUDYING = [
  'Dheere bolo, sab padh rahe hain.',
  'Raat bhar khula hai, aaram se baitho.',
  'Compre ka portion dekha? Mat dekho.',
  'Library full thi, isliye yahan.',
];

export const DLT_NIGHT = 'Raat 9 ke baad yeh DLT band. DLT-6 khula hai, wahan 6 se 6 padh sakte ho.';

/** what the player hears at the doors that never open */
export const DLT_SHUT: Record<string, string> = {
  5: 'DLT-5 band hai, andar projector theek ho raha hai. Bagal mein DLT-6 khula hai.',
  8: 'DLT-8 lock hai, aaj koi class nahi. Saamne DLT-7 mein dekh lo.',
  10: 'DLT-10 ki chaabi security ke paas hai. Saamne DLT-9 dekh lo.',
};

/** the professor in front of a DLT, when spoken to */
export const PROF_AFTER = ['Attendance ke baad milo.', 'Any doubts? No? Good, quiz mein dekhte hain.'];
