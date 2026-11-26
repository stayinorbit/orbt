/**
 * Passwords are hashed with argon2id through Bun's built-in password API, so Console needs
 * no external auth dependency and never stores a plaintext password.
 */
export function passwordProblem(password: string): string | undefined {
  if (password.length < 8) return "Use at least 8 characters."
  if (password.length > 200) return "That password is too long."
  return
}

export function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "argon2id", memoryCost: 19456, timeCost: 2 })
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash).catch(() => false)
}
