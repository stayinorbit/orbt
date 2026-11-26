export const available = true

export async function resolveBinary() {
  return process.env.ORBT_PTY_BIN || "opencode-pty"
}
