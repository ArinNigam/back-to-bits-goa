// Things placed by hand: the collectibles, the pages of notes on the lawns, and the lines a postcard can carry.
// Every position here is walked to by the bot in tests/modes_check.mjs. People and names are made up.

export interface Item {
  id: string;
  x: number;
  z: number;
  title: string;
  /** one line for the album and the toast */
  text: string;
  /** the place it lies near: the album's hint, and where "show on map" leads */
  near: string;
}

export const ITEMS: Item[] = [
  // ---- hostels and the A side
  { id: 'bucket', x: 18.8, z: -68.63, near: 'ah2', title: 'Naam wali balti', text: 'Marker se naam likha tha. Phir bhi teen din washroom se gayab rahi.' },
  { id: 'mess_coupon', x: 8.87, z: -55.37, near: 'a_mess', title: 'Sunday special ka coupon', text: 'Expiry: pichhla hafta. Jeb se aaj nikla.' },
  { id: 'charger', x: 49.6, z: -104.4, near: 'ah1', title: 'Wingie ka charger', text: '"Do minute ke liye" liya tha. Do semester ho gaye.' },
  { id: 'gaza_bill', x: -59.13, z: -39.05, near: 'gaza', title: 'Gaza ka hisaab', text: 'Cheese palti pav, do chai. Neeche likha hai: "baad mein de dunga".' },
  { id: 'umbrella', x: -125, z: 16.87, near: 'a_spine', title: 'Ulti chhatri', text: 'Goa ki pehli baarish mein hi palat gayi thi. A-Spine ne bachaya.' },
  { id: 'taala', x: -111, z: 61.77, near: 'ah4', title: 'Almirah ka taala', text: 'First day kit ka teesra taala. Chaabi pehle hi hafte kho gayi.' },
  { id: 'candle', x: 17.8, z: 39.71, near: 'central_lawns', title: 'Birthday ki mombatti', text: 'Raat 12 baje, Lawns pe cake. Aadha khaya, aadha chehre pe.' },
  { id: 'spoon', x: 77.11, z: 69.53, near: 'c_mess', title: 'Mess ka chammach', text: 'Room tak kaise pahunchta tha, aaj tak koi nahi jaanta.' },
  // ---- library, food street, Dome
  { id: 'id_card', x: 255.37, z: -50.77, near: 'library', title: 'Khoya hua ID card', text: 'Lib ke paas gira tha. Photo mein first year ka chehra, pehchaanna mushkil.' },
  { id: 'coke_float', x: 263.5, z: -31.13, near: 'library', title: 'Coke float ka glass', text: 'Mongi wala. Dukaan chali gayi, swaad yaad hai.' },
  { id: 'fk_token', x: 258.28, z: -15.61, near: 'food_king', title: 'FK ka token 47', text: 'Number pukara gaya tha. Gappon mein kisi ne suna hi nahi.' },
  { id: 'sub_wrapper', x: 285.3, z: -49, near: 'subspot', title: 'Veg sub ka wrapper', text: 'Lib se nikle, laal table pe baithe. Ghot ka inaam.' },
  { id: 'pendrive', x: 309.03, z: -72.62, near: 'cc_labs', title: 'Pen drive', text: 'Andar ek hi file: final_final_v3.zip. Submission 11:59 ka tha.' },
  { id: 'frisbee', x: 166.52, z: -110.65, near: 'flag_lawns', title: 'Flag Lawns ki frisbee', text: 'Shaam ki hawa mein hamesha jhande ki taraf mud jaati thi.' },
  { id: 'reg_slip', x: 214, z: -142.83, near: 'b_dome', title: 'Registration slip', text: 'Pehla din, Dome ke neeche line. Us din sab kuch bada lagta tha.' },
  { id: 'oreo_straw', x: 113.4, z: -151.33, near: 'ice_n_spice', title: 'Oreo shake ki straw', text: 'InS ka Oreo shake. Assignment baad mein.' },
  { id: 'ic_cup', x: 273.95, z: -170.4, near: 'ic', title: 'IC ka coffee cup', text: 'Nau baje ki class ki asli attendance yahin lagti thi.' },
  { id: 'waves_band', x: 274.87, z: -230.77, near: 'auditorium', title: 'Waves ka wristband', text: 'Pro-nite ke baad hafte bhar haath se nahi utara.' },
  // ---- lecture theatres and the D side
  { id: 'tut_sheet', x: 331, z: -144.1, near: 'lt1', title: 'Tut sheet: 2 on 10', text: 'Upar laal pen se likha hai "see me". Koi nahi gaya.' },
  { id: 'proxy_chit', x: 337.4, z: -161.8, near: 'lt2', title: 'Proxy ki parchi', text: '"Present sir" ek hi bande ne do awaazon mein bola tha.' },
  { id: 'quark_id', x: 234.96, z: -250.26, near: 'lt3', title: 'Quark ka volunteer badge', text: 'Teen din LT ke bahar khade rahe. T-shirt aaj bhi almirah mein hai.' },
  { id: 'keychain', x: 250.42, z: -324.79, near: 'lovers_lane', title: 'Ek keychain', text: 'LT ke peechhe wali road pe mili. Kiski thi, kisi ne nahi poochha.' },
  { id: 'workshop_coat', x: 117.3, z: -261.7, near: 'workshop', title: 'Workshop coat ka button', text: 'ME F112. Coat ek hi baar dhula, button tab hi toota.' },
  { id: 'guitar_pick', x: 400.43, z: -126.82, near: 'd_spine', title: 'Guitar pick', text: 'D-Spine ke jam ka. Wahi teen chords, har shaam.' },
  { id: 'seat_chit', x: 424.22, z: -112.46, near: 'dlt9', title: '"Seat rakhna" wali chit', text: 'Bag se seat roki thi. Banda lecture ke baad aaya.' },
  { id: 'parle_g', x: 457.87, z: -137.77, near: 'dlt5', title: 'Aadha Parle-G', text: 'D-Spine ke asli senior ke liye. Poonch hila ke thank you bola tha.' },
  { id: 'earphone', x: 438.1, z: -41.6, near: 'nab', title: 'Earphone ka ek side', text: 'Raat ko NAB ka chakkar. Ek kaan tera, ek mera.' },
  { id: 'pizza_box', x: 545.1, z: -14.07, near: 'dominos', title: 'Khaali pizza box', text: 'D side tak chale aaye the. Box khaali, group khush.' },
  { id: 'dnc_fork', x: 649.87, z: -185.77, near: 'd_mess', title: 'DNC ka fork', text: 'Schezwan noodles, raat ke ek baje. Kal ka quiz kal dekhenge.' },
  // ---- shops, SAC and the grounds
  { id: 'pyq', x: -144.02, z: -96.85, near: 'shopping_complex', title: 'PYQ ka bundle', text: 'Photocopy wale bhaiya ke paas poora syllabus tha: pichhle saal ke papers.' },
  { id: 'laundry_token', x: -146.38, z: -95.67, near: 'laundry', title: 'Laundry ka token', text: 'Kapde mil gaye. Ek moza aaj tak nahi mila.' },
  { id: 'atm_slip', x: -181.8, z: -83.75, near: 'sbi', title: 'ATM ki slip', text: 'Balance: 87 rupaye. Mahine ki 26 tareekh thi.' },
  { id: 'med_slip', x: -202.13, z: -43.27, near: 'medical_centre', title: 'Med C ki parchi', text: 'Bukhar ho ya moch, dawa wahi ek. Aur theek bhi ho jaate the.' },
  { id: 'shuttle', x: -249.28, z: -82.47, near: 'sac', title: 'Ghisi hui shuttle', text: 'Pankh aadhe bache the. Phir bhi "last game" isi se hua.' },
  { id: 'chappal', x: -254.5, z: -122.7, near: 'gym', title: 'Neeli chappal, left wali', text: 'Gym ke bahar dher mein reh gayi. Room 219 wala aaj bhi dhoondh raha hai.' },
  { id: 'tape_ball', x: -180, z: -206, near: 'cricket_ground', title: 'Tape wali ball', text: 'Chhakka tha ya catch out, yeh bahas aaj bhi chal rahi hai.' },
  { id: 'shin_guard', x: -77, z: -260, near: 'football_ground', title: 'Ek shin guard', text: 'Paanch baje ka game. "Ek keeper kam hai" roz ki kahani thi.' },
  { id: 'tennis_ball', x: -124, z: -333, near: 'tennis', title: 'Fence ke paar ki ball', text: 'Hari fence ke us paar gayi thi. Laane koi nahi gaya.' },
  { id: 'swing', x: -319, z: 78, near: 'childrens_park', title: 'Jhoole ki yaad', text: 'Compre se ek raat pehle yahan baithe the. Padhai nahi hui, mann halka hua.' },
  // ---- the gate
  { id: 'bus_ticket', x: -221, z: 297.87, near: 'main_gate', title: 'Bus ka ticket', text: 'Pandrah rupaye, phir Dabolim se badli. Bog ka plan aise hi banta tha.' },
  { id: 'gate_pen', x: -232.58, z: 387.21, near: 'main_gate', title: 'Register wala pen', text: 'Gate register ka pen. 10:29 pe sabse tez chalta tha.' },
  { id: 'achaar', x: -141.03, z: 356.95, near: 'guest_house', title: 'Achaar ka dabba', text: 'Mummy-papa VGH mein ruke the. Dabba wing ne do din mein khaali kiya.' },
];

