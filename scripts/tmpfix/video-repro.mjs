// Real Chromium run of the two ad video components inside a kept (hidden) page.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";

execSync("ffmpeg -y -loglevel error -f lavfi -i testsrc=size=160x160:rate=15 -t 20 -c:v libvpx /tmp/v.webm");
writeFileSync("scripts/tmpfix/entry.jsx", `
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { VideoAdCard } from "../../src/components/videoAds/VideoAdCard";
import { VideoAdHighlights } from "../../src/components/videoAds/VideoAdHighlights";
const ad = { id: "1", title: "t", video_url: "https://app.test/v.webm" };
function App() {
  const [page, setPage] = useState("home");
  const [ads, setAds] = useState([]);
  window.go = setPage; window.loadAds = () => setAds([ad]);
  useEffect(() => {
    document.querySelectorAll(".guliKept").forEach((box) => box.querySelectorAll("video").forEach((video) => {
      if (box.dataset.page !== page) { if (!video.paused) { video.dataset.guliResume = "1"; video.pause(); } }
      else if (video.dataset.guliResume) { delete video.dataset.guliResume; void video.play().catch(() => {}); }
    }));
  }, [page]);
  return <div className="guliKept" data-page="home" style={{ display: page === "home" ? "contents" : "none" }}>
    {ads.map((a) => <VideoAdCard key={a.id} ad={a} />)}<VideoAdHighlights ads={ads} />
  </div>;
}
createRoot(document.getElementById("root")).render(<App />);
`);
await build({
  entryPoints: ["scripts/tmpfix/entry.jsx"], bundle: true, outfile: "/tmp/bundle.js", jsx: "automatic",
  loader: { ".css": "empty" }, define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' },
});

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
async function open() {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.endsWith("/v.webm")) return route.fulfill({ contentType: "video/webm", body: readFileSync("/tmp/v.webm") });
    if (url.endsWith("/bundle.js")) return route.fulfill({ contentType: "text/javascript", body: readFileSync("/tmp/bundle.js") });
    if (url === "https://app.test/") return route.fulfill({ contentType: "text/html", body: '<div id="root"></div><script src="/bundle.js"></script>' });
    return route.fulfill({ status: 204, body: "" });
  });
  await page.goto("https://app.test/");
  await page.waitForFunction(() => window.go);
  return page;
}
const playing = (page) => page.evaluate(() => [...document.querySelectorAll("video")].map((v) => !v.paused));
const wait = (page) => page.waitForTimeout(2500);

let p = await open();
await p.evaluate(() => window.loadAds()); await wait(p);
console.log("A visible Home, playing:", JSON.stringify(await playing(p)));
await p.evaluate(() => window.go("profile")); await wait(p);
console.log("B after leaving Home, playing:", JSON.stringify(await playing(p)));
await p.evaluate(() => window.go("home")); await wait(p);
console.log("C after returning, playing:", JSON.stringify(await playing(p)));
p = await open();
await p.evaluate(() => window.go("profile")); await p.evaluate(() => window.loadAds()); await wait(p);
console.log("D ads arrive while hidden, playing:", JSON.stringify(await playing(p)));
await p.evaluate(() => window.go("home")); await wait(p);
console.log("E then open Home, playing:", JSON.stringify(await playing(p)));
await browser.close();
