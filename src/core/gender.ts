// One place for the two facts that several parts of the game must agree on:
//
//  1. Which hostels are whose. The A side, the D side, CH-1 and CH-2 are boys' hostels; the rest of the
//     C side (CH-3 to CH-7) are girls' hostels (the owner's word, 30 Dec 2026). Hostels are not co-ed:
//     only residents of that sex are inside, and the player (a boy from AH-2) cannot enter a girls' hostel.
//
//  2. How a line of Hinglish changes with the speaker. Hindi verbs agree with the speaker's gender in the
//     first person ("aa raha hoon" / "aa rahi hoon"), so a shared line carries both forms as
//     "aa {raha|rahi} hoon" and is resolved for whoever says it.
export type Sex = 'm' | 'f';

const BOYS = /^(ah\d+|dh\d+|ch[12])$/;
const GIRLS = /^ch[3-9]$/;

/** 'm' or 'f' for the id of a hostel in places.json, null for every other place. */
export function hostelSex(placeId: string | null | undefined): Sex | null {
  if (!placeId) return null;
  if (BOYS.test(placeId)) return 'm';
  if (GIRLS.test(placeId)) return 'f';
  return null;
}

const FORMS = /\{([^{}|]*)\|([^{}|]*)\}/g;

/** "aa {raha|rahi} hoon" -> the form for the speaker. Text without the markup is returned as it is. */
export function gendered(text: string, woman: boolean): string {
  return text.indexOf('{') < 0 ? text : text.replace(FORMS, (_all, m: string, f: string) => (woman ? f : m));
}

// First-person forms in lines that are written out for one speaker (the lines baked into the models).
// Such a line fixes the speaker's sex, instead of the other way round.
const SAID_BY_MAN = /\b\w*(raha|rahaa|ta|taa|unga|oonga) (hoon|hun|hu)\b|\b(abhi|leke|lekar|kar ke|karke) (aaya|gaya)\b|\bmain\b[^.?!]*\b(aaya|gaya|tha|khada|baitha)\b/i;
const SAID_BY_WOMAN = /\b\w*(rahi|ti|tee|ungi|oongi) (hoon|hun|hu)\b|\b(abhi|leke|lekar|kar ke|karke) (aayi|gayi)\b|\bmain\b[^.?!]*\b(aayi|gayi|thi|khadi|baithi)\b/i;

/** The sex a written-out line implies for its speaker, or null when it does not say. */
export function sexOfLine(text: string | null | undefined): Sex | null {
  if (!text) return null;
  if (SAID_BY_WOMAN.test(text)) return 'f';
  if (SAID_BY_MAN.test(text)) return 'm';
  return null;
}
