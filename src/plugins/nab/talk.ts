// What is said in the New Academic Block. Teachers here are made up: a department and a chair, nobody in particular.
export type Dept = 'eee' | 'cse' | 'phy' | 'eco';

/** [the doubt, the answer] */
export const DOUBTS: Record<Dept, [string, string][]> = {
  eee: [
    ['Sir, transformer DC pe kyun nahi chalta?', 'DC mein flux badalta hi nahi, toh secondary mein voltage kahan se aayega? Bas primary garam hogi.'],
    ['Sir, star se delta kyun karte hain?', 'Star mein start, current ek tihai. Speed pakad le tab delta. EM Lab mein karke dekho.'],
    ['Sir, exam mein kya aayega?', 'Jo padhaya hai woh. Aur jo nahi padhaya, woh bhi.'],
  ],
  cse: [
    ['Sir, mera recursion rukta hi nahi.', 'Base case likha hai? Nahi? Wahi toh doubt hai.'],
    ['Sir, merge sort n log n kaise?', 'Log n levels, har level pe n kaam. Board pe wahi likha hai, peeche mudo.'],
    ['Sir, code mere laptop pe chal raha tha.', 'Toh laptop submit kar do.'],
  ],
  phy: [
    ['Sir, magnetic force kaam kyun nahi karta?', 'Force hamesha velocity ke perpendicular hai. Direction badlega, speed nahi.'],
    ['Sir, chai thandi kyun ho jaati hai?', 'Entropy. Aur tum doubt poochne mein der kar dete ho.'],
    ['Sir, practical ki reading galat aayi.', 'Reading galat nahi hoti, error bar chhota hota hai.'],
  ],
  eco: [
    ['Sir, opportunity cost kya hai?', 'Yahan aane ke liye jo neend chhodi, wahi.'],
    ['Sir, price equal to marginal cost kyun?', 'Usse zyada pe koi aur sasta bech dega. Kam pe ek aur bechna ghaata hai.'],
    ['Sir, grading relative hai kya?', 'Demand tumhari hai, supply average ki.'],
  ],
};

export const EMPTY = 'Chamber khaali hai. Professor subah nau se shaam chhe tak milte hain.';

export const XOR = [
  'A = 0, B = 0. LED band. Dono same, output zero.',
  'A = 0, B = 1. LED jal gayi! XOR sahi laga hai.',
  'A = 1, B = 0. LED phir on. Truth table match ho raha hai.',
  'A = 1, B = 1. LED band. Yeh XOR hai, OR nahi. Lab complete!',
];
export const MOTOR_ON = ['Starter dheere ghumaya. Motor ne speed pakad li: 1500 rpm.', 'Motor chalu. Lamp bank load pe hai, reading le lo.'];
export const MOTOR_OFF = 'Supply band. Ab bhi haath mat lagana, rotor ghoom raha hai.';
export const PING = ['ping hostel: 64 bytes, 2 ms. Subah ka network hai, enjoy karo.', 'ping hostel: request timed out. Kisi ne download lagaya hai.', 'ping mess: reply aaya, "Aaj paneer hai". Packet loss zero.'];
export const RACKS = ['Saari green lights. Isko chhuna mat, poora D side offline ho jayega.', 'Yahan ka AC campus ka sabse thanda kona hai.'];
export const JOB = ['Job submit ho gayi. Queue mein number 48. Aage 47 log hain.', 'Ek aur job? Pehle wali ka number abhi 46 hai.'];
export const JOB_END = ['Job killed: out of memory. Batch size aadha karo.', 'Job complete! Accuracy 51 percent. Sikka uchhaalna bhi yahi deta hai.'];

export const SHUT = ['Room band hai. Chaabi department office mein hai.', 'Andar viva chal raha hai. Baad mein aana.', 'Lock hai. Chamber wala darwaza try karo, woh khula hai.'];
export const NIGHT = 'Raat ko rooms band. Courtyard khula hai.';

export const WALK = [['Digital Lab neeche, EM Lab upar. Roz bhool jaata hoon.'], ['Courtyard mein dhoop, chamber mein doubt.'], ['CS side se EEE side, bas ek stage door.'], ['Bridge se jao, seedhi bach jayegi.']];
export const COUPLE = ['Gaana slow hai, hum aur slow.', 'Kal quiz hai. Aaj nahi sochna.', 'Pair pe pair mat rakhna yaar.', 'Uncle dekh rahe hain. Do foot door!', 'Paanch saal baad yahi yaad rahega.', 'Photo le lo koi hamari.'];
export const UNCLE = ['Yeh kya chal raha hai? Do foot ki doori!', 'Hamare zamaane mein sirf chitthi hoti thi.', 'Sabke ghar phone jaayega!', 'Gaana band karo! ... Achha, yeh wala poora hone do.', 'Hum sanskriti bachane aaye hain. Samosa bhi milega kya?'];
export const ASK_NO = ['Sorry, kal assignment due hai.', 'Tu bhai jaisa hai yaar.', 'Main toh bas snacks ke liye hoon yahan.', 'Pehle CGPA bata.'];
export const ASK_YES = 'Chalo, ek dance. Par pair pe mat chadhna.';
export const CAUGHT = 'Uncle: "Pakde gaye!" Partner bhaag gaya. Prom night, BITS style.';
export const DJ = ['Request? Line mein lago. Pehle teen log "last song" bol chuke hain.', 'Speaker ka volume warden set karke gaye hain.'];
