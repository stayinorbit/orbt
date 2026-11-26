import { expect, test } from "bun:test"
import { createIntentCodingState, transitionIntentCoding, type IntentCodingState } from "./intent-coding-machine"

function ready(): IntentCodingState {
  let state = createIntentCodingState(true)
  state = transitionIntentCoding(state, { type: "typed" }).state
  state = transitionIntentCoding(state, { type: "debounce.fired", attempt: 1, offset: 0 }).state

  return transitionIntentCoding(state, {
    type: "resolved",
    attempt: 1,
    suggestion: { explanation: "hint", code: "const x = 1" },
  }).state
}

function asking(): IntentCodingState {
  let state = transitionIntentCoding(ready(), { type: "chat.open", attempt: 1 }).state

  return transitionIntentCoding(state, { type: "chat.input", text: "write a function" }).state
}

test("a question can be asked while idle, using the caret as its offset", () => {
  const idle = createIntentCodingState(true)
  const opened = transitionIntentCoding(idle, { type: "chat.open", attempt: 0, offset: 42 })
  const drafted = transitionIntentCoding(opened.state, { type: "chat.input", text: "add a guard" })
  const sent = transitionIntentCoding(drafted.state, { type: "chat.send" })

  expect(sent.state.status).toBe("answering")
  expect(sent.effects).toEqual([{ type: "chat.request", attempt: 0, text: "add a guard", offset: 42 }])
})

test("chat.send requests the AI with the typed text and caret offset", () => {
  const sent = transitionIntentCoding(asking(), { type: "chat.send" })

  expect(sent.state.status).toBe("answering")
  expect(sent.effects).toEqual([{ type: "chat.request", attempt: 1, text: "write a function", offset: 0 }])
})

test("the answer comes back as blocks with the same accept/reject flow", () => {
  const sent = transitionIntentCoding(asking(), { type: "chat.send" })

  const answered = transitionIntentCoding(sent.state, {
    type: "chat.resolved",
    attempt: 1,
    suggestion: { explanation: "done", code: "return 1" },
  })

  expect(answered.state).toMatchObject({ status: "ready", explanation: "done", blocks: ["return 1"] })
})

test("a failure keeps the draft for retry and stale answers are ignored", () => {
  const sent = transitionIntentCoding(asking(), { type: "chat.send" })
  const failed = transitionIntentCoding(sent.state, { type: "chat.failed", attempt: 1 })

  expect(failed.state).toMatchObject({ status: "chatting", draft: "write a function" })

  const stale = transitionIntentCoding(sent.state, {
    type: "chat.resolved",
    attempt: 99,
    suggestion: { explanation: "late", code: "late" },
  })

  expect(stale.state).toBe(sent.state)
})
