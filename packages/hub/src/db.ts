import { Database } from "bun:sqlite"
import { randomUUID } from "node:crypto"
import { mkdirSync } from "node:fs"
import path from "node:path"

export type User = {
  id: string
  handle: string
  displayName: string
  bio: string
  role: string
  timeCreated: number
}

export type Project = {
  id: string
  ownerID: string
  ownerHandle: string
  slug: string
  name: string
  description: string
  visibility: string
  license: string | null
  forkedFromID: string | null
  stars: number
  timeCreated: number
}

export type Version = {
  id: string
  projectID: string
  number: number
  branch: string
  parentID: string | null
  message: string
  fileCount: number
  totalBytes: number
  timeCreated: number
}

export type Branch = {
  id: string
  projectID: string
  name: string
  headVersionID: string | null
  fromVersionID: string | null
  timeCreated: number
}

export type Token = {
  id: string
  name: string
  prefix: string
  timeCreated: number
  timeUsed: number | null
}

export type FileRow = {
  id: string
  path: string
  blobHash: string
  size: number
  mime: string
}

export type MusicTrack = {
  id: string
  title: string
  artist: string
  genre: string
  duration: number
  license: string
  blobPath: string
  userID: string | null
  plays: number
  timeCreated: number
}

const schema = `
create table if not exists hub_user (
  id text primary key,
  handle text not null unique,
  display_name text not null,
  password_hash text,
  bio text not null default '',
  role text not null default 'user',
  time_created integer not null,
  time_updated integer not null
);

create table if not exists hub_project (
  id text primary key,
  owner_id text not null references hub_user(id) on delete cascade,
  slug text not null,
  name text not null,
  description text not null default '',
  visibility text not null default 'public',
  license text,
  forked_from_id text,
  stars integer not null default 0,
  time_created integer not null,
  time_updated integer not null,
  unique (owner_id, slug)
);

create table if not exists hub_version (
  id text primary key,
  project_id text not null references hub_project(id) on delete cascade,
  number integer not null,
  message text not null default '',
  file_count integer not null,
  total_bytes integer not null,
  time_created integer not null,
  unique (project_id, number)
);

create table if not exists hub_branch (
  id text primary key,
  project_id text not null references hub_project(id) on delete cascade,
  name text not null,
  head_version_id text references hub_version(id) on delete set null,
  from_version_id text references hub_version(id) on delete set null,
  time_created integer not null,
  unique (project_id, name)
);

create table if not exists hub_token (
  id text primary key,
  user_id text not null references hub_user(id) on delete cascade,
  name text not null default 'token',
  hash text not null unique,
  prefix text not null,
  time_created integer not null,
  time_used integer
);

create table if not exists hub_file (
  id text primary key,
  version_id text not null references hub_version(id) on delete cascade,
  path text not null,
  blob_hash text not null,
  size integer not null,
  mime text not null,
  unique (version_id, path)
);

create table if not exists hub_blob (
  hash text primary key,
  size integer not null,
  refs integer not null default 1,
  time_created integer not null
);

create table if not exists hub_star (
  user_id text not null references hub_user(id) on delete cascade,
  project_id text not null references hub_project(id) on delete cascade,
  time_created integer not null,
  primary key (user_id, project_id)
);

create table if not exists hub_post (
  id text primary key,
  user_id text not null references hub_user(id) on delete cascade,
  slug text not null,
  kind text not null default 'post',
  title text not null,
  body text not null default '',
  abstract text,
  authors text,
  tags text not null default '',
  project_id text references hub_project(id) on delete set null,
  status text not null default 'published',
  time_created integer not null,
  time_updated integer not null,
  unique (user_id, slug)
);

create table if not exists hub_like (
  user_id text not null references hub_user(id) on delete cascade,
  target_type text not null,
  target_id text not null,
  time_created integer not null,
  primary key (user_id, target_type, target_id)
);

create table if not exists hub_comment (
  id text primary key,
  user_id text not null references hub_user(id) on delete cascade,
  target_type text not null,
  target_id text not null,
  body text not null,
  time_created integer not null
);

create table if not exists hub_follow (
  follower_id text not null references hub_user(id) on delete cascade,
  followee_id text not null references hub_user(id) on delete cascade,
  time_created integer not null,
  primary key (follower_id, followee_id)
);

create table if not exists hub_music_track (
  id text primary key,
  title text not null,
  artist text not null,
  genre text not null default 'ambient',
  duration integer not null default 0,
  license text not null default 'CC0',
  blob_path text not null,
  user_id text references hub_user(id) on delete set null,
  plays integer not null default 0,
  time_created integer not null
);

create index if not exists hub_music_genre on hub_music_track(genre, time_created desc);

create index if not exists hub_project_created on hub_project(time_created desc);
create index if not exists hub_project_owner on hub_project(owner_id, time_created desc);
create index if not exists hub_version_project on hub_version(project_id, number desc);
create index if not exists hub_file_version on hub_file(version_id, path);
create index if not exists hub_post_created on hub_post(time_created desc);
create index if not exists hub_post_user on hub_post(user_id, time_created desc);
create index if not exists hub_like_target on hub_like(target_type, target_id);
create index if not exists hub_comment_target on hub_comment(target_type, target_id, time_created);
create index if not exists hub_follow_follower on hub_follow(follower_id);
create index if not exists hub_branch_project on hub_branch(project_id);
create index if not exists hub_token_user on hub_token(user_id);
`

