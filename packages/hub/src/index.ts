import { mkdirSync, rmSync } from "node:fs"
import { randomUUID } from "node:crypto"
import path from "node:path"
import { tarGz } from "./archive"
import {
  bearer,
  hashToken,
  newToken,
  newUserID,
  parseCookies,
  serializeCookie,
  sessionCookie,
  sessionUserID,
  sessionValue,
  sign,
  unsign,
  validHandle,
} from "./auth"
import { config } from "./config"
import type { Branch, FileRow, Post, Project, User } from "./db"
import {
  ancestry,
  bumpBlob,
  countForks,
  createComment,
  createFile,
  createMusicTrack,
  createPost,
  createProject,
  createToken,
  createUser,
  createVersion,
  deleteComment,
  deleteToken,
  ensureCommunityUser,
  findBranch,
  findComment,
  findFile,
  findMusicTrack,
  findPostBySlug,
  findProject,
  findProjectByID,
  findToken,
  findUserByHandle,
  findUserForLogin,
  findVersion,
  followCounts,
  getUser,
  hubCounts,
  hasLiked,
  hasStarred,
  incrementMusicPlays,
  isFollowing,
  listBranches,
  listComments,
  listFiles,
  listFollowingFeed,
  listMusicTracks,
  listPosts,
  listPostsByUser,
  listProjects,
  listProjectsByOwner,
  listTokens,
  listVersions,
  nextVersionNumber,
  openDatabase,
  postSlugTaken,
  projectSlugTaken,
  saveBranchHead,
  setPasswordHash,
  toggleFollow,
  toggleLike,
  toggleStar,
  touchToken,
  updateProject,
  updateUser,
} from "./db"
import { compareFiles, diffLines } from "./diff"
import { mergeBaseID, mergedFiles, planMerge } from "./merge"
import { hashPassword, passwordProblem, verifyPassword } from "./passwords"
import { ignoredPath, isText, mimeOf, safePath, slugify } from "./path"
import { createLocalStore } from "./storage"
import {
  claimPage,
  comparePage,
  editorPage,
  errorPage,
  feedItems,
  historyPage,
  homePage,
  loginPage,
  mergePage,
  musicPage,
  newVersionPage,
  notFoundPage,
  postPage,
  profilePage,
  projectPage,
  projectSettingsPage,
  registerPage,
  publishPage,
  setBase,
  settingsPage,
  tokenPage,
  uploadPage,
} from "./views"

const db = openDatabase(path.join(config.data, "hub.db"))
const store = createLocalStore(config.data)
setBase(config.base)

/** A rejection caused by the request itself, shown to the user as a 400 page. */
class Reject extends Error {}

function reject(message: string): never {
  throw new Reject(message)
}

const sessionAge = 1000 * 60 * 60 * 24 * 7
const attempts = new Map<string, { count: number; reset: number }>()

function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const entry = attempts.get(key)
  if (!entry || entry.reset <= now) {
    if (attempts.size > 5_000) {
      for (const [name, value] of attempts) if (value.reset <= now) attempts.delete(name)
    }
    attempts.set(key, { count: 1, reset: now + windowMs })
    return true
  }
  if (entry.count >= limit) return false
  entry.count += 1
  return true
}

function client(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
}

function viewer(req: Request): User | null {
  const raw = parseCookies(req.headers.get("cookie"))[sessionCookie]
  const payload = raw ? unsign(raw, config.secret) : undefined
  const cookieID = payload ? sessionUserID(payload, sessionAge) : undefined
  if (cookieID) {
    const user = getUser(db, cookieID)
    if (user) return user
  }

  // The CLI and other clients authenticate with a token, never with a bare handle.
  const token = bearer(req.headers.get("authorization"))
  if (!token) return null
  const record = findToken(db, hashToken(token))
  if (!record) return null
  touchToken(db, record.id, record.timeUsed)
  return getUser(db, record.userID)
}

function isSecure(req: Request): boolean {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
  return forwarded === "https" || new URL(req.url).protocol === "https:"
}

function session(req: Request, user: User): Response {
  const response = go("/")
  response.headers.append(
    "set-cookie",
    serializeCookie(
      sessionCookie,
      sign(sessionValue(user.id), config.secret),
      Math.floor(sessionAge / 1000),
      config.base || "/",
      isSecure(req),
    ),
  )
  return response
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } })
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  })
}

function go(location: string, status = 303): Response {
  return new Response(null, { status, headers: { location: `${config.base}${location}` } })
}

/** The request path without its mount prefix, so routes stay the same under /hub. */
function pathOf(url: URL): string {
  const path = url.pathname
  if (!config.base) return path
  if (path === config.base) return "/"
  return path.startsWith(`${config.base}/`) ? path.slice(config.base.length) : path
}

function notFound(user: User | null): Response {
  return html(notFoundPage({ user }), 404)
}

function sameOrigin(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin")
  if (origin) return origin === url.origin
  const referer = req.headers.get("referer")
  if (referer) {
    try {
      return new URL(referer).origin === url.origin
    } catch {
      return false
    }
  }
  // Token clients have no browser origin; browser form posts always carry one.
  return req.headers.has("authorization")
}

function secure(response: Response): Response {
  response.headers.set("x-content-type-options", "nosniff")
  response.headers.set("x-frame-options", "DENY")
  response.headers.set("referrer-policy", "same-origin")
  response.headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  )
  // Pages show private state (tokens, drafts) and must never be cached.
  if (response.headers.get("content-type")?.startsWith("text/html")) {
    response.headers.set("cache-control", "no-store")
  }
  return response
}

function text(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === "string" ? value.trim() : ""
}

function param(url: URL, name: string): string {
  return (url.searchParams.get(name) ?? "").trim()
}

function uploaded(form: FormData) {
  const paths = form.getAll("paths").filter((value): value is string => typeof value === "string")
  return form
    .getAll("files")
    .filter((value): value is File => value instanceof File)
    .map((file, index) => ({ file, path: paths[index] ?? file.name }))
}

