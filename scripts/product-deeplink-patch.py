from pathlib import Path


def patch(path, old, new):
    file = Path(path)
    text = file.read_text(encoding="utf-8")
    if text.count(old) != 1:
        raise SystemExit(f"{path}: expected 1 match, got {text.count(old)}: {old!r}")
    file.write_text(text.replace(old, new), encoding="utf-8")


# Telegram post button points to the exact product
patch("backend/telegramProductPublisherRuntime.js", '''function productUrl() {
  // Telegram product broadcasts intentionally use only the canonical
  // storefront URL. Product-specific query/deep-link parameters are disabled.
  return CANONICAL_STORE_URL + "/";
}''', '''function productUrl(product) {
  const code = String(product?.product_code || "").trim();
  return code ? `${CANONICAL_STORE_URL}/?product=${encodeURIComponent(code)}` : `${CANONICAL_STORE_URL}/`;
}''')

# The storefront opens /?product=<code> on the product page
ANCHOR = '''  const [selectedColor, setSelectedColor] = useState("");\n'''
patch("src/App.tsx", ANCHOR, ANCHOR + '''  useEffect(() => {
    const ref = (new URLSearchParams(window.location.search).get("product") || "").trim();
    if (!ref) return;
    let cancelled = false;
    const openSharedProduct = async () => {
      setToast("Tovar ochilmoqda…");
      try {
        const params = new URLSearchParams({ search: ref, limit: "20" });
        const response = await fetch(`${API_URL}/api/products?${params.toString()}`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok || payload?.success !== true) throw new Error(`HTTP ${response.status}`);
        if (cancelled) return;
        const wanted = ref.toLowerCase();
        const product = (payload.data as Product[]).find((item) =>
          String((item as { product_code?: string }).product_code || "").toLowerCase() === wanted || String(item.id) === ref);
        window.history.replaceState(window.history.state, "", "/");
        if (!product) {
          setToast("Bu tovar topilmadi");
        } else {
          setToast("");
          if (pageRef.current !== "home") return;
          setSelectedProduct(product);
          setSelectedSize(product.sizes?.[0] || "");
          setSelectedColor(product.colors?.[0] || "");
          setPreviousPage("home");
          setPageHistory(["home", "product"]);
          setPage("product");
          return;
        }
      } catch (error) {
        console.warn("[GULI] Shared product could not be opened:", error);
        if (cancelled) return;
        setToast("Tovarni ochib bo‘lmadi. Sahifani yangilang.");
      }
      window.setTimeout(() => setToast(""), 3000);
    };
    void openSharedProduct();
    return () => { cancelled = true; };
  }, []);
''')