const versionColumns = `
  id, project_id as projectID, number, branch, parent_id as parentID, message,
  file_count as fileCount, total_bytes as totalBytes, time_created as timeCreated
`

export function openDatabase(file: string): Database {
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file, { create: true })
  db.exec("pragma journal_mode = wal")
  db.exec("pragma foreign_keys = on")
  db.exec(schema)
  // Databases created before branches and merge need the new columns in place.
  ensureColumn(db, "hub_version", "branch", "text not null default 'main'")
  ensureColumn(db, "hub_version", "parent_id", "text")
  ensureColumn(db, "hub_user", "password_hash", "text")
  // Indexes over migrated columns can only be created once those columns exist.
  db.exec(`create index if not exists hub_version_branch on hub_version(project_id, branch, number desc)`)
  db.exec(`create index if not exists hub_project_fork_of on hub_project(forked_from_id)`)
  ensureMainBranches(db)
  return db
}

/** Projects that predate branches get a main branch pointing at their latest version. */
function ensureMainBranches(db: Database): void {
  const rows = db
    .query(
      `select p.id as projectID,
              (select v.id from hub_version v
               where v.project_id = p.id and v.branch = 'main'
               order by v.number desc limit 1) as versionID
       from hub_project p
       where not exists (select 1 from hub_branch b where b.project_id = p.id and b.name = 'main')`,
    )
    .all() as Array<{ projectID: string; versionID: string | null }>
  for (const row of rows) {
    db.query(
      `insert into hub_branch (id, project_id, name, head_version_id, from_version_id, time_created)
       values (?, ?, 'main', ?, null, ?)`,
    ).run(randomUUID(), row.projectID, row.versionID, Date.now())
  }
}

function ensureColumn(db: Database, table: string, column: string, definition: string): void {
  const columns = db.query(`pragma table_info(${table})`).all() as Array<{ name: string }>
  if (columns.some((entry) => entry.name === column)) return
  db.exec(`alter table ${table} add column ${column} ${definition}`)
}

const userColumns = `id, handle, display_name as displayName, bio, role, time_created as timeCreated`

const projectColumns = `
  p.id, p.owner_id as ownerID, u.handle as ownerHandle, p.slug, p.name, p.description,
  p.visibility, p.license, p.forked_from_id as forkedFromID, p.stars, p.time_created as timeCreated
`