type Incoming = { path: string; bytes: Uint8Array; mime: string }
type Stored = { path: string; hash: string; size: number; mime: string }

async function readFiles(uploads: ReturnType<typeof uploaded>): Promise<Incoming[]> {
  // A picked folder often carries node_modules and build output; they are never published.
  const kept = uploads.filter((upload) => !ignoredPath(upload.path))
  if (kept.length === 0) reject("Pick a folder with at least one file. Dependencies and build output are skipped.")
  if (kept.length > config.limits.files) {
    reject(`Up to ${config.limits.files} files per version, not counting node_modules or build output.`)
  }

  const seen = new Set<string>()
  const result: Incoming[] = []
  let total = 0
  for (const upload of kept) {
    const relative = safePath(upload.path)
    if (!relative) reject(`That file name cannot be stored: ${upload.path}`)
    if (seen.has(relative)) reject(`Two files share the path ${relative}.`)
    if (upload.file.size > config.limits.fileBytes) reject(`${relative} is larger than 2 MB.`)
    seen.add(relative)
    total += upload.file.size
    result.push({
      path: relative,
      bytes: new Uint8Array(await upload.file.arrayBuffer()),
      mime: mimeOf(relative),
    })
  }
  if (total > config.limits.totalBytes) reject("That folder is larger than 20 MB.")
  return result
}

async function storeFiles(files: Incoming[]): Promise<Stored[]> {
  const result: Stored[] = []
  for (const file of files) {
    result.push({
      path: file.path,
      hash: await store.put(file.bytes),
      size: file.bytes.byteLength,
      mime: file.mime,
    })
  }
  return result
}

function saveVersion(
  projectID: string,
  message: string,
  files: Stored[],
  input: { branch?: string; parentID?: string | null } = {},
): string {
  const id = randomUUID()
  createVersion(db, {
    id,
    projectID,
    number: nextVersionNumber(db, projectID),
    message,
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    branch: input.branch ?? "main",
    parentID: input.parentID ?? null,
  })
  for (const file of files) {
    createFile(db, {
      id: randomUUID(),
      versionID: id,
      path: file.path,
      blobHash: file.hash,
      size: file.size,
      mime: file.mime,
    })
    bumpBlob(db, file.hash, file.size)
  }
  return id
}

/** Slugs are unique per user across projects and posts, so /@handle/slug is unambiguous. */
function uniqueSlug(userID: string, seed: string): string {
  const base = slugify(seed)
  let slug = base
  for (let n = 2; projectSlugTaken(db, userID, slug) || postSlugTaken(db, userID, slug); n++) slug = `${base}-${n}`
  return slug
}

function baseOf(handle: string, slug: string): string {
  return `/@${encodeURIComponent(handle)}/${encodeURIComponent(slug)}`
}

function storedOf(files: FileRow[]): Stored[] {
  return files.map((file) => ({ path: file.path, hash: file.blobHash, size: file.size, mime: file.mime }))
}

async function showProject(
  project: Project,
  user: User | null,
  url: URL,
  number: number | null,
): Promise<Response> {
  const versions = listVersions(db, project.id)
  const branches = listBranches(db, project.id)
  const branch = url.searchParams.get("branch") ?? branches[0]?.name ?? "main"
  const version = number === null ? (versions[0] ?? null) : findVersion(db, project.id, number)
  if (number !== null && !version) return notFound(user)

  const requested = url.searchParams.get("file")
  // With no file asked for, land on the project's README when it has one.
  const file = version ? findFile(db, version.id, requested ?? "README.md") : null
  const content =
    file && isText(file.path) && file.size <= config.limits.previewBytes
      ? new TextDecoder().decode(await store.get(file.blobHash))
      : undefined

  return html(
    projectPage({
      viewer: user,
      project,
      versions,
      version,
      files: version ? listFiles(db, version.id) : [],
      starred: user ? hasStarred(db, user.id, project.id) : false,
      forks: countForks(db, project.id),
      forkedFrom: project.forkedFromID ? findProjectByID(db, project.forkedFromID) : null,
      branches,
      branch,
      origin: `${url.origin}${config.base}`,
      file: file ?? undefined,
      content,
    }),
  )
}

function showPost(post: Post, user: User | null, origin: string): Response {
  return html(
    postPage({
      viewer: user,
      post,
      comments: listComments(db, "post", post.id),
      liked: user ? hasLiked(db, user.id, "post", post.id) : false,
      origin,
    }),
  )
}

async function serveHandle(req: Request, url: URL, segments: string[], user: User | null): Promise<Response> {
  const profile = findUserByHandle(db, segments[0].slice(1))
  if (!profile) return notFound(user)

  if (segments.length === 1) {
    const own = profile.id === user?.id
    const projects = listProjectsByOwner(db, profile.id).filter(
      (project) => project.visibility === "public" || own,
    )
    const posts = listPostsByUser(db, profile.id, own)
    const counts = followCounts(db, profile.id)
    return html(
      profilePage({
        viewer: user,
        profile,
        projects,
        posts,
        followers: counts.followers,
        following: counts.following,
        isFollowing: user ? isFollowing(db, user.id, profile.id) : false,
      }),
    )
  }

  if (segments[1] === "follow") {
    if (req.method !== "POST") return go(`/@${profile.handle}`)
    if (!user) return go("/login")
    if (user.id === profile.id) return go(`/@${profile.handle}`)
    if (!allow(`follow:${user.id}`, 30, 60_000)) return html(errorPage({ user, message: "Too many requests." }), 429)
    toggleFollow(db, user.id, profile.id)
    return go(`/@${profile.handle}`)
  }

  const slug = segments[1]
  const rest = segments.slice(2)
  const project = findProject(db, profile.handle, slug)
  if (project && (project.visibility === "public" || project.ownerID === user?.id)) {
    return serveProjectActions(req, url, project, user, rest)
  }
  const post = findPostBySlug(db, profile.handle, slug)
  if (post && (post.status === "published" || post.userID === user?.id)) {
    return servePostActions(req, url, post, user, rest)
  }
  return notFound(user)
}

