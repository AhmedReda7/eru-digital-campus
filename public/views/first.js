// Asked once, on someone's first page: what to call them, if their account is older than that question, and how the site should look.
import { S } from '../ui.js';
import { introOver } from '../intro.js';
import { callSheet } from './account.js';
import { firstLook } from './looks.js';

let asked = '';   // who was asked in this visit: whoever closed the first question hears it again in the next
export function firstSteps() {
  const { id, first, gender, look } = S.me, known = first && gender;
  if (asked === id || (known && look)) return;
  asked = id;
  // What moves on the page waits for this to be over.
  S.asking = (async () => {
    await introOver();
    if (!known) await callSheet();
    if (S.me && !S.me.look) await firstLook();
  })();
}
