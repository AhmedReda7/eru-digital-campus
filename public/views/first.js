// Asked once, on someone's first page: what to call them, and how the site should look.
// A doctor is not asked the second: their courses are in front of them at once, and the looks are on their account.
import { S } from '../ui.js';
import { CALL_ASKED } from '../core.js';
import { introOver } from '../intro.js';
import { callSheet } from './account.js';
import { firstLook } from './looks.js';

let asked = '';   // who was asked in this visit: whoever closed the first question hears it again in the next
export function firstSteps() {
  const { id, role, first, gender, look, doctor, call } = S.me, named = first && gender, known = named && (role !== 'ta' || doctor || call?.asked === CALL_ASKED), dressed = look || doctor;
  if (asked === id || (known && dressed)) return;
  asked = id;
  // What moves on the page waits for this to be over.
  S.asking = (async () => {
    await introOver();
    if (!known) await callSheet(named ? 'choose' : 'who', true);   // an assistant is asked for a title too, even if their account is older than that question
    if (S.me && !dressed) await firstLook();
  })();
}