async function serveProjectActions(
  req: Request,
  url: URL,
  project: Project,
  user: User | null,
  rest: string[],
): Promise<Response> {
  const base = baseOf(project.ownerHandle, project.slug)

  if (rest.length === 0) return showProject(project, user, url, null)

  if (rest[0] === "star") {
    if (req.method !== "POST") return go(base)
    if (!user) return go("/login")
    if (!allow(`star:${user.id}`, 120, 60_000)) return html(errorPage({ user, message: "Too many requests." }), 429)
    toggleStar(db, user.id, project.id)
    return go(base)
  }

  if (rest[0] === "fork") {
    if (req.method !== "POST") return go(base)
    if (!user) return go("/login")
    if (project.ownerID === user.id) return html(errorPage({ user, message: "This project is already yours." }), 400)
    if (!allow(`fork:${user.id}`, 20, 60 * 60_000)) {
      return html(errorPage({ user, message: "Slow down. Too many forks in one hour." }), 429)
    }
    const latest = listVersions(db, project.id)[0]
    const id = randomUUID()
    const slug = uniqueSlug(user.id, project.slug)
    db.transaction(() => {
      createProject(db, {
        id,
        ownerID: user.id,
        slug,
        name: project.name,
        description: project.description,
        visibility: "public",
        license: project.license,
        forkedFromID: project.id,
      })
      if (!latest) return
      const versionID = saveVersion(
        id,
        `Forked from @${project.ownerHandle}/${project.slug} v${latest.number}`,
        storedOf(listFiles(db, latest.id)),
      )
      saveBranchHead(db, {
        id: randomUUID(),
        projectID: id,
        name: "main",
        headVersionID: versionID,
        fromVersionID: null,
      })
    })()
    return go(baseOf(user.handle, slug))
  }

  if (rest[0] === "archive") {
    const requested = rest[1] ?? "latest.tar.gz"
    if (!/^(latest|v[1-9][0-9]*)\.tar\.gz$/.test(requested)) return notFound(user)
    const version =
      requested === "latest.tar.gz"
        ? (listVersions(db, project.id)[0] ?? null)
        : findVersion(db, project.id, Number(requested.slice(1, -7)))
    if (!version) return notFound(user)
    const files = listFiles(db, version.id)
    const root = `${project.slug}-v${version.number}`
    return new Response(
      tarGz({
        root,
        time: version.timeCreated,
        files: files.map((file) => ({ path: file.path, size: file.size, stream: () => store.stream(file.blobHash) })),
      }),
      {
        headers: {
          "content-type": "application/gzip",
          "content-disposition": `attachment; filename="${root}.tar.gz"`,
          "cache-control": "private, max-age=60",
        },
      },
    )
  }

  if (rest[0] === "settings") {
    if (!user || project.ownerID !== user.id) return notFound(user)
    if (req.method === "GET" || req.method === "HEAD") return html(projectSettingsPage({ user, project }))
    if (req.method !== "POST") return go(`${base}/settings`)

    const form = await req.formData()
    const name = text(form, "name").trim().replace(/\s+/g, " ").slice(0, 80)
    if (!name) return html(projectSettingsPage({ user, project, error: "A project needs a name." }), 400)
    updateProject(db, project.id, {
      name,
      description: text(form, "description").trim().slice(0, 240),
      visibility: text(form, "visibility") === "private" ? "private" : "public",
      license: text(form, "license").trim().slice(0, 60) || null,
    })
    const saved = findProjectByID(db, project.id)!
    return html(projectSettingsPage({ user, project: saved, notice: "Project saved." }))
  }

  if (rest[0] === "history") {
    return html(
      historyPage({
        user,
        project,
        versions: listVersions(db, project.id),
        branches: listBranches(db, project.id),
      }),
    )
  }

  if (rest[0] === "branches") {
    if (req.method !== "POST") return go(`${base}/history`)
    if (!user || project.ownerID !== user.id) return notFound(user)
    const form = await req.formData()
    const name = slugify(text(form, "name")).slice(0, 40)
    const from = findVersion(db, project.id, Number(text(form, "from")))
    if (!from || findBranch(db, project.id, name)) {
      return html(errorPage({ user, message: "Pick an existing version and a branch name you do not use yet." }), 400)
    }
    saveBranchHead(db, { id: randomUUID(), projectID: project.id, name, headVersionID: from.id, fromVersionID: from.id })
    return go(`${base}?branch=${encodeURIComponent(name)}`)
  }

  if (rest[0] === "compare") {
    const from = findVersion(db, project.id, Number(url.searchParams.get("from")))
    const to = findVersion(db, project.id, Number(url.searchParams.get("to")))
    if (!from || !to) return go(`${base}/history`)
    const changes = compareFiles(listFiles(db, from.id), listFiles(db, to.id))
    const diffs = await Promise.all(
      changes
        .filter((change) => change.status === "changed")
        .slice(0, 20)
        .map(async (change) => {
          const before = findFile(db, from.id, change.path)
          const after = findFile(db, to.id, change.path)
          if (!before || !after || !isText(change.path)) return { change, diff: null }
          if (before.size > config.limits.previewBytes || after.size > config.limits.previewBytes) {
            return { change, diff: null }
          }
          const diff = diffLines(
            new TextDecoder().decode(await store.get(before.blobHash)),
            new TextDecoder().decode(await store.get(after.blobHash)),
          )
          return { change, diff }
        }),
    )
    return html(comparePage({ user, project, from, to, changes, diffs }))
  }

  if (rest[0] === "merge") {
    if (!user || project.ownerID !== user.id) return notFound(user)
    const from = param(url, "from")
    const into = param(url, "into")
    const source = findBranch(db, project.id, from)
    const target = findBranch(db, project.id, into)
    if (!source || !target || source.name === target.name) return go(`${base}/history`)
    if (!source.headVersionID || !target.headVersionID) {
      return html(errorPage({ user, message: "Both branches need a version before they can merge." }), 400)
    }

    const baseVersionID = mergeBaseID(
      ancestry(db, source.headVersionID).map((version) => version.id),
      ancestry(db, target.headVersionID).map((version) => version.id),
    )
    const plan = planMerge(
      baseVersionID ? listFiles(db, baseVersionID) : [],
      listFiles(db, target.headVersionID),
      listFiles(db, source.headVersionID),
    )
    if (req.method === "GET" || req.method === "HEAD") {
      return html(mergePage({ user, project, source, target, plan, baseVersionID }))
    }
    if (req.method !== "POST") return go(`${base}/history`)

    // Charging ahead without a body is fine: conflicts default to the target branch.
    const form = (req.headers.get("content-type") ?? "").includes("form") ? await req.formData() : new FormData()
    const takeSource = new Set(form.getAll("source").filter((value): value is string => typeof value === "string"))
    const files = mergedFiles(plan, takeSource).flatMap((file) => storedOf([file]))
    db.transaction(() => {
      const id = saveVersion(project.id, `Merge ${source.name} into ${target.name}`, files, {
        branch: target.name,
        parentID: target.headVersionID,
      })
      saveBranchHead(db, {
        id: randomUUID(),
        projectID: project.id,
        name: target.name,
        headVersionID: id,
        fromVersionID: target.headVersionID,
      })
    })()
    return go(`${base}?branch=${encodeURIComponent(target.name)}`)
  }

  if (rest[0] === "new-version") {
    if (!user || project.ownerID !== user.id) return notFound(user)
    if (req.method === "GET" || req.method === "HEAD") {
      return html(newVersionPage({ user, project, branches: listBranches(db, project.id) }))
    }
    if (req.method !== "POST") return go(base)
    if (!allow(`version:${user.id}`, 20, 60 * 60_000)) {
      return html(errorPage({ user, message: "Slow down. Too many uploads in one hour." }), 429)
    }
    const form = await req.formData()
    const message = text(form, "message").slice(0, 200) || `Version ${nextVersionNumber(db, project.id)}`
    const stored = await storeFiles(await readFiles(uploaded(form)))
    const branch = branchOf(form, listBranches(db, project.id))
    const parent = findBranch(db, project.id, branch)?.headVersionID ?? null
    db.transaction(() => {
      const id = saveVersion(project.id, message, stored, { branch, parentID: parent })
      saveBranchHead(db, { id: randomUUID(), projectID: project.id, name: branch, headVersionID: id, fromVersionID: parent })
    })()
    return go(`${base}?branch=${encodeURIComponent(branch)}`)
  }

  if (rest[0] === "v" && rest.length >= 2) {
    const number = Number(rest[1])
    if (!Number.isInteger(number) || number < 1) return notFound(user)
    if (rest[2] !== "raw") return showProject(project, user, url, number)

    const version = findVersion(db, project.id, number)
    const requested = url.searchParams.get("file")
    const file = version && requested ? findFile(db, version.id, requested) : null
    if (!version || !file || !(await store.has(file.blobHash))) return notFound(user)
    const name = file.path.split("/").pop() ?? "file"
    return new Response(await store.get(file.blobHash), {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${name.replaceAll('"', "")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      },
    })
  }

  return notFound(user)
}

