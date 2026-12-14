import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { clientIpFromHeaders } from "@/lib/auth/client-ip";
import { safeNextPath } from "@/lib/safe-redirect";
import { safeMarkdownUrl } from "@/components/content/Markdown";
import { isPublicPath, proxy } from "@/proxy";

describe("clientIpFromHeaders", () => {
  it("x-real-ip vor erstem Eintrag von x-forwarded-for, sonst unknown", () => {
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "203.0.113.1", "x-forwarded-for": "198.51.100.7" }))).toBe("203.0.113.1");
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": " 198.51.100.7 , 10.0.0.1" }))).toBe("198.51.100.7");
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": "2001:DB8::1" }))).toBe("2001:db8::1");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "<script>" }))).toBe("unknown");
    expect(clientIpFromHeaders(new Headers())).toBe("unknown");
  });
});

describe("safeNextPath", () => {
  it("nur relative interne Pfade", () => {
    expect(safeNextPath("/zusage")).toBe("/zusage");
    expect(safeNextPath("/blog/mein-artikel")).toBe("/blog/mein-artikel");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a?x=1", "/a//b", "", undefined, 42]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });
});

describe("Markdown-URLs (SECURITY.md §11)", () => {
  it("Links nur https, mailto, intern", () => {
    expect(safeMarkdownUrl("javascript:alert(1)", "href")).toBe("");
    expect(safeMarkdownUrl("data:text/html,x", "href")).toBe("");
    expect(safeMarkdownUrl("http://example.org", "href")).toBe("");
    expect(safeMarkdownUrl("https://example.org/a", "href")).toBe("https://example.org/a");
    expect(safeMarkdownUrl("mailto:a@b.de", "href")).toBe("mailto:a@b.de");
    expect(safeMarkdownUrl("/location", "href")).toBe("/location");
    expect(safeMarkdownUrl("//evil.com", "href")).toBe("");
  });
  it("Bilder nur aus /api/fotos/<id>", () => {
    expect(safeMarkdownUrl("/api/fotos/12", "src")).toBe("/api/fotos/12");
    expect(safeMarkdownUrl("https://tracker.example/pixel.gif", "src")).toBe("");
    expect(safeMarkdownUrl("/api/fotos/../x", "src")).toBe("");
  });
});

describe("proxy (optimistisch)", () => {
  const req = (path: string, cookie?: string) =>
    new NextRequest(new URL(path, "http://localhost:3000"), cookie ? { headers: { cookie } } : undefined);

  it("öffentliche Pfade", () => {
    for (const p of ["/login", "/l", "/admin/login", "/admin/setup", "/datenschutz", "/impressum"]) expect(isPublicPath(p)).toBe(true);
    for (const p of ["/", "/zusage", "/admin", "/api/fotos/1", "/loginx", "/l2"]) expect(isPublicPath(p)).toBe(false);
  });
  it("ohne Cookie: /api → 401, /admin → /admin/login, sonst /login?next=", async () => {
    const api = proxy(req("/api/fotos/1"));
    expect(api.status).toBe(401);
    expect(proxy(req("/admin")).headers.get("location")).toBe("http://localhost:3000/admin/login");
    expect(proxy(req("/zusage")).headers.get("location")).toBe("http://localhost:3000/login?next=%2Fzusage");
    expect(proxy(req("/")).headers.get("location")).toBe("http://localhost:3000/login");
  });
  it("mit wohlgeformtem Cookie durchlassen (echte Prüfung in der DAL)", () => {
    const res = proxy(req("/zusage", `hv_session=${"A".repeat(43)}`));
    expect(res.headers.get("location")).toBeNull();
    expect(proxy(req("/zusage", "hv_session=kurz")).headers.get("location")).toContain("/login");
  });
});
