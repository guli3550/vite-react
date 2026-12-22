import { getCatalogVersion } from "./_catalog.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Method Not Allowed" });
  }

  try {
    const version = await getCatalogVersion();
    res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Guli-Catalog-Source", "supabase-catalog-version");
    return res.status(200).json({ success: true, version });
  } catch (error) {
    console.error("Catalog version lookup failed:", error);
    res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
    return res.status(502).json({ success: false, message: "Katalog versiyasini tekshirib bo‘lmadi" });
  }
}
