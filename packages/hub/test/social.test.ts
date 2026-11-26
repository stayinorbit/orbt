import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  createComment,
  createPost,
  createProject,
  createUser,
  deleteComment,
  findComment,
  findPost,
  findPostBySlug,
  followCounts,
  hasLiked,
  isFollowing,
  likeCount,
  listComments,
  listFollowingFeed,
  listFollowingIDs,
  listPosts,
  listPostsByUser,
  openDatabase,
  postSlugTaken,
  projectSlugTaken,
  toggleFollow,
  toggleLike,
} from "../src/db"

function setup() {
  const directory = path.join(os.tmpdir(), `orbt-hub-${randomUUID()}`)
  return { db: openDatabase(path.join(directory, "hub.db")), directory }
}

test("creates and lists posts, hiding drafts from public feeds", async () => {
  const { db, directory } = setup()
  try {
    const user = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    createPost(db, {
      id: randomUUID(),
      userID: user.id,
      slug: "hello",
      kind: "post",
      title: "Hello",
      body: "# Hi\n\nWorld.",
      abstract: null,
      authors: null,
      tags: "intro",
      projectID: null,
      status: "published",
    })
    createPost(db, {
      id: randomUUID(),
      userID: user.id,
      slug: "wip",
      kind: "research",
      title: "Work in progress",
      body: "Not ready.",
      abstract: "An abstract.",
      authors: "A. Nik",
      tags: "",
      projectID: null,
      status: "draft",
    })

    expect(findPostBySlug(db, "nik", "hello")?.title).toBe("Hello")
    expect(findPostBySlug(db, "nik", "wip")?.status).toBe("draft")
    expect(findPostBySlug(db, "nobody", "hello")).toBeNull()
    expect(postSlugTaken(db, user.id, "hello")).toBe(true)
    expect(postSlugTaken(db, user.id, "other")).toBe(false)

    expect(listPosts(db).map((post) => post.slug)).toEqual(["hello"])
    expect(listPostsByUser(db, user.id, false).map((post) => post.slug)).toEqual(["hello"])
    expect(listPostsByUser(db, user.id, true).map((post) => post.slug)).toEqual(["wip", "hello"])
    expect(listPostsByUser(db, user.id, true)[0]).toMatchObject({
      kind: "research",
      abstract: "An abstract.",
      authors: "A. Nik",
      userHandle: "nik",
    })
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("likes toggle per user and count per target", async () => {
  const { db, directory } = setup()
  try {
    const author = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    const reader = createUser(db, { id: randomUUID(), handle: "ada", displayName: "Ada" })
    const postID = randomUUID()
    createPost(db, {
      id: postID,
      userID: author.id,
      slug: "hello",
      kind: "post",
      title: "Hello",
      body: "",
      abstract: null,
      authors: null,
      tags: "",
      projectID: null,
      status: "published",
    })

    expect(toggleLike(db, reader.id, "post", postID)).toBe(true)
    expect(toggleLike(db, reader.id, "post", postID)).toBe(false)
    expect(toggleLike(db, author.id, "post", postID)).toBe(true)
    expect(hasLiked(db, reader.id, "post", postID)).toBe(false)
    expect(likeCount(db, "post", postID)).toBe(1)
    expect(findPost(db, postID)?.likes).toBe(1)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("comments are listed, owned and deletable", async () => {
  const { db, directory } = setup()
  try {
    const author = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    const reader = createUser(db, { id: randomUUID(), handle: "ada", displayName: "Ada" })
    const postID = randomUUID()
    createPost(db, {
      id: postID,
      userID: author.id,
      slug: "hello",
      kind: "post",
      title: "Hello",
      body: "",
      abstract: null,
      authors: null,
      tags: "",
      projectID: null,
      status: "published",
    })

    createComment(db, { id: randomUUID(), userID: reader.id, targetType: "post", targetID: postID, body: "Nice." })
    createComment(db, { id: randomUUID(), userID: author.id, targetType: "post", targetID: postID, body: "Thanks!" })

    const comments = listComments(db, "post", postID)
    expect(comments.map((comment) => comment.body)).toEqual(["Nice.", "Thanks!"])
    expect(comments[0].userHandle).toBe("ada")

    const mine = findComment(db, comments[0].id)
    expect(mine).toMatchObject({ userID: reader.id, targetType: "post", targetID: postID })

    const otherID = randomUUID()
    createComment(db, { id: otherID, userID: reader.id, targetType: "user", targetID: "x", body: "x" })
    expect(findComment(db, otherID)).toMatchObject({ targetType: "user" })
    deleteComment(db, comments[0].id)
    expect(findComment(db, comments[0].id)).toBeNull()
    expect(listComments(db, "post", postID)).toHaveLength(1)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("follow toggles, counts and the following feed", async () => {
  const { db, directory } = setup()
  try {
    const nik = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    const ada = createUser(db, { id: randomUUID(), handle: "ada", displayName: "Ada" })

    createPost(db, {
      id: randomUUID(),
      userID: nik.id,
      slug: "hello",
      kind: "post",
      title: "Hello",
      body: "",
      abstract: null,
      authors: null,
      tags: "",
      projectID: null,
      status: "published",
    })
    createPost(db, {
      id: randomUUID(),
      userID: nik.id,
      slug: "secret",
      kind: "post",
      title: "Secret",
      body: "",
      abstract: null,
      authors: null,
      tags: "",
      projectID: null,
      status: "draft",
    })
    createProject(db, {
      id: randomUUID(),
      ownerID: nik.id,
      slug: "tools",
      name: "Tools",
      description: "",
      visibility: "public",
      license: null,
    })
    createProject(db, {
      id: randomUUID(),
      ownerID: nik.id,
      slug: "hidden",
      name: "Hidden",
      description: "",
      visibility: "private",
      license: null,
    })

    expect(isFollowing(db, ada.id, nik.id)).toBe(false)
    expect(toggleFollow(db, ada.id, nik.id)).toBe(true)
    expect(toggleFollow(db, ada.id, nik.id)).toBe(false)
    toggleFollow(db, ada.id, nik.id)

    expect(isFollowing(db, ada.id, nik.id)).toBe(true)
    expect(followCounts(db, nik.id)).toEqual({ followers: 1, following: 0 })
    expect(followCounts(db, ada.id)).toEqual({ followers: 0, following: 1 })
    expect(listFollowingIDs(db, ada.id)).toEqual([nik.id])

    const feed = listFollowingFeed(db, ada.id)
    expect(feed.posts.map((post) => post.slug)).toEqual(["hello"])
    expect(feed.projects.map((project) => project.slug)).toEqual(["tools"])
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test("slugs must be unique per user across projects and posts", async () => {
  const { db, directory } = setup()
  try {
    const user = createUser(db, { id: randomUUID(), handle: "nik", displayName: "Nik" })
    const other = createUser(db, { id: randomUUID(), handle: "ada", displayName: "Ada" })

    createProject(db, {
      id: randomUUID(),
      ownerID: user.id,
      slug: "demo",
      name: "Demo",
      description: "",
      visibility: "public",
      license: null,
    })

    expect(projectSlugTaken(db, user.id, "demo")).toBe(true)
    expect(postSlugTaken(db, user.id, "demo")).toBe(false)

    createPost(db, {
      id: randomUUID(),
      userID: user.id,
      slug: "demo",
      kind: "post",
      title: "Demo",
      body: "",
      abstract: null,
      authors: null,
      tags: "",
      projectID: null,
      status: "published",
    })
    expect(postSlugTaken(db, user.id, "demo")).toBe(true)
    expect(findPostBySlug(db, "nik", "demo")).not.toBeNull()

    // Same slug on another user's post and project is fine.
    expect(postSlugTaken(db, other.id, "demo")).toBe(false)
    expect(projectSlugTaken(db, other.id, "demo")).toBe(false)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})
