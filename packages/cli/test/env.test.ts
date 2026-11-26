import { expect, test } from "bun:test"
import { Env } from "../src/env"

test("session environment omits server credentials", () => {
  const previousPassword = process.env.ORBT_PASSWORD
  const previousLegacyPassword = process.env.ORBT_SERVER_PASSWORD
  const previousValue = process.env.ORBT_SESSION_ENV_TEST
  process.env.ORBT_PASSWORD = "password"
  process.env.ORBT_SERVER_PASSWORD = "legacy"
  process.env.ORBT_SESSION_ENV_TEST = "included"

  const environment = Env.session()

  if (previousPassword === undefined) delete process.env.ORBT_PASSWORD
  else process.env.ORBT_PASSWORD = previousPassword
  if (previousLegacyPassword === undefined) delete process.env.ORBT_SERVER_PASSWORD
  else process.env.ORBT_SERVER_PASSWORD = previousLegacyPassword
  if (previousValue === undefined) delete process.env.ORBT_SESSION_ENV_TEST
  else process.env.ORBT_SESSION_ENV_TEST = previousValue

  expect(environment.ORBT_PASSWORD).toBeUndefined()
  expect(environment.ORBT_SERVER_PASSWORD).toBeUndefined()
  expect(environment.ORBT_SESSION_ENV_TEST).toBe("included")
})