async function servePostActions(
  req: Request,
  url: URL,
  post: Post,
  user: User | null,
  rest: string[],
): Promise<Response> {
  const base = baseOf(post.userHandle, post.slug)

  if (rest.length === 0) return showPost(post, user, `${url.origin}${config.base}`)

  if (rest[0] === "like") {
    if (req.method !== "POST") return go(base)
    if (!user) return go("/login")
    if (!allow(`like:${user.id}`, 120, 60_000)) return html(errorPage({ user, message: "Too many requests." }), 429)
    toggleLike(db, user.id, "post", post.id)
    return go(base)
  }

  if (rest[0] === "comment") {
    if (req.method !== "POST") return go(base)
    if (!user) return go("/login")
    if (!allow(`comment:${user.id}`, 30, 10 * 60_000)) {
      return html(errorPage({ user, message: "Slow down. Too many comments." }), 429)
    }
    const form = await req.formData()
    const body = text(form, "body").slice(0, 4000)
    if (!body) reject("Write something first.")
    createComment(db, { id: randomUUID(), userID: user.id, targetType: "post", targetID: post.id, body })
    return go(base)
  }

  if (rest[0] === "comments" && rest.length === 3 && rest[2] === "delete") {
    if (req.method !== "POST") return go(base)
    if (!user) return go("/login")
    const comment = findComment(db, rest[1])
    if (!comment || comment.userID !== user.id || comment.targetType !== "post" || comment.targetID !== post.id) {
      return notFound(user)
    }
    deleteComment(db, comment.id)
    return go(base)
  }

  return notFound(user)
}

/** The branch an upload targets: an existing one, a new name typed in, or main. */
function branchOf(form: FormData, branches: Branch[]): string {
  const picked = text(form, "branch")
  if (picked === "__new") return slugify(text(form, "newBranch")).slice(0, 40)
  if (picked && branches.some((branch) => branch.name === picked)) return picked
  return branches[0]?.name ?? "main"
}

