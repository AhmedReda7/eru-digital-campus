// The university's name, written letter by letter: one span per word so lines break between words.
import { NAME } from './core.js';

export function nameLetters() {
  let n = 0;
  return NAME.split(' ').map(word => `<span aria-hidden="true">${[...word].map(c => `<i style="--i:${n++}">${c}</i>`).join('')}</span>`).join(' ');
}