/** Where the pages of notes land on the Central Lawns (x, z), spread so the round takes thought. */
export const PAGES: [number, number][] = [
  [-6.22, 30.91],
  [40.38, -15.62],
  [55.67, -17.65],
  [7.98, 54.24],
  [-14.34, 55.52],
  [43.82, 16.35],
  [28.15, 80.37],
  [-12.88, 87.75],
  [59.16, 4.98],
  [15.62, 71.5],
  [75.14, 2.53],
  [28.96, -7.34],
  [-8.32, 70.77],
  [68.15, 37.69],
  [30.16, 9.64],
  [17.36, 57.91],
  [-26.33, 52.22],
  [3.76, 23.2],
  [89.27, 14.07],
  [49.89, -28.33],
];

// ---------------------------------------------------------------- postcard lines

/** Lines written for one place. They are offered first; the place's own caption from the catalogue comes after them. */
const PLACE_LINES: Record<string, string[]> = {
  ah2: ['Room 217. Pankha ab bhi full pe hai.', 'Wing wahi hai, bas hum thode bade ho gaye.', 'Yahan se sab shuru hua tha.'],
  a_mess: ['"Aaj kya bana hai?" Jawab sabko pata tha.', 'Thali, line, aur ek khaali table ki talaash.', 'Paneer wale din attendance full.'],
  c_mess: ['Laal kursi, steel ki thali, wahi gappe.', 'Mess ka khaana bura tha. Yaad phir bhi isi ki aati hai.'],
  d_mess: ['D side ka apna hi mess, apni hi duniya.', 'DNC ki raatein, kal ke quiz ki fikar nahi.'],
  gaza: ['Ek cheese palti pav aur do chai. Hisaab baad mein.', 'Mess ka mood nahi tha. Kabhi tha hi nahi.', 'Raat ke do baje bhi yahan koi na koi milta tha.'],
  library: ['Ghot ke aaye the. So ke gaye.', 'AC ke neeche wali seat, compre se ek raat pehle.', 'Yahan khamoshi bhi attendance lagati thi.'],
  b_dome: ['Pehle din yahin khade the, naksha haath mein.', '"Dome pe mil." Poora plan itna hi hota tha.', 'Registration ki line se convocation tak.'],
  main_building: ['A wing, B wing, C wing. Teen saal baad bhi kho jaate the.', 'Yahan ki seedhiyon ne sabse zyada late-comers dekhe hain.'],
  lt1: ['8 baje ki class, 8:10 ki entry.', 'Last bench se board aaj bhi dhundhla dikhta hai.', 'Tut test tha. Kisi ne bataya nahi.'],
  lt2: ['LT-1 se nikle, LT-2 mein ghuse. Din aise hi kat ta tha.', 'Proxy pakdi gayi thi. Yahin.'],
  lt3: ['Dome ke peechhe wala LT. Quark ke din yaad hain?', 'Yahan compre diya tha. Result ki baat nahi karenge.'],
  lt4: ['"Arre yeh LT-3 hai." Har sem ek baar.', 'Peechhe ki row, aage ka fan, beech mein neend.'],
  d_spine: ['Shaam ka jam, raaste mein so ta hua dog.', 'Compres ke baad kitni khaali lagti thi yeh jagah.'],
  nab: ['Raat ko NAB ka chakkar. Ek aur?', 'Nayi building, purane dost.'],
  food_king: ['Lib ke baad FK ka dosa. Niyam tha.', 'Token number pukaara, hum gappon mein the.'],
  ice_n_spice: ['Shawarma khatam tha. Cheese Maggi ne sambhal liya.', 'Oreo shake pehle, assignment baad mein.'],
  subspot: ['Laal table, veg sub, lambi baatein.', 'Lib ka break yahan aake ghanta ban jaata tha.'],
  ic: ['Coffee ke bahaane class chhodi thi.', 'Dome se neeche utro, zindagi set.'],
  red_chillies: ['Treat matlab RC. Bill matlab jhagda.', 'Cheese garlic naan, aur "tu de de, main baad mein".'],
  dominos: ['D side tak chal ke aaye. Pizza toh banta tha.', 'Mahine ke pehle hafte ki ameeri.'],
  sac: ['Badminton ka number kabhi time pe nahi aaya.', 'Shaam ka ek game, phir seedha mess.'],
  shopping_complex: ['Lena kuch aur tha, le kuch aur aaye.', 'Laundry, photocopy, ATM. Ek hi chakkar mein.'],
  cricket_ground: ['Tape ball, chaar over, andhera hone tak.', 'SAC ki terrace se ek over aur.'],
  football_ground: ['Paanch baje ka game. Ek keeper hamesha kam.', '"Bas last goal" kabhi last nahi hota tha.'],
  central_lawns: ['C-Mess se A-Mess, Lawns ke beech se.', 'Raat 12 baje ka cake, ghaas pe baith ke.', 'Shaam ki hawa aur Lawns. Bas.'],
  flag_lawns: ['Jhande ke neeche, Dome ke saamne.', 'Yahan ki dhoop mein kitni group photos li thi.'],
  main_gate: ['Saadhe dus hone waale the. Daud lagayi thi.', 'Pehli baar andar aaye the toh bag bhaari tha. Jaate waqt dil.', 'Gate wahi hai. Register mein naam ab nahi hai.'],
  guest_house: ['Mummy-papa yahin ruke the. Achaar bhi laaye the.', 'Gate se aate hi woh lawn wala VGH.'],
  lovers_lane: ['LT ke peechhe wali road. Ek chakkar aur.', 'Yahan log kam, baatein zyada hoti thi.'],
  auditorium: ['Orientation mein yahin baithe the, darre hue.', 'Waves ki raat, yahi stage.'],
};

