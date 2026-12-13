import { z } from "zod"

/** What the public report form sends. The app opens /bugs with its version and OS in the query string. */
export const bugInput = z.object({
  title: z.string().trim().min(3).max(120),
  details: z.string().trim().min(10).max(8000),
  email: z.union([z.email().max(200), z.literal("")]).optional(),
  /** Set by the app, the form, or the error page, not by the person reporting. */
  version: z.string().trim().max(40).optional(),
  os: z.string().trim().max(40).optional(),
  source: z.string().trim().max(40).optional(),
  url: z.string().trim().max(500).optional(),
})

export type BugInput = z.infer<typeof bugInput>

export const bugStatus = z.enum(["open", "closed"])

/** One stored report. */
export const bug = bugInput.extend({
  id: z.string().min(1).max(100),
  status: bugStatus,
  createdAt: z.string().max(40),
})

export type Bug = z.infer<typeof bug>

/** What the maintainer page sends to change a report. */
export const bugUpdate = z.object({ id: z.string().min(1).max(100), status: bugStatus })

/** The local file store, validated as a whole. */
export const bugFile = z.object({ bugs: z.array(bug) })
