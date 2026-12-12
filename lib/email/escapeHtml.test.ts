import { describe, expect, it } from "vitest";
import { escapeHtml } from "@/lib/email/escapeHtml";

describe("escapeHtml", () => {
  it("échappe les balises", () => {
    expect(escapeHtml("<b>Test</b>")).toBe("&lt;b&gt;Test&lt;/b&gt;");
  });
  it("gère null et undefined", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });
  it("échappe les guillemets", () => {
    expect(escapeHtml(`a "b" & c`)).toBe("a &quot;b&quot; &amp; c");
  });
});