import { NextResponse } from 'next/server';
import { createSession, getUser, noteFailure, publicUser, setSessionCookie, throttled } from '@/lib/auth';
import { createGuest } from '@/lib/data/users';

/** a family or an office can share an address, so this is looser than the sign-in limit */
const MAX_PER_ADDRESS = 40;

/**
 * A customer starts on a published card without an account: a guest user behind an ordinary session, so everything else
 * treats them like any customer (their own designs only, the customer's locks). Made only when a visitor first needs one
 * (opening a card to design), so just browsing the site creates nothing. A guest is never an admin.
 */
export async function POST(req: Request) {
  const current = await getUser();
  if (current) return NextResponse.json(publicUser(current));
  const key = `guest|${req.headers.get('x-forwarded-for') ?? 'local'}`;
  if (throttled(key, MAX_PER_ADDRESS)) return NextResponse.json({ error: 'יותר מדי כניסות מהכתובת הזו. נסו שוב בעוד כרבע שעה' }, { status: 429 });
  noteFailure(key);
  const user = await createGuest();
  const res = NextResponse.json(publicUser(user), { status: 201 });
  setSessionCookie(res, await createSession(user.id));
  return res;
}
