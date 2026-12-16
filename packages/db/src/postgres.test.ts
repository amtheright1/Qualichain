import { expect, it } from "vitest";
import { postgresOptions } from "./postgres";

it("requires TLS verification and refuses URL driver overrides", () => {
  const url = `postgresql://fixture:${crypto.randomUUID()}@db.invalid/isolated`;
  expect(postgresOptions(`${url}?sslmode=require`)).toMatchObject({
    ssl: { rejectUnauthorized: true },
    connectionString: url,
  });
  for (const input of [
    undefined,
    "https://db.invalid",
    `${url}?sslmode=disable`,
    `${url}?sslcert=local`,
    `${url}?options=test`,
  ])
    expect(() => postgresOptions(input)).toThrow();
});