async function upload(req: Request, user: User | null, method: string): Promise<Response> {
  if (!user) return go("/login")
  if (method === "GET" || method === "HEAD") return html(uploadPage({ user }))
  if (method !== "POST") return go("/upload")
  if (!allow(`upload:${user.id}`, 20, 60 * 60_000)) {
    return html(errorPage({ user, message: "Slow down. Too many uploads in one hour." }), 429)
  }

  const form = await req.formData()
  const name = text(form, "name").slice(0, 80)
  if (name.length < 2) reject("Give the project a name.")
  const visibility = text(form, "visibility") === "private" ? "private" : "public"
  const stored = await storeFiles(await readFiles(uploaded(form)))
  const id = randomUUID()
  const slug = uniqueSlug(user.id, name)

  db.transaction(() => {
    createProject(db, {
      id,
      ownerID: user.id,
      slug,
      name,
      description: text(form, "description").slice(0, 240),
      visibility,
      license: text(form, "license").slice(0, 60) || null,
    })
    const versionID = saveVersion(id, text(form, "message").slice(0, 200) || "First upload", stored)
    saveBranchHead(db, {
      id: randomUUID(),
      projectID: id,
      name: "main",
      headVersionID: versionID,
      fromVersionID: null,
    })
  })()

  return go(baseOf(user.handle, slug))
}

async function write(req: Request, user: User | null, method: string): Promise<Response> {
  if (!user) return go("/login")
  const projects = listProjectsByOwner(db, user.id)
  if (method === "GET" || method === "HEAD") {
    const url = new URL(req.url)
    const title = url.searchParams.get("title") ?? undefined
    const body = url.searchParams.get("body") ?? undefined
    return html(editorPage({ user, projects, title, body }))
  }
  if (method !== "POST") return go("/new")
  if (!allow(`post:${user.id}`, 10, 60 * 60_000)) {
    return html(errorPage({ user, message: "Slow down. Too many posts in one hour." }), 429)
  }

  const form = await req.formData()
  const title = text(form, "title").slice(0, 120)
  if (title.length < 3) {
    return html(editorPage({ user, projects, error: "Give the post a title." }), 400)
  }
  const kind = text(form, "kind") === "research" ? "research" : "post"
  const status = text(form, "status") === "draft" ? "draft" : "published"
  const projectID = text(form, "project")
  const linked = kind === "research" && projectID ? projects.find((project) => project.id === projectID) : undefined
  if (kind === "research" && projectID && !linked) reject("That linked project does not exist.")

  const id = randomUUID()
  const slug = uniqueSlug(user.id, title)
  createPost(db, {
    id,
    userID: user.id,
    slug,
    kind,
    title,
    body: text(form, "body").slice(0, 100_000),
    abstract: kind === "research" ? text(form, "abstract").slice(0, 2000) || null : null,
    authors: kind === "research" ? text(form, "authors").slice(0, 200) || null : null,
    tags: text(form, "tags").slice(0, 120),
    projectID: linked?.id ?? null,
    status,
  })

  return go(baseOf(user.handle, slug))
}

async function tokens(req: Request, user: User | null, method: string, segments: string[]): Promise<Response> {
  if (!user) return go("/login")

  if (segments.length === 3 && segments[2] === "delete") {
    if (method !== "POST") return go("/tokens")
    deleteToken(db, segments[1], user.id)
    return go("/tokens")
  }

  if (method === "GET" || method === "HEAD") return html(tokenPage({ user, tokens: listTokens(db, user.id) }))
  if (method !== "POST") return go("/tokens")
  if (!allow(`token:${user.id}`, 10, 60 * 60_000)) {
    return html(errorPage({ user, message: "Slow down. Too many tokens in one hour." }), 429)
  }

  const form = await req.formData()
  const token = newToken()
  createToken(db, {
    id: randomUUID(),
    userID: user.id,
    name: text(form, "name").slice(0, 40) || "CLI token",
    hash: token.hash,
    prefix: token.prefix,
  })
  return html(tokenPage({ user, tokens: listTokens(db, user.id), created: token.token }))
}

function publish(req: Request, url: URL, user: User | null): Response {
  if (!user) return go("/login")
  if (req.method !== "GET" && req.method !== "HEAD") return go("/publish")
  return html(
    publishPage({
      user,
      origin: `${url.origin}${config.base}`,
      tokens: listTokens(db, user.id),
    }),
  )
}

async function login(req: Request, user: User | null, method: string): Promise<Response> {
  if (method === "GET" || method === "HEAD") {
    if (user) return go("/")
    return html(loginPage({ user }))
  }
  if (method !== "POST") return go("/login")
  if (!allow(`login:${client(req)}`, 20, 10 * 60_000)) {
    return html(loginPage({ user, error: "Too many attempts. Wait a few minutes." }), 429)
  }

  const form = await req.formData()
  const handle = text(form, "handle").toLowerCase()
  const password = text(form, "password")
  const found = validHandle(handle) ? findUserForLogin(db, handle) : null
  // Same answer for an unknown handle, a handle without a password and a wrong password.
  const ok = found?.hash ? await verifyPassword(password, found.hash) : false
  if (!found || !ok) {
    return html(loginPage({ user, error: "That handle and password do not match." }), 401)
  }
  return session(req, found.user)
}

async function register(req: Request, user: User | null, method: string): Promise<Response> {
  if (method === "GET" || method === "HEAD") {
    if (user) return go("/")
    return html(registerPage({ user }))
  }
  if (method !== "POST") return go("/register")
  if (!allow(`signup:${client(req)}`, 5, 60 * 60_000)) {
    return html(registerPage({ user, error: "Too many new accounts from here. Try later." }), 429)
  }

  const form = await req.formData()
  const handle = text(form, "handle").toLowerCase()
  const password = text(form, "password")
  if (!validHandle(handle)) {
    return html(registerPage({ user, error: "Handles are 2-30 characters: lowercase letters, numbers and dashes." }), 400)
  }
  const problem = passwordProblem(password)
  if (problem) return html(registerPage({ user, error: problem }), 400)
  if (password !== text(form, "confirm")) {
    return html(registerPage({ user, error: "The two passwords do not match." }), 400)
  }
  if (config.invite && text(form, "code") !== config.invite) {
    return html(registerPage({ user, error: "That invite code is not right." }), 403)
  }
  if (findUserByHandle(db, handle)) {
    return html(registerPage({ user, error: "That handle is taken. Log in instead." }), 409)
  }

  const account = createUser(db, {
    id: newUserID(),
    handle,
    displayName: handle,
    passwordHash: await hashPassword(password),
  })
  return session(req, account)
}

