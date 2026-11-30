import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import { iconSvg } from "../../../scripts/make-icons.mjs";

const root = path.resolve(__dirname, "../../..");
const pub = (p: string) => path.join(root, "public", p);

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string) {
  const b = fs.readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

describe("web app manifest (#21)", () => {
  const manifest = JSON.parse(fs.readFileSync(pub("manifest.webmanifest"), "utf8"));

  it("opens standalone, named TLDR, on the app's background colour", () => {
    expect(manifest.short_name).toBe("TLDR");
    expect(manifest.name).toBe("TLDR Reader");
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toBe("#080B18");
    expect(manifest.theme_color).toBe("#080B18");
  });

  it("lists icons that exist at the sizes they claim, including a maskable one", () => {
    for (const icon of manifest.icons) {
      const [w, h] = icon.sizes.split("x").map(Number);
      expect(pngSize(pub(icon.src))).toEqual({ width: w, height: h });
    }
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  });
});

describe("index.html icon tags (#21)", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

  it("points iOS at a 180 px apple-touch-icon and names the home-screen icon TLDR", () => {
    const href = /rel="apple-touch-icon" href="\/([^"]+)"/.exec(html)?.[1];
    expect(href).toBeDefined();
    expect(pngSize(pub(href!))).toEqual({ width: 180, height: 180 });
    expect(html).toContain('name="apple-mobile-web-app-title" content="TLDR"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
  });

  it("fetches the manifest with credentials, since the site is behind Cloudflare Access", () => {
    expect(html).toMatch(/rel="manifest" href="\/manifest.webmanifest" crossorigin="use-credentials"/);
  });

  it("uses the SVG favicon and the app's background as theme colour", () => {
    expect(html).toContain('rel="icon" type="image/svg+xml" href="/favicon.svg"');
    expect(fs.existsSync(pub("favicon.svg"))).toBe(true);
    expect(html).toContain('name="theme-color" content="#080B18"');
  });
});

describe("iconSvg (#21)", () => {
  it("draws TL; over DR on the app background", () => {
    const svg = iconSvg();
    expect(svg).toContain(">TL;</text>");
    expect(svg).toContain(">DR</text>");
    expect(svg).toContain('fill="#080B18"');
    expect(svg).not.toContain("rx=");
  });
  it("rounds only the favicon, and shrinks the text for the maskable safe zone", () => {
    expect(iconSvg({ rounded: true })).toContain('rx="7"');
    expect(iconSvg({ scale: 0.8 })).toContain("scale(0.8)");
  });
  it("matches the committed favicon (run node scripts/make-icons.mjs after design changes)", () => {
    expect(fs.readFileSync(pub("favicon.svg"), "utf8")).toBe(iconSvg({ rounded: true }));
  });
});

describe("icon files in git (#21)", () => {
  it("aren't ignored, so a clean checkout and the Docker build get them", () => {
    // `git check-ignore` exits 1 when nothing is ignored, which execFileSync throws on.
    const files = ["public/icons/apple-touch-icon.png", "public/icons/icon-192.png", "public/icons/icon-512.png", "public/icons/icon-maskable-512.png", "public/favicon.svg", "public/manifest.webmanifest"];
    let ignored = "";
    try { ignored = execFileSync("git", ["check-ignore", ...files], { cwd: root, encoding: "utf8" }); } catch { /* none ignored */ }
    expect(ignored.trim()).toBe("");
  });
});