export function createUser(
  db: Database,
  input: { id: string; handle: string; displayName: string; passwordHash?: string | null },
): User {
  const now = Date.now()
  db.query(
    `insert into hub_user (id, handle, display_name, password_hash, bio, role, time_created, time_updated)
     values (?, ?, ?, ?, '', 'user', ?, ?)`,
  ).run(input.id, input.handle, input.displayName, input.passwordHash ?? null, now, now)
  return getUser(db, input.id)!
}

/** Login needs the password hash, which is never part of the view-facing `User`. */
export function findUserForLogin(
  db: Database,
  handle: string,
): { user: User; hash: string | null } | null {
  const row = db
    .query(`select ${userColumns}, password_hash as hash from hub_user where handle = ?`)
    .get(handle) as (User & { hash: string | null }) | null
  if (!row) return null
  return { user: row, hash: row.hash }
}

export function setPasswordHash(db: Database, userID: string, hash: string): void {
  db.query(`update hub_user set password_hash = ?, time_updated = ? where id = ?`).run(hash, Date.now(), userID)
}

export function updateUser(
  db: Database,
  userID: string,
  input: { displayName: string; bio: string },
): void {
  db.query(`update hub_user set display_name = ?, bio = ?, time_updated = ? where id = ?`).run(
    input.displayName,
    input.bio,
    Date.now(),
    userID,
  )
}

export function updateProject(
  db: Database,
  projectID: string,
  input: { name: string; description: string; visibility: string; license: string | null },
): void {
  db.query(
    `update hub_project set name = ?, description = ?, visibility = ?, license = ?, time_updated = ? where id = ?`,
  ).run(input.name, input.description, input.visibility, input.license, Date.now(), projectID)
}

export function getUser(db: Database, id: string): User | null {
  return db.query(`select ${userColumns} from hub_user where id = ?`).get(id) as User | null
}

export function findUserByHandle(db: Database, handle: string): User | null {
  return db.query(`select ${userColumns} from hub_user where handle = ?`).get(handle) as User | null
}

export function ensureCommunityUser(db: Database): User {
  const existing = findUserByHandle(db, "community")
  if (existing) return existing
  return createUser(db, {
    id: "user_community",
    handle: "community",
    displayName: "Orbt Community",
  })
}

export function hubCounts(db: Database): { projects: number; posts: number; builders: number } {
  return db
    .query(
      `select
         (select count(*) from hub_project where visibility = 'public') as projects,
         (select count(*) from hub_post where status = 'published') as posts,
         (select count(*) from hub_user) as builders`,
    )
    .get() as { projects: number; posts: number; builders: number }
}

export function listProjects(db: Database, limit = 50): Project[] {
  return db
    .query(
      `select ${projectColumns}
       from hub_project p join hub_user u on u.id = p.owner_id
       where p.visibility = 'public'
       order by p.time_created desc
       limit ?`,
    )
    .all(limit) as Project[]
}

export function listProjectsByOwner(db: Database, ownerID: string): Project[] {
  return db
    .query(
      `select ${projectColumns}
       from hub_project p join hub_user u on u.id = p.owner_id
       where p.owner_id = ?
       order by p.time_created desc`,
    )
    .all(ownerID) as Project[]
}

export function findProject(db: Database, ownerHandle: string, slug: string): Project | null {
  return db
    .query(
      `select ${projectColumns}
       from hub_project p join hub_user u on u.id = p.owner_id
       where u.handle = ? and p.slug = ?`,
    )
    .get(ownerHandle, slug) as Project | null
}

export function findProjectByID(db: Database, id: string): Project | null {
  return db
    .query(
      `select ${projectColumns}
       from hub_project p join hub_user u on u.id = p.owner_id
       where p.id = ?`,
    )
    .get(id) as Project | null
}

export function countForks(db: Database, projectID: string): number {
  const row = db.query(`select count(*) as count from hub_project where forked_from_id = ?`).get(projectID) as {
    count: number
  }
  return row.count
}

