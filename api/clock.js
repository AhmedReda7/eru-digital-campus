// The clock. Vercel's queue calls this at the time the site asked for, and once every night (see "schedules" in vercel.json), which also keeps the free database awake
// when nobody visits. It has no public address.
import { handleCallback } from '@vercel/queue';
import { site } from './_site.js';
export const POST = handleCallback(() => site.tick());
