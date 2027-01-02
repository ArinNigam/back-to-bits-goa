// Mission 4's three sums. One pro-nite's own ledger; every number is made up, the way of counting is the real one
// (GST on a "plus" quote, an advance against money that has not come in yet, paying everyone back after the show).
// tests/missions_check.mjs works each answer out again.
import type { LedgerStep } from './games/ledger';

export interface Sum {
  /** what the department head says when you walk up */
  ask: string;
  step: LedgerStep;
  /** said after a right answer */
  thanks: string;
  /** the failure card */
  lost: string;
}

export const BUDGET: Sum[] = [
  {
    ask: 'Do agents hain, same artist, same terms. Ek quote pe chhota sa "plus GST" likha hai. Kaunsa sasta hai, aur kitna?',
    step: {
      title: 'The small plus',
      text: 'Two agents offer the same artist. Quote A says "plus GST", Quote B already includes GST. How many rupees do you save by taking the cheaper one?',
      rows: [
        { label: 'Quote A, before GST', amount: 1000000, kind: 'out' },
        { label: 'GST on A', note: '18%' },
        { label: 'Quote B, GST included', amount: 1200000, kind: 'out' },
        { label: 'Saving', amount: null, kind: 'sum' },
      ],
      input: { kind: 'number', unit: '₹', answer: 20000 },
      hint: 'Add tax only where it says "plus".',
      explain: 'A = 10,00,000 + 1,80,000 = 11,80,000. B = 12,00,000. Take A and save ₹20,000.',
    },
    thanks: 'Bees hazaar bach gaye aur maine dekha bhi nahi tha. A book karta hoon.',
    lost: 'The wrong quote got booked. Twenty thousand extra gone, and the budget was short already.',
  },
  {
    ask: 'Naya sponsor mil gaya, pehli kisht aa gayi. Par agent ko aaj paanch baje tak aadha paisa chahiye. Reserve se kitna udhaar lena padega?',
    step: {
      title: 'By five o\'clock',
      text: 'The agent wants half of the ₹11,80,000 booking today. 60% of the new sponsor money came in today, the rest comes after the show. What is the least you must borrow from the reserve today?',
      rows: [
        { label: 'New sponsor, total', amount: 800000, kind: 'in' },
        { label: 'Came today / after the show', note: '60% / 40%' },
        { label: 'Artist advance, today', note: '50% of booking', amount: 590000, kind: 'out' },
        { label: 'Any other cash', amount: 0, kind: 'in' },
        { label: 'Borrow from reserve', amount: null, kind: 'sum' },
      ],
      input: { kind: 'number', unit: '₹', answer: 110000 },
      hint: 'Work out 60% of the sponsor money, then subtract it from the advance.',
      explain: 'Advance = 5,90,000. In the bank: 60% of 8,00,000 = 4,80,000. Short by ₹1,10,000.',
    },
    thanks: 'Ek lakh dus hazaar. Treasurer se abhi sign karwati hoon, slot humara.',
    lost: 'The advance fell short. Five o\'clock passed and the agent gave the slot to another college.',
  },
  {
    ask: 'Advance chala gaya. Sau early passes bik chuke hain. Ab bata: kitne aur passes bechein ki artist, crew aur reserve, sabka hisaab chukta ho?',
    step: {
      title: 'Before the gates open',
      text: 'The artist balance is due at the gate. After the show the rest of the sponsor money arrives, then the crew must be paid and the reserve returned. What is the least number of MORE regular passes you must sell so that nothing is owed at the end?',
      rows: [
        { label: 'Early passes, already sold', note: '100 × ₹800', amount: 80000, kind: 'in' },
        { label: 'Each regular pass', note: '₹1,200' },
        { label: 'Artist balance, at the gate', amount: 590000, kind: 'out' },
        { label: 'Rest of sponsor money, after the show', amount: 320000, kind: 'in' },
        { label: 'Stage and light crew, after the show', amount: 240000, kind: 'out' },
        { label: 'Back to the reserve', amount: 110000, kind: 'out' },
      ],
      input: { kind: 'number', unit: 'passes', answer: 450 },
      hint: 'Is the sponsor money after the show enough for both the crew and the reserve? Whatever is short must come in before the gate.',
      explain: 'After the show 3,50,000 is due and 3,20,000 comes in: 30,000 short. So passes must bring 5,90,000 + 30,000 = 6,20,000. 80,000 is already in; the other 5,40,000 ÷ 1,200 = 450.',
    },
    thanks: 'Saadhe chaar sau. Itne toh do din mein nikal jayenge. Pro-nite pakki!',
    lost: 'Not enough passes. After the show the crew could not be paid and the reserve stayed empty.',
  },
];