export function projectSlugTaken(db: Database, ownerID: string, slug: string): boolean {
  return db.query(`select 1 from hub_project where owner_id = ? and slug = ?`).get(ownerID, slug) !== null
}

export function createProject(
  db: Database,
  input: {
    id: string
    ownerID: string
    slug: string
    name: string
    description: string
    visibility: string
    license: string | null
    forkedFromID?: string | null
  },
): void {
  const now = Date.now()
  db.query(
    `insert into hub_project
       (id, owner_id, slug, name, description, visibility, license, forked_from_id, stars, time_created, time_updated)
     values (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(
    input.id,
    input.ownerID,
    input.slug,
    input.name,
    input.description,
    input.visibility,
    input.license,
    input.forkedFromID ?? null,
    now,
    now,
  )
}

export function nextVersionNumber(db: Database, projectID: string): number {
  const row = db.query(`select coalesce(max(number), 0) + 1 as number from hub_version where project_id = ?`).get(
    projectID,
  ) as { number: number }
  return row.number
}

export function createVersion(db: Database, input: {
  id: string
  projectID: string
  number: number
  message: string
  fileCount: number
  totalBytes: number
  branch?: string
  parentID?: string | null
}): void {
  db.query(
    `insert into hub_version (id, project_id, number, branch, parent_id, message, file_count, total_bytes, time_created)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.projectID,
    input.number,
    input.branch ?? "main",
    input.parentID ?? null,
    input.message,
    input.fileCount,
    input.totalBytes,
    Date.now(),
  )
}

export function listVersions(db: Database, projectID: string, branch?: string): Version[] {
  if (branch) {
    return db
      .query(`select ${versionColumns} from hub_version where project_id = ? and branch = ? order by number desc`)
      .all(projectID, branch) as Version[]
  }
  return db
    .query(`select ${versionColumns} from hub_version where project_id = ? order by number desc`)
    .all(projectID) as Version[]
}

export function findVersion(db: Database, projectID: string, number: number): Version | null {
  return db
    .query(`select ${versionColumns} from hub_version where project_id = ? and number = ?`)
    .get(projectID, number) as Version | null
}

export function findVersionByID(db: Database, id: string): Version | null {
  return db.query(`select ${versionColumns} from hub_version where id = ?`).get(id) as Version | null
}

export function latestVersion(db: Database, projectID: string): Version | null {
  return db
    .query(`select ${versionColumns} from hub_version where project_id = ? order by number desc limit 1`)
    .get(projectID) as Version | null
}

