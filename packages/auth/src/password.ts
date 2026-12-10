import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 12;

/**
 * Hash used to keep failed-login timing roughly constant when the e-mail is unknown.
 * It never matches a user password because no account stores it.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync("qualichain-dummy-password", BCRYPT_ROUNDS);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}
