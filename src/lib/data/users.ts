import type { DocumentData } from 'firebase-admin/firestore';
import type { User } from '../types';
import { col, iso, dateOf } from './firestore';
import { newId, stableId } from './ids';

// users/{id}: email (null for a guest), name, platformRole, passwordHash, salt, createdAt
// sessions/{tokenHash}: userId, expiresAt
// An email is unique: emails are kept lower-case, and the account is created in a transaction that looks for it first.

const toUser = (id: string, u: DocumentData): User => ({
  id,
  email: u.email ?? '',
  name: u.name ?? '',
  role: u.platformRole === 'admin' ? 'admin' : 'user',
  passwordHash: u.passwordHash ?? '',
  salt: u.salt ?? '',
  createdAt: iso(u.createdAt),
});

/** a customer's designs carry this workspace id, ready for the business workspaces */
export const personalWorkspaceId = (userId: string) => stableId(`personal-workspace:${userId}`);

export async function findUserByEmail(email: string): Promise<User | null> {
  const q = await col('users').where('email', '==', email).limit(1).get();
  return q.empty ? null : toUser(q.docs[0].id, q.docs[0].data());
}

/**
 * Registers an account. ADMIN_EMAIL decides who is admin; without it the very first account
 * is the admin. Null when the email is taken.
 */
export async function createUser(input: { email: string; name: string; passwordHash: string; salt: string }): Promise<User | null> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const users = col('users');
  const ref = users.doc(newId());
  return users.firestore.runTransaction(async (tx) => {
    if (!(await tx.get(users.where('email', '==', input.email).limit(1))).empty) return null;
    const first = adminEmail ? false : (await tx.get(users.where('email', '!=', null).limit(1))).empty;
    const admin = adminEmail ? input.email === adminEmail : first;
    const row = { ...input, platformRole: admin ? 'admin' : 'none', createdAt: new Date() };
    tx.create(ref, row);
    return toUser(ref.id, row);
  });
}

/**
 * The workspace a user's designs are saved in. A guest (no-login mode) has no record until
 * the first save, so it is created here. Safe to call on every save.
 */
export async function ensurePersonalWorkspace(user: User): Promise<string> {
  const ref = col('users').doc(user.id);
  if (!(await ref.get()).exists) {
    await ref.create({ email: user.email || null, name: user.name, platformRole: 'none', createdAt: new Date() }).catch((e) => {
      // created meanwhile by another save
      if ((e as { code?: number }).code !== 6) throw e;
    });
  }
  return personalWorkspaceId(user.id);
}

// --- sessions (stored hashed) ---

export async function createSession(tokenHash: string, userId: string, expiresAt: Date) {
  // expired sessions are cleared as new ones come in, a few at a time
  const old = await col('sessions').where('expiresAt', '<', new Date()).limit(50).get();
  if (!old.empty) {
    const batch = col('sessions').firestore.batch();
    old.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await col('sessions').doc(tokenHash).set({ userId, expiresAt });
}

export async function deleteSession(tokenHash: string) {
  await col('sessions').doc(tokenHash).delete();
}

export async function userBySession(tokenHash: string): Promise<User | null> {
  const s = await col('sessions').doc(tokenHash).get();
  if (!s.exists || dateOf(s.get('expiresAt')) < new Date()) return null;
  const u = await col('users').doc(s.get('userId')).get();
  return u.exists ? toUser(u.id, u.data()!) : null;
}
