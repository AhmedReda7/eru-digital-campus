// The clock: Vercel's queue calls this at the time the site asked for. It has no public address.
import { handleCallback } from '@vercel/queue';
import { site } from './_site.js';
export const POST = handleCallback(() => site.tick());