const KIND_LINES: Record<string, string[]> = {
  hostel: ['Raat ke 2 baje bhi kisi na kisi room ki light on rehti thi.', 'Wing, corridor, aur "bhai ek charger dena".', 'Hostel chhoot gaya, wing nahi chhooti.'],
  academic: ['Attendance thodi, yaadein poori.', 'Compre se pehle yahan sabko sab yaad aa jaata tha.', 'Class gayi thi ya nahi, yaad nahi. Raasta yaad hai.'],
  food: ['"Bhaiya, ek aur." Bas itna hi kaafi tha.', 'Bhookh kam, company zyada.', 'Bill hamesha ek banda bharta tha.'],
  mess: ['Thali, line, aur ek khaali table ki talaash.', 'Paneer wale din attendance full.'],
  shop: ['Lena kuch aur tha, le kuch aur aaye.', 'Mahine ke end mein yahan sirf dekhne aate the.'],
  services: ['Kaam do minute ka tha. Line aadhe ghante ki.'],
  sports: ['Shaam ka ek game, phir seedha mess.', '"Bas last game" kabhi last nahi hota tha.', 'Haare ya jeete, pasina barabar bahaya.'],
  nature: ['Shaam ki hawa, wahi purani.', 'Yahan baithe the. Kuch kiya nahi, sab yaad hai.'],
  landmark: ['Yahan se guzre toh roz the, ruke aaj ho.', 'Purani jagah, wahi hawa.', 'Ek photo toh banti hai.'],
};

/** Lines that work anywhere on campus, for a photo taken between places. */
export const ANYWHERE = ['Campus wahi hai. Hum thode badal gaye.', 'Ek chakkar aur, phir so jayenge.', 'Wish you were here. Sach mein.', 'Yeh raasta kitni baar chale honge hum.', 'Lite le, sab yaad hai.'];

/** Three to five lines to choose from for a postcard of this place (or of no place in particular). */
export function captionsFor(place: { id: string; category: string; caption?: string } | null): string[] {
  if (!place) return ANYWHERE.slice();
  const out: string[] = [];
  const add = (s?: string): void => {
    if (s && !out.includes(s) && out.length < 5) out.push(s);
  };
  for (const s of PLACE_LINES[place.id] ?? []) add(s);
  add(place.caption);
  for (const s of KIND_LINES[place.category] ?? KIND_LINES.landmark) add(s);
  add(ANYWHERE[0]);
  return out;
}