export function createFile(db: Database, input: {
  id: string
  versionID: string
  path: string
  blobHash: string
  size: number
  mime: string
}): void {
  db.query(
    `insert into hub_file (id, version_id, path, blob_hash, size, mime) values (?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.versionID, input.path, input.blobHash, input.size, input.mime)
}

export function listFiles(db: Database, versionID: string): FileRow[] {
  return db
    .query(
      `select id, path, blob_hash as blobHash, size, mime from hub_file where version_id = ? order by path`,
    )
    .all(versionID) as FileRow[]
}

export function findFile(db: Database, versionID: string, file: string): FileRow | null {
  return db
    .query(`select id, path, blob_hash as blobHash, size, mime from hub_file where version_id = ? and path = ?`)
    .get(versionID, file) as FileRow | null
}

export function bumpBlob(db: Database, hash: string, size: number): void {
  db.query(
    `insert into hub_blob (hash, size, refs, time_created) values (?, ?, 1, ?)
     on conflict(hash) do update set refs = refs + 1`,
  ).run(hash, size, Date.now())
}

export function hasStarred(db: Database, userID: string, projectID: string): boolean {
  return db.query(`select 1 from hub_star where user_id = ? and project_id = ?`).get(userID, projectID) !== null
}

export function toggleStar(db: Database, userID: string, projectID: string): boolean {
  const existing = hasStarred(db, userID, projectID)
  if (existing) {
    const removed = db.query(`delete from hub_star where user_id = ? and project_id = ?`).run(userID, projectID)
    if (removed.changes > 0) {
      db.query(`update hub_project set stars = max(0, stars - 1) where id = ?`).run(projectID)
    }
    return false
  }
  const added = db
    .query(`insert or ignore into hub_star (user_id, project_id, time_created) values (?, ?, ?)`)
    .run(userID, projectID, Date.now())
  if (added.changes > 0) {
    db.query(`update hub_project set stars = stars + 1 where id = ?`).run(projectID)
  }
  return true
}

export type Post = {
  id: string
  userID: string
  userHandle: string
  slug: string
  kind: string
  title: string
  body: string
  abstract: string | null
  authors: string | null
  tags: string
  projectID: string | null
  status: string
  likes: number
  timeCreated: number
}

export type Comment = {
  id: string
  userHandle: string
  userID: string
  body: string
  timeCreated: number
}

const postColumns = `
  p.id, p.user_id as userID, u.handle as userHandle, p.slug, p.kind, p.title, p.body,
  p.abstract, p.authors, p.tags, p.project_id as projectID, p.status, p.time_created as timeCreated,
  (select count(*) from hub_like l where l.target_type = 'post' and l.target_id = p.id) as likes
`

export function createPost(
  db: Database,
  input: {
    id: string
    userID: string
    slug: string
    kind: string
    title: string
    body: string
    abstract: string | null
    authors: string | null
    tags: string
    projectID: string | null
    status: string
  },
): void {
  const now = Date.now()
  db.query(
    `insert into hub_post (id, user_id, slug, kind, title, body, abstract, authors, tags, project_id, status, time_created, time_updated)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userID,
    input.slug,
    input.kind,
    input.title,
    input.body,
    input.abstract,
    input.authors,
    input.tags,
    input.projectID,
    input.status,
    now,
    now,
  )
}

export function findPost(db: Database, id: string): Post | null {
  return db
    .query(`select ${postColumns} from hub_post p join hub_user u on u.id = p.user_id where p.id = ?`)
    .get(id) as Post | null
}

export function findPostBySlug(db: Database, handle: string, slug: string): Post | null {
  return db
    .query(`select ${postColumns} from hub_post p join hub_user u on u.id = p.user_id where u.handle = ? and p.slug = ?`)
    .get(handle, slug) as Post | null
}

export function postSlugTaken(db: Database, userID: string, slug: string): boolean {
  return db.query(`select 1 from hub_post where user_id = ? and slug = ?`).get(userID, slug) !== null
}

export function listPosts(db: Database, limit = 50): Post[] {
  return db
    .query(
      `select ${postColumns}
       from hub_post p join hub_user u on u.id = p.user_id
       where p.status = 'published'
       order by p.time_created desc
       limit ?`,
    )
    .all(limit) as Post[]
}

export function listPostsByUser(db: Database, userID: string, includeDrafts = false): Post[] {
  const where = includeDrafts ? "" : `where p.status = 'published'`
  return db
    .query(
      `select ${postColumns}
       from hub_post p join hub_user u on u.id = p.user_id
       ${where}
       order by p.time_created desc`,
    )
    .all(userID) as Post[]
}

export function listFollowingFeed(db: Database, followerID: string, limit = 50): { posts: Post[]; projects: Project[] } {
  return {
    posts: db
      .query(
        `select ${postColumns}
         from hub_post p join hub_user u on u.id = p.user_id
         where p.status = 'published'
           and p.user_id in (select followee_id from hub_follow where follower_id = ?)
         order by p.time_created desc limit ?`,
      )
      .all(followerID, limit) as Post[],
    projects: db
      .query(
        `select ${projectColumns}
         from hub_project p join hub_user u on u.id = p.owner_id
         where p.visibility = 'public'
           and p.owner_id in (select followee_id from hub_follow where follower_id = ?)
         order by p.time_created desc limit ?`,
      )
      .all(followerID, limit) as Project[],
  }
}

