export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Accept, Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Method Not Allowed" });
  }

  try {
    const response = await fetch(
      "https://api.github.com/repos/guli3550/vite-react/releases/latest",
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      }
    );

    if (!response.ok) {
      throw new Error(`GitHub release lookup failed: ${response.status}`);
    }

    const release = await response.json();
    const tag = String(release?.tag_name || "").trim();
    const version = tag.replace(/^android-v/i, "");
    const apk = Array.isArray(release?.assets)
      ? release.assets.find((asset) =>
          asset?.name === "GULI-MARKET.apk" &&
          asset?.state === "uploaded" &&
          Number(asset?.size) > 0 &&
          typeof asset?.browser_download_url === "string"
        )
      : null;

    if (
      release?.draft ||
      release?.prerelease ||
      !/^\d+\.\d+\.\d+(?:[-.][A-Za-z0-9.-]+)?$/.test(version) ||
      !apk
    ) {
      throw new Error("Latest public release does not contain a valid GULI-MARKET.apk");
    }

    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Guli-Android-Release", tag);
    return res.status(200).json({
      success: true,
      version,
      downloadUrl: apk.browser_download_url,
      publishedAt: release.published_at || null,
    });
  } catch (error) {
    console.error("Latest Android APK lookup failed:", error);
    res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
    return res.status(502).json({
      success: false,
      message: "Eng so‘nggi Android versiyasini hozircha aniqlab bo‘lmadi",
    });
  }
}