/** Local-only migration for handles created before passwords existed. */
async function claim(req: Request, user: User | null, method: string): Promise<Response> {
  if (!config.claim) return notFound(user)
  if (method === "GET" || method === "HEAD") return html(claimPage({ user }))
  if (method !== "POST") return go("/claim")
  if (!allow(`claim:${client(req)}`, 10, 60 * 60_000)) {
    return html(claimPage({ user, error: "Too many attempts. Try later." }), 429)
  }

  const form = await req.formData()
  const handle = text(form, "handle").toLowerCase()
  const password = text(form, "password")
  const found = validHandle(handle) ? findUserForLogin(db, handle) : null
  if (!found || found.hash) {
    return html(claimPage({ user, error: "That handle cannot be claimed." }), 400)
  }
  const problem = passwordProblem(password)
  if (problem) return html(claimPage({ user, error: problem }), 400)
  if (password !== text(form, "confirm")) {
    return html(claimPage({ user, error: "The two passwords do not match." }), 400)
  }
  setPasswordHash(db, found.user.id, await hashPassword(password))
  return session(req, found.user)
}

/** Public profile fields and the password, both owner-only. */
async function settings(req: Request, user: User | null, method: string): Promise<Response> {
  if (!user) return go("/login")
  if (method === "GET" || method === "HEAD") return html(settingsPage({ user }))
  if (method !== "POST") return go("/settings")

  const form = await req.formData()
  if (text(form, "action") === "password") return changePassword(req, user, form)

  const displayName = text(form, "displayName").trim().replace(/\s+/g, " ").slice(0, 60) || user.handle
  const bio = text(form, "bio").trim().slice(0, 280)
  updateUser(db, user.id, { displayName, bio })
  return html(settingsPage({ user: getUser(db, user.id)!, notice: "Profile saved." }))
}

async function changePassword(req: Request, user: User, form: FormData): Promise<Response> {
  if (!allow(`password:${user.id}`, 10, 60 * 60_000)) {
    return html(settingsPage({ user, error: "Too many password attempts. Try again later." }), 429)
  }
  const current = text(form, "current")
  const next = text(form, "next")
  const found = findUserForLogin(db, user.handle)
  if (!found?.hash || !(await verifyPassword(current, found.hash))) {
    return html(settingsPage({ user, error: "That current password is not right." }), 401)
  }
  const problem = passwordProblem(next)
  if (problem) return html(settingsPage({ user, error: problem }), 400)
  if (next !== text(form, "confirmPassword")) {
    return html(settingsPage({ user, error: "The two new passwords do not match." }), 400)
  }
  setPasswordHash(db, user.id, await hashPassword(next))
  return html(settingsPage({ user, notice: "Password changed." }))
}

function logout(method: string): Response {
  if (method !== "POST") return go("/")
  const response = go("/")
  response.headers.append("set-cookie", serializeCookie(sessionCookie, "", 0, config.base || "/", true))
  return response
}

async function api(req: Request, url: URL, segments: string[], method: string): Promise<Response> {
  if (segments[1] !== "v1" || segments[2] !== "hub") return json({ error: "not found" }, 404)
  if (segments[3] === "login") return apiLogin(req, method)
  if (method !== "GET" && method !== "HEAD") return json({ error: "method not allowed" }, 405)

  if (segments[3] === "health") return json({ ok: true, name: "orbt-hub", version: 2 })
  if (segments[3] !== "projects") return json({ error: "not found" }, 404)

  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50) || 50, 1), 100)
  if (segments.length === 4) return json({ projects: listProjects(db, limit), posts: listPosts(db, limit) })

  if (segments.length === 6) {
    const project = findProject(db, segments[4].replace(/^@/, ""), segments[5])
    if (!project || project.visibility !== "public") return json({ error: "not found" }, 404)
    return json({ project, versions: listVersions(db, project.id) })
  }

  return json({ error: "not found" }, 404)
}

/** `orbt login`: handle and password in, a freshly minted API token out. */
async function apiLogin(req: Request, method: string): Promise<Response> {
  if (method !== "POST") return json({ error: "method not allowed" }, 405)
  if (!allow(`api-login:${client(req)}`, 10, 10 * 60_000)) return json({ error: "too many attempts" }, 429)

  const type = req.headers.get("content-type") ?? ""
  const body = type.includes("application/json")
    ? ((await req.json().catch(() => ({}))) as Record<string, unknown>)
    : Object.fromEntries(await req.formData())
  const handle = String(body.handle ?? "").toLowerCase().trim()
  const password = String(body.password ?? "")
  const found = validHandle(handle) ? findUserForLogin(db, handle) : null
  const ok = found?.hash ? await verifyPassword(password, found.hash) : false
  if (!found || !ok) return json({ error: "unauthorized" }, 401)

  const token = newToken()
  createToken(db, {
    id: randomUUID(),
    userID: found.user.id,
    name: `CLI ${new Date().toISOString().slice(0, 10)}`,
    hash: token.hash,
    prefix: token.prefix,
  })
  return new Response(JSON.stringify({ handle: found.user.handle, token: token.token }), {
    status: 201,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })
}