export function createComment(db: Database, input: {
  id: string
  userID: string
  targetType: string
  targetID: string
  body: string
}): void {
  db.query(
    `insert into hub_comment (id, user_id, target_type, target_id, body, time_created) values (?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.userID, input.targetType, input.targetID, input.body, Date.now())
}

export function listComments(db: Database, targetType: string, targetID: string): Comment[] {
  return db
    .query(
      `select c.id, c.user_id as userID, u.handle as userHandle, c.body, c.time_created as timeCreated
       from hub_comment c join hub_user u on u.id = c.user_id
       where c.target_type = ? and c.target_id = ?
       order by c.time_created`,
    )
    .all(targetType, targetID) as Comment[]
}

export function findComment(db: Database, id: string): { id: string; userID: string; targetType: string; targetID: string } | null {
  return db
    .query(`select id, user_id as userID, target_type as targetType, target_id as targetID from hub_comment where id = ?`)
    .get(id) as { id: string; userID: string; targetType: string; targetID: string } | null
}

export function deleteComment(db: Database, id: string): void {
  db.query(`delete from hub_comment where id = ?`).run(id)
}

export function hasLiked(db: Database, userID: string, targetType: string, targetID: string): boolean {
  return (
    db.query(`select 1 from hub_like where user_id = ? and target_type = ? and target_id = ?`).get(userID, targetType, targetID) !==
    null
  )
}

export function toggleLike(db: Database, userID: string, targetType: string, targetID: string): boolean {
  const existing = hasLiked(db, userID, targetType, targetID)
  if (existing) {
    db.query(`delete from hub_like where user_id = ? and target_type = ? and target_id = ?`).run(
      userID,
      targetType,
      targetID,
    )
    return false
  }
  db
    .query(`insert or ignore into hub_like (user_id, target_type, target_id, time_created) values (?, ?, ?, ?)`)
    .run(userID, targetType, targetID, Date.now())
  return true
}

export function likeCount(db: Database, targetType: string, targetID: string): number {
  const row = db
    .query(`select count(*) as count from hub_like where target_type = ? and target_id = ?`)
    .get(targetType, targetID) as { count: number }
  return row.count
}

export function isFollowing(db: Database, followerID: string, followeeID: string): boolean {
  return db.query(`select 1 from hub_follow where follower_id = ? and followee_id = ?`).get(followerID, followeeID) !== null
}

export function toggleFollow(db: Database, followerID: string, followeeID: string): boolean {
  if (isFollowing(db, followerID, followeeID)) {
    db.query(`delete from hub_follow where follower_id = ? and followee_id = ?`).run(followerID, followeeID)
    return false
  }
  db
    .query(`insert or ignore into hub_follow (follower_id, followee_id, time_created) values (?, ?, ?)`)
    .run(followerID, followeeID, Date.now())
  return true
}

export function followCounts(db: Database, userID: string): { followers: number; following: number } {
  return db
    .query(
      `select
         (select count(*) from hub_follow where followee_id = ?) as followers,
         (select count(*) from hub_follow where follower_id = ?) as following`,
    )
    .get(userID, userID) as { followers: number; following: number }
}

export function listBranches(db: Database, projectID: string): Branch[] {
  return db
    .query(
      `select id, project_id as projectID, name, head_version_id as headVersionID,
              from_version_id as fromVersionID, time_created as timeCreated
       from hub_branch where project_id = ? order by name`,
    )
    .all(projectID) as Branch[]
}

export function findBranch(db: Database, projectID: string, name: string): Branch | null {
  return db
    .query(
      `select id, project_id as projectID, name, head_version_id as headVersionID,
              from_version_id as fromVersionID, time_created as timeCreated
       from hub_branch where project_id = ? and name = ?`,
    )
    .get(projectID, name) as Branch | null
}

/** Records a branch's head, creating the branch on its first version. */
export function saveBranchHead(
  db: Database,
  input: { id: string; projectID: string; name: string; headVersionID: string; fromVersionID: string | null },
): void {
  const existing = findBranch(db, input.projectID, input.name)
  if (existing) {
    db.query(`update hub_branch set head_version_id = ? where id = ?`).run(input.headVersionID, existing.id)
    return
  }
  db.query(
    `insert into hub_branch (id, project_id, name, head_version_id, from_version_id, time_created)
     values (?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.projectID, input.name, input.headVersionID, input.fromVersionID, Date.now())
}

/** Versions from one version back to the project's first one. */
export function ancestry(db: Database, versionID: string | null): Version[] {
  const chain: Version[] = []
  const seen = new Set<string>()
  let current = versionID
  while (current && !seen.has(current)) {
    seen.add(current)
    const version = findVersionByID(db, current)
    if (!version) break
    chain.push(version)
    current = version.parentID
  }
  return chain
}

export function createToken(
  db: Database,
  input: { id: string; userID: string; name: string; hash: string; prefix: string },
): void {
  db.query(
    `insert into hub_token (id, user_id, name, hash, prefix, time_created, time_used)
     values (?, ?, ?, ?, ?, ?, null)`,
  ).run(input.id, input.userID, input.name, input.hash, input.prefix, Date.now())
}

export function listTokens(db: Database, userID: string): Token[] {
  return db
    .query(
      `select id, name, prefix, time_created as timeCreated, time_used as timeUsed
       from hub_token where user_id = ? order by time_created desc`,
    )
    .all(userID) as Token[]
}

export function findToken(db: Database, hash: string): { id: string; userID: string; timeUsed: number | null } | null {
  return db.query(`select id, user_id as userID, time_used as timeUsed from hub_token where hash = ?`).get(hash) as {
    id: string
    userID: string
    timeUsed: number | null
  } | null
}

/** Only writes once a minute, so an authenticated read is not a database write. */
export function touchToken(db: Database, id: string, timeUsed: number | null): void {
  if (timeUsed && Date.now() - timeUsed < 60_000) return
  db.query(`update hub_token set time_used = ? where id = ?`).run(Date.now(), id)
}

export function deleteToken(db: Database, id: string, userID: string): boolean {
  return db.query(`delete from hub_token where id = ? and user_id = ?`).run(id, userID).changes > 0
}

export function listFollowingIDs(db: Database, followerID: string): string[] {
  const rows = db.query(`select followee_id as id from hub_follow where follower_id = ?`).all(followerID) as Array<{
    id: string
  }>
  return rows.map((row) => row.id)
}

const musicColumns = `id, title, artist, genre, duration, license, blob_path as blobPath, user_id as userID, plays, time_created as timeCreated`

export function createMusicTrack(
  db: Database,
  input: { id: string; title: string; artist: string; genre: string; duration: number; license: string; blobPath: string; userID: string | null },
): MusicTrack {
  const now = Date.now()
  db.query(
    `insert into hub_music_track (id, title, artist, genre, duration, license, blob_path, user_id, plays, time_created)
     values (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(input.id, input.title, input.artist, input.genre, input.duration, input.license, input.blobPath, input.userID, now)
  return findMusicTrack(db, input.id)!
}

export function listMusicTracks(db: Database, genre?: string, limit = 50): MusicTrack[] {
  if (genre) {
    return db
      .query(`select ${musicColumns} from hub_music_track where genre = ? order by time_created desc limit ?`)
      .all(genre, limit) as MusicTrack[]
  }
  return db
    .query(`select ${musicColumns} from hub_music_track order by time_created desc limit ?`)
    .all(limit) as MusicTrack[]
}

export function findMusicTrack(db: Database, id: string): MusicTrack | null {
  return db.query(`select ${musicColumns} from hub_music_track where id = ?`).get(id) as MusicTrack | null
}

export function incrementMusicPlays(db: Database, id: string): void {
  db.query(`update hub_music_track set plays = plays + 1 where id = ?`).run(id)
}
