from pathlib import Path


def patch(path, old, new):
    file = Path(path)
    text = file.read_text(encoding="utf-8")
    if text.count(old) != 1:
        raise SystemExit(f"{path}: expected 1 match, got {text.count(old)}: {old!r}")
    file.write_text(text.replace(old, new), encoding="utf-8")


APP = "src/App.tsx"
FEED = "src/components/reels/ReelsFeed.tsx"

if "initialReelId={targetReelId" not in Path(APP).read_text(encoding="utf-8"):
    raise SystemExit("App.tsx does not pass targetReelId to ReelsFeed")

# 1. Open Reels directly for /reels links
patch(APP, '''        return "brand_profile";\n      }\n''', '''        return "brand_profile";\n      }\n      if (path === "/reels" || path === "/reels/") return "reels";\n''')

# 2. Read the shared reel id, and clean the URL after leaving Reels
patch(APP, '''  const [targetReelId, setTargetReelId] = useState<string | undefined>(undefined);\n''', '''  const [targetReelId, setTargetReelId] = useState<string | undefined>(() => {
    const { pathname, search } = window.location;
    if (pathname !== "/reels" && pathname !== "/reels/") return undefined;
    return new URLSearchParams(search).get("id") || undefined;
  });
  useEffect(() => {
    if (page !== "reels" && window.location.pathname.startsWith("/reels")) {
      window.history.replaceState(window.history.state, "", "/");
      setTargetReelId(undefined);
    }
  }, [page]);
''')

# 3. Do not trust a cache that lacks the requested reel
patch(FEED, '''    const cached = loadCachedPublicReels();\n    if (!orderBuiltRef.current) {\n      if (cached.length > 0) {\n''', '''    const cached = loadCachedPublicReels();
    const wanted = forceFirstIdRef.current;
    const missingWanted = !orderBuiltRef.current && Boolean(wanted) && !cached.some((r) => r.id === wanted);
    if (!orderBuiltRef.current) {
      if (cached.length > 0 && !missingWanted) {
''')
patch(FEED, '''    if (!force && cached.length > 0 && feedAgeMs() < REELS_FEED_FRESH_MS) {''', '''    if (!force && !missingWanted && cached.length > 0 && feedAgeMs() < REELS_FEED_FRESH_MS) {''')
patch(FEED, '''      applyIncoming(active);\n''', '''      applyIncoming(active);
      if (missingWanted && !active.some((r) => r.id === wanted)) {
        setToastMessage("Bu reel topilmadi");
        later(() => setToastMessage(null), 3000);
      }
''')
patch(FEED, '''        const fallback = loadReelsFromStorage().filter(''', '''        const fallback = (cached.length > 0 ? cached : loadReelsFromStorage()).filter(''')
patch(FEED, '''  }, [applyIncoming]);\n''', '''  }, [applyIncoming, later]);\n''')