const uploadScript = `
const form = document.getElementById("upload-form")
const input = document.getElementById("files")
const picked = document.getElementById("picked")
const error = document.getElementById("error")
const submit = document.getElementById("submit")

if (input) {
  input.addEventListener("change", function () {
    const count = input.files ? input.files.length : 0
    if (picked) picked.textContent = count ? count + " files selected" : "No folder chosen"
  })
}

if (form) {
  form.addEventListener("submit", function (event) {
    const files = input && input.files ? Array.from(input.files) : []
    if (!files.length) {
      event.preventDefault()
      show("Pick a folder first.")
      return
    }

    form.querySelectorAll("input[data-hub-path]").forEach(function (node) { node.remove() })
    files.forEach(function (file) {
      const relative = file.webkitRelativePath || file.name
      const parts = relative.split("/")
      const hidden = document.createElement("input")
      hidden.type = "hidden"
      hidden.name = "paths"
      hidden.value = parts.length > 1 ? parts.slice(1).join("/") : relative
      hidden.setAttribute("data-hub-path", "1")
      form.appendChild(hidden)
    })
    if (submit) submit.disabled = true
    if (picked) picked.textContent = "Uploading " + files.length + " files..."
  })
}

function show(message) {
  if (!error) return
  error.textContent = message
  error.hidden = false
}
`

const copyScript = `
document.addEventListener("click", function (event) {
  const button = event.target instanceof Element ? event.target.closest("[data-copy]") : null
  if (!button) return
  const value = button.getAttribute("data-copy") || ""
  if (!value) return
  const label = button.textContent
  navigator.clipboard.writeText(value).then(
    function () {
      button.textContent = "Copied"
      setTimeout(function () { button.textContent = label }, 1600)
    },
    function () { button.textContent = "Copy failed" },
  )
})
`

