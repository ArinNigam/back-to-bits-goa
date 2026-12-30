// Every line the hostel says. Short Hinglish, nothing crude, no real names.

export const WAKE_LINE = 'Uth ja bhai, 9 baj gaye. Tut hai.';
export const WAKE_WHO = 'Wingie';
export const WAKE_HINT = 'Darwaze ke paas E dabao. Seedhiyan dono side wings ke beech mein hain.';
export const WAKE_HINT_TOUCH = 'Darwaze ke paas yellow button dabao. Seedhiyan dono side wings ke beech mein hain.';

export const STUDY = [
  'Aadha ghanta ghot liya. Compre ab bhi door hai.',
  'Thermo ka tut dekha. Tut ne tumhe dekha. Dono ne nazar hata li.',
  'Do sawaal ho gaye. Aaj ke liye bahut hai. Lite.',
  'Notes khole, phone uthaya, notes band kiye. Classic.',
  'Kal se pakka padhenge. Aaj bas timetable dekh liya.',
];

export const ALMIRAH = [
  'Ek saaf T-shirt bachi hai. Aaj ka kaam chal jayega.',
  'Naphthalene ki khushboo. Ghar ki yaad aa gayi.',
  'Yeh hoodie wingie ki hai. Wapas dene ka koi plan nahi.',
  'Almirah khuli rakho, monsoon mein fungus lag jaata hai.',
  'Formals ek hi jodi hai. Placement tak sambhal ke.',
];

export const LAPTOP_ON = [
  'LAN phir down hai. Classic.',
  'Teen assignments due hain. Tab band kar diya. Lite.',
  'Wing group pe 143 messages. Sab Maggi ke baare mein.',
  'Movie download 3% pe atki hai. Kal tak ho jayegi.',
  'Mess menu khola: aaj Wednesday hai toh chicken.',
];
export const LAPTOP_OFF = 'Laptop band. Aankhon ko thoda aaram.';

export const ROOM_BUCKET = ['Balti aur mug: hostel ki asli property.', 'Balti tayyar hai. Bas nahane ka mann nahi hai.', 'Is mug ne chaar semester dekhe hain.'];

export const WASH_BUCKET = [
  'Balti bhar gayi. Paani thanda hai, himmat rakho.',
  'Geyser wala nal mil gaya! Aaj kismat saath hai.',
  'Kisi ki balti yahan teen din se padi hai. Legend.',
  'Do mug paani, ho gaya nahana. Class ke liye late ho.',
];

export const BASIN = ['Muh dho liya. Ab thode insaan lag rahe ho.', 'Brush kar liya. Mess ki chai ab alag hi lagegi.', 'Sheeshe mein dekha: raat bhar jaage ho, dikh raha hai.'];

export const COOLER = ['Thanda paani. Cooler aaj mood mein hai.', 'Bottle bhar li. Goa ki garmi mein yahi sahara hai.', 'Cooler ka paani aaj gunguna hai. Yaani sab normal.'];

export const MIRROR = ['Baal theek kar liye. Ekdum hero.', 'Sheesha keh raha hai: so ja bhai.', 'Yeh T-shirt kal bhi pehni thi. Koi nahi dekhega.'];

export const BED_BLOCKED = 'Abhi neend nahi aa rahi.';
export const NAP_TO_EVENING = 'Dopahar ki neend. Aankh khuli toh shaam ho chuki thi.';
export const NAP_TO_MORNING = 'Subah ho gayi. Fan ab bhi full pe hai.';

export const KNOCKS: Record<number, string[]> = {
  214: ['Kaun hai? So raha hoon bhai, baad mein aa.', 'Bhai Sunday hai. Sone de.'],
  215: ['Notes chahiye toh kal. Aaj lite.', 'Andar aa... ruk, lock andar se hai. Mess mein milte hain.'],
  216: ['Maggi nahi hai mere paas. Sach mein.', 'Charger chahiye? Darwaze ke neeche se nahi aayega.'],
  218: ['', 'Do minute... nahi, do ghante. So raha hoon.'],
  219: ['Meri neeli chappal mili kya? Left wali?', 'QT pe cricket hai paanch baje. Aa jana.'],
};
export const KNOCK_SILENT = 'Koi jawab nahi. Shayad LT mein hai. Ya so raha hai.';
export const KNOCK_NAMES: Record<number, string> = { 214: 'Room 214', 215: 'Room 215', 216: 'Room 216', 218: 'Room 218', 219: 'Room 219' };

