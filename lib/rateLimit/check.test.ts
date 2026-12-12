import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/rateLimit/check";

function req(headers: Record<string, string>): Request {
  return new Request("https://example.com", { headers });
}

describe("clientIp", () => {
  it("priorise x-vercel-forwarded-for", () => {
    expect(
      clientIp(
        req({
          "x-vercel-forwarded-for": "203.0.113.1, 10.0.0.1",
          "x-real-ip": "198.51.100.2",
          "x-forwarded-for": "192.0.2.3",
        }),
      ),
    ).toBe("203.0.113.1");
  });
  it("utilise x-real-ip ensuite", () => {
    expect(clientIp(req({ "x-real-ip": "198.51.100.2", "x-forwarded-for": "192.0.2.3" }))).toBe("198.51.100.2");
  });
  it("utilise x-forwarded-for en dernier recours", () => {
    expect(clientIp(req({ "x-forwarded-for": "192.0.2.3, 10.0.0.1" }))).toBe("192.0.2.3");
  });
  it("renvoie unknown sans en-tête", () => {
    expect(clientIp(req({}))).toBe("unknown");
  });
});