function asset(name: string | undefined): Response {
  const files: Record<string, string> = { "upload.js": uploadScript, "copy.js": copyScript }
  const body = name ? files[name] : undefined
  if (!body) return new Response("Not found", { status: 404 })
  return new Response(body, { headers: { "content-type": "text/javascript; charset=utf-8" } })
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const segments = pathOf(url).split("/").filter(Boolean).map(decodeURIComponent)
  const method = req.method
  const user = viewer(req)

  // The credential exchange is a non-browser client trading a password for a token, not a
  // session action, so it cannot present a browser origin. Everything else must.
  const credentialExchange = pathOf(url) === "/api/v1/hub/login"
  if (method === "POST" && !credentialExchange && !sameOrigin(req, url)) {
    return html(errorPage({ user, message: "Cross-site request blocked." }), 403)
  }

  // A client that presents a token gets a status it can act on, not a login redirect.
  if (method === "POST" && !user && req.headers.has("authorization")) {
    return json({ error: "unauthorized", message: "That token is missing, revoked or wrong." }, 401)
  }

  if (segments[0] === "assets") return asset(segments[1])

  // Music API — public GET endpoints, POST upload, chunked upload
  if (segments[0] === "api" && segments[1] === "music") {
    // GET /api/music/tracks — list
    if (segments[2] === "tracks" && method === "GET" && segments.length === 3) {
      const genre = url.searchParams.get("genre") ?? undefined
      const tracks = listMusicTracks(db, genre)
      return Response.json(tracks)
    }

    // POST /api/music/tracks — upload
    if (segments[2] === "tracks" && method === "POST" && segments.length === 3) {
      const user = viewer(req)
      let formData: FormData
      try {
        formData = await req.formData()
      } catch {
        return Response.json({ error: "Invalid form data" }, { status: 400 })
      }
      const audioFile = formData.get("audio") as File | null
      const title = formData.get("title") as string | null
      const artist = formData.get("artist") as string | null
      const genre = (formData.get("genre") as string | null) ?? "ambient"
      const license = (formData.get("license") as string | null) ?? "CC0"
      if (!audioFile || !title || !artist) {
        return Response.json({ error: "audio, title, artist required" }, { status: 400 })
      }
      const id = randomUUID()
      const musicDir = path.join(config.data, "music")
      mkdirSync(musicDir, { recursive: true })
      const ext = audioFile.name.split(".").pop() ?? "mp3"
      const blobPath = path.join(musicDir, `${id}.${ext}`)
      const buffer = await audioFile.arrayBuffer()
      await Bun.write(blobPath, buffer)
      const track = createMusicTrack(db, {
        id,
        title,
        artist,
        genre,
        duration: 0,
        license,
        blobPath,
        userID: user?.id ?? null,
      })
      return Response.json(track, { status: 201 })
    }

    // GET /api/music/tracks/:id/stream — stream audio
    if (segments[2] === "tracks" && method === "GET" && segments.length === 5 && segments[4] === "stream") {
      const id = segments[3]
      const track = findMusicTrack(db, id)
      if (!track) return Response.json({ error: "Not found" }, { status: 404 })
      incrementMusicPlays(db, id)
      const file = Bun.file(track.blobPath)
      const exists = await file.exists()
      if (!exists) return Response.json({ error: "File missing" }, { status: 404 })
      const rangeHeader = req.headers.get("range")
      if (rangeHeader) {
        const size = file.size
        const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-")
        const start = parseInt(startStr, 10)
        const end = endStr ? parseInt(endStr, 10) : size - 1
        const chunkSize = end - start + 1
        const stream = file.slice(start, end + 1).stream()
        return new Response(stream, {
          status: 206,
          headers: {
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(chunkSize),
            "Content-Type": file.type || "audio/mpeg",
          },
        })
      }
      return new Response(file.stream(), {
        headers: {
          "Content-Type": file.type || "audio/mpeg",
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=3600",
        },
      })
    }

    // POST /api/music/upload/chunk — chunked music upload
    if (method === "POST" && segments.length === 4 && segments[2] === "upload" && segments[3] === "chunk") {
      const user = viewer(req)
      let formData: FormData
      try {
        formData = await req.formData()
      } catch {
        return Response.json({ error: "Invalid form data" }, { status: 400 })
      }
      const uploadID = text(formData, "uploadID") || randomUUID()
      const chunkIndex = parseInt(text(formData, "chunkIndex") || "0", 10)
      const totalChunks = parseInt(text(formData, "totalChunks") || "1", 10)
      const title = text(formData, "title") || "Untitled Track"
      const artist = text(formData, "artist") || "Community Artist"
      const genre = text(formData, "genre") || "ambient"
      const license = text(formData, "license") || "CC0"
      const ext = text(formData, "ext") || "mp3"
      const chunkFile = formData.get("chunk") as File | null
      if (!chunkFile) {
        return Response.json({ error: "Missing chunk data" }, { status: 400 })
      }

      const tempDir = path.join(config.data, "music", "temp", uploadID)
      mkdirSync(tempDir, { recursive: true })
      const chunkPath = path.join(tempDir, `part_${chunkIndex}`)
      const chunkBuffer = await chunkFile.arrayBuffer()
      await Bun.write(chunkPath, chunkBuffer)

      if (chunkIndex >= totalChunks - 1) {
        const musicDir = path.join(config.data, "music")
        mkdirSync(musicDir, { recursive: true })
        const finalPath = path.join(musicDir, `${uploadID}.${ext}`)

        const partBuffers: Uint8Array[] = []
        let totalSize = 0
        for (let i = 0; i < totalChunks; i++) {
          const p = path.join(tempDir, `part_${i}`)
          const partFile = Bun.file(p)
          if (await partFile.exists()) {
            const buf = new Uint8Array(await partFile.arrayBuffer())
            partBuffers.push(buf)
            totalSize += buf.length
          }
        }
        const combined = new Uint8Array(totalSize)
        let offset = 0
        for (const buf of partBuffers) {
          combined.set(buf, offset)
          offset += buf.length
        }
        await Bun.write(finalPath, combined)

        try {
          rmSync(tempDir, { recursive: true, force: true })
        } catch {}

        const track = createMusicTrack(db, {
          id: uploadID,
          title,
          artist,
          genre,
          duration: 0,
          license,
          blobPath: finalPath,
          userID: user?.id ?? null,
        })
        return Response.json({ done: true, track }, { status: 201 })
      }

      return Response.json({ done: false, chunkIndex, totalChunks, uploadID }, { status: 200 })
    }

    return Response.json({ error: "not found" }, { status: 404 })
  }

  // Session sharing API
  if (segments[0] === "api" && segments[1] === "sessions" && segments[2] === "share" && method === "POST") {
    let body: any
    try {
      body = await req.json()
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 })
    }
    const user = viewer(req) ?? ensureCommunityUser(db)
    const title = (typeof body.title === "string" ? body.title : "Shared Session").slice(0, 120)
    const markdown = typeof body.markdown === "string" ? body.markdown : ""
    const sessionID = typeof body.sessionID === "string" ? body.sessionID : randomUUID()
    const id = randomUUID()
    const slug = uniqueSlug(user.id, title)

    createPost(db, {
      id,
      userID: user.id,
      slug,
      kind: "post",
      title,
      body: markdown.slice(0, 100_000) || `Shared from Orbt session \`${sessionID}\``,
      abstract: `Shared interactive session from Orbt IDE (${sessionID.slice(-8)})`,
      authors: user.displayName,
      tags: "session,orbt",
      projectID: null,
      status: "published",
    })

    const shareUrl = `/@${user.handle}/${slug}`
    return Response.json(
      {
        success: true,
        id,
        slug,
        handle: user.handle,
        url: shareUrl,
        fullUrl: `${url.origin}${config.base}${shareUrl}`,
      },
      { status: 201 },
    )
  }

  if (segments[0] === "api") return api(req, url, segments, method)

  if (segments.length === 0) {
    const tab = url.searchParams.get("tab") === "following" ? "following" : "latest"
    const items =
      tab === "following" && user
        ? (() => {
            const feed = listFollowingFeed(db, user.id)
            return feedItems(feed.posts, feed.projects)
          })()
        : feedItems(listPosts(db), listProjects(db))
    return html(homePage({ user, items, tab, counts: hubCounts(db) }))
  }

  if (segments[0] === "login") return login(req, user, method)
  if (segments[0] === "register") return register(req, user, method)
  if (segments[0] === "claim") return claim(req, user, method)
  if (segments[0] === "logout") return logout(method)
  if (segments[0] === "settings") return settings(req, user, method)
  if (segments[0] === "tokens") return tokens(req, user, method, segments)
  if (segments[0] === "publish") return publish(req, url, user)
  if (segments[0] === "upload") return upload(req, user, method)
  if (segments[0] === "new") return write(req, user, method)
  if (segments[0] === "music") {
    const genre = url.searchParams.get("genre") ?? undefined
    const tracks = listMusicTracks(db, genre)
    return html(musicPage({ user, tracks, currentGenre: genre, origin: url.origin }))
  }
  if (segments[0].startsWith("@")) return serveHandle(req, url, segments, user)

  return notFound(user)
}

/** The whole HTTP surface, headers and error pages included, so tests hit the real thing. */
export async function route(req: Request): Promise<Response> {
  try {
    return secure(await handle(req))
  } catch (error) {
    if (error instanceof Reject) {
      return secure(html(errorPage({ user: viewer(req), message: error.message }), 400))
    }
    console.error(error)
    return secure(html(errorPage({ user: null, message: "The server could not handle that." }), 500))
  }
}

// Tests import `route`; only a real entrypoint opens a port.
if (import.meta.main) {
  if (config.claim && !["127.0.0.1", "localhost", "::1"].includes(config.host)) {
    console.warn("ORBT_HUB_CLAIM is on with a non-loopback bind: anyone who can reach this Hub can take a password-less handle.")
  }
  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    maxRequestBodySize: config.limits.totalBytes + 2 * 1024 * 1024,
    fetch: route,
  })

  console.log(`Orbt Hub running at http://${server.hostname}:${server.port}${config.base || "/"}`)
  console.log(`Data directory: ${config.data}`)
}