export const NOTICE = {
  title: 'Notice Board, AH-2',
  text: 'Corridor ka notice board. Aadhe notice pichhle semester ke hain.',
  lines: [
    'Hostel in-time: 10:30 pm',
    'Late aaye toh: gate pe register',
    'Breakfast: 7:30 - 9:30',
    'Lunch: 12:00 - 2:15',
    'Snacks: 5:00 - 6:00',
    'Dinner: 7:30 - 9:30',
    'Night canteen: 11 pm - 2 am',
    'QT cricket: Sunday 5 pm',
    'Lost: ek neeli chappal (left), Room 219',
    'Common room TV: remote attendant ke paas',
  ],
};

export const TODO = {
  title: 'To do',
  text: 'Whiteboard, apni hi likhawat mein.',
  lines: ['Thermo tut: 9 am !!', 'Laundry uthana hai', 'Mess rebate form', 'Ghar pe call', 'Compre ki tayyari: kal se'],
};

export function windowLine(hours: number): string {
  if (hours < 5.5) return 'Bahar andhera hai. Sirf corridor ki tube light jal rahi hai.';
  if (hours < 9.5) return 'Khidki se A-Mess dikh raha hai. Breakfast 9:30 tak hai, bhaago.';
  if (hours < 12) return 'Dhoop tez ho gayi. Breakfast toh gaya.';
  if (hours < 17) return 'Dopahar ki Goa wali dhoop. Parda kheench lo.';
  if (hours < 19.2) return 'Shaam ki roshni. Lawns pe log nikal aaye hain.';
  return 'Raat ho gayi. Door kahin se guitar ki awaaz aa rahi hai.';
}

export const FAN_LABELS = ['off', '1', '2', 'full'];

// ---------------------------------------------------------------------------------------------- common room

export const TV_REMOTE = [
  'Remote attendant ke paas hai. Jo chal raha hai wahi dekho.',
  'Button bhi toot gaya hai. Remote maango, attendant so raha hoga.',
  'Channel nahi badlega. Poori wing match dekh rahi hai.',
];
export const TV_OFF = ['TV band hai. Remote attendant ke paas, shaam ko milega.', 'Shaam ko chalta hai. Abhi remote attendant ke paas hai.'];

export const MAT_NIGHT = ['Aa baith. Agli baazi mein patte baant dete hain.', 'Thoda khisak ke baith. Teen patti ya rummy?', 'Baith ja. Kal ki class ka mat soch.'];
export const MAT_DAY = ['Gadda wahi, chadar wahi. Bas wingies raat ko aayenge.', 'Fan ke neeche, gadde pe. Do minute, bas.'];

export const TT_INVITE = ['Aa ja, ek game. Paanch point tak.', 'Bat utha. Haarne wala Maggi khilayega.', 'Chal, table khaali hai. Serve teri.'];

export const CARROM_POT = ['Goti gayi! Ek aur maar.', 'Seedha pocket mein. Haath set hai aaj.', 'Kya cut tha! Ek goti andar.'];
export const CARROM_MANY = 'Ek shot mein do! Yeh toh luck tha, maan le.';
export const CARROM_MISS = ['Bas chhoo ke nikal gayi.', 'Powder kam hai board pe. Bahana ready hai.', 'Miss. Striker theek se pakad.', 'Pocket ke muh pe ruk gayi. Uff.'];
export const CARROM_FOUL = 'Striker hi pocket mein! Foul.';
export const CARROM_CLEAR = 'Board saaf! Gotiyan phir se laga di.';

/** what the wingies in the common room say when talked to */
export const COMMON_PEOPLE: Record<string, string[]> = {
  cards_a: ['Patte dekh mat, chaal chal.', 'Bas last game. Yeh paanchvi baar bola hai.', 'Kal quiz hai? Kal ki kal dekhenge.'],
  cards_b: ['Jo haarega woh night canteen se chai laayega.', 'Isne phir se ikka chhupaya hai, pakka.', 'Lite le, compre abhi door hai.'],
  phone: ['Ek reel bas. Do ghante ho gaye.', 'Yahan net corridor se behtar aata hai.', 'Bhai yeh wali dekh... ruk, load ho rahi hai.'],
  tt_w: ['Paanch point ka game. Agla number tera.', 'Bat ka rubber nikal raha hai, phir bhi jeet lunga.', 'Net touch tha! Phir se.'],
  tt_e: ['Spin samajh nahi aata toh side ho ja.', 'Gend table ke neeche gayi toh tu uthayega.', 'Deuce! Koi hilna mat.'],
  striker: ['Queen ke peeche pada hoon. Cover chahiye.', 'Board pe powder khatam hai. Kisi ke paas talcum hai?', 'Ek shot aur, phir tu khel.'],
};

export const COPY_COMMON = 'Yeh tumhare hostel ka common room nahi hai. AH-2 wala andar se khula hai.';
