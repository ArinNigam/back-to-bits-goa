// What people say while they take pictures. {he|she} forms are resolved for whoever speaks (core/gender.ts).
/** the one with the phone, before the click */
export const READY = [
  'Ready? Teen, do, ek... smile!',
  'Thoda left! Dome kat raha hai.',
  'Aur paas aao yaar, frame mein nahi aa rahe.',
  'Ruk ruk, light aane de. Haan, ab!',
  'Ek aur, iss baar aankhein khuli rakhna!',
];
export const READY_ELSEWHERE = [
  'Ready? Teen, do, ek... smile!',
  'Aur paas aao yaar, frame mein nahi aa rahe.',
  'Ruk ruk, light aane de. Haan, ab!',
  'Ek aur, iss baar aankhein khuli rakhna!',
  'Hilo mat! Bas ek second.',
];
/** the ones in front of it */
export const POSING = ['Jaldi kar yaar, hasi atak gayi hai!', 'Peace sign dono haath se ya ek se?', 'Mera wala side accha hai, udhar se le.', 'Kitni photo {lega|legi}? Class bhi hai.'];
/** round the phone */
export const LOOKING = ['Isme meri aankhein band hain. Dobara!', 'Yeh wali! Yeh seedha story pe.', 'Group pe daal de abhi, warna bhool jaoge.', 'Arre mast aayi hai yaar!', 'Isko DP bana {raha|rahi} hoon main.'];
/** when the player talks to them */
export const TALK: Record<string, string[]> = {
  b_dome: ['Pehle din bhi yahin photo li thi, Dome ke saamne.', 'Ghar wale har baar Dome wali photo hi maangte hain.', 'Main toh har sem yahan ek photo {leta|leti} hoon.'],
  main_gate: ['Gate ki deewar ke saamne pehli photo, yeh toh rule hai.', 'Papa ko bhejni hai: "pahunch {gaya|gayi}".', 'Dono taraf naam likha hai, par sab isi taraf photo lete hain.'],
  central_lawns: ['Sunset aur lawns, isse accha background kahan milega?', 'Bas paanch minute ki light hai, phir andhera.', 'Yeh filter nahi hai, asli Goa ka aasman hai.'],
  library: ['Library ke saamne photo, taaki lage ki padhte hain.', 'Andar {jaata|jaati} nahi hoon, bas photo {leta|leti} hoon.', 'Yeh curve wali building photo mein mast aati hai.'],
  d_spine: ['Raat ko Spine ki lights mein photo alag hi aati hai.', 'Yeh poore campus ki sabse sundar jagah hai, sach mein.', 'Seedhi line mein lights, bas khade ho jao.'],
};
/** when the airliner comes over */
export const PLANE = [
  'Oye upar dekh! Kitna neeche aa raha hai!',
  'Har baar {dekhta|dekhti} hoon, har baar video {banata|banati} hoon.',
  'Ruk ruk, plane aa raha hai, video {leta|leti} hoon!',
  'Bas do minute mein Dabolim. Ghar ki yaad aa gayi.',
  'Itna paas, lagta hai haath hila doon toh pilot dekh lega!',
];
