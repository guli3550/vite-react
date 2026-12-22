set -e
cat > /tmp/patch.py <<'PY'
import re
P='src/App.tsx'; s=open(P,encoding='utf-8').read()
def sub(pat, new):
    global s
    s,n=re.subn(pat, lambda m:new(m), s)
    assert n==1, f'{n} matches: {pat}'

sub(r'\n[ \t]*key=\{page\}(?=\s*onTouchStart=\{handleTabTouchStart\})', lambda m:'')

sub(r'  const previousScrollPageRef = useRef<Page>\(page\);\n', lambda m:m[0]+'''  // Keep-alive: Home and Catalog stay mounted after the first visit.
  const visitedPagesRef = useRef(new Set<Page>());
  const leftPagesRef = useRef(new Set<Page>());
  visitedPagesRef.current.add(page);
  visitedPagesRef.current.forEach((p) => { if (p !== page) leftPagesRef.current.add(p); });
  const keptProps = (p: Page) => ({
    className: leftPagesRef.current.has(p) ? "guliKept seen" : "guliKept",
    "data-page": p,
    style: { display: page === p ? "contents" : "none" },
  });
  useEffect(() => {
    document.querySelectorAll<HTMLElement>(".guliKept").forEach((box) => {
      box.querySelectorAll("video").forEach((video) => {
        if (box.dataset.page !== page) {
          if (!video.paused) { video.dataset.guliResume = "1"; video.pause(); }
        } else if (video.dataset.guliResume) {
          delete video.dataset.guliResume;
          void video.play().catch(() => {});
        }
      });
    });
  }, [page]);
''')

sub(r'\{page === "home" && \(\s*<>', lambda m:'{visitedPagesRef.current.has("home") && (\n          <div {...keptProps("home")}>')
sub(r'</>(\s*\)\}\s*\{page === "catalog" && \()', lambda m:'</div>'+m[1])
sub(r'\{page === "catalog" && \(\s*<PullToRefresh', lambda m:'{visitedPagesRef.current.has("catalog") && (\n          <div {...keptProps("catalog")}>\n          <PullToRefresh')
sub(r'</PullToRefresh>(\s*\)\}\s*\{page === "product" && selectedProduct)', lambda m:'</PullToRefresh>\n          </div>'+m[1])

# hero timer only on Home
sub(r'if \(heroBanners\.length <= 1 \|\| isHeroDragging\) return;', lambda m:'if (page !== "home" || heroBanners.length <= 1 || isHeroDragging) return;')
sub(r'\}, \[heroBanners\.length, isHeroDragging\]\);', lambda m:'}, [page, heroBanners.length, isHeroDragging]);')

# per-category list cache
sub(r'  const loadProducts = useCallback\(async', lambda m:'''  const categoryListsRef = useRef(new Map<string, { rows: Product[]; hasMore: boolean }>());
  const activeListKeyRef = useRef("");
'''+m[0])
sub(r'    if \(append\) \{\n      if \(productsLoadingMoreRef', lambda m:'''    const listKey = `${effectiveCategory}|${normalizedSearch}`;
    if (!forceUnfiltered) activeListKeyRef.current = listKey;
    if (forceRefresh) categoryListsRef.current.clear();
    const savedList = categoryListsRef.current.get(listKey);
    if (!append && !forceRefresh && !silent && savedList) {
      productsOffsetRef.current = savedList.rows.length;
      productsHasMoreRef.current = savedList.hasMore;
      setProductsHasMore(savedList.hasMore);
      setProducts(savedList.rows);
      setProductsError("");
      setProductsLoading(false);
      return savedList.rows;
    }

'''+m[0])
sub(r'      const nextOffset = offset \+ rows\.length;\n', lambda m:'''      if (!forceUnfiltered && activeListKeyRef.current !== listKey) return rows;
'''+m[0])
sub(r'        if \(!append\) return rows;\n        const existingIds = new Set\(prev\.map\(\(p\) => String\(p\.id\)\)\);\n        const uniqueNew = rows\.filter\(\(p\) => !existingIds\.has\(String\(p\.id\)\)\);\n        return \[\.\.\.prev, \.\.\.uniqueNew\];\n', lambda m:'''        const existingIds = new Set(prev.map((p) => String(p.id)));
        const next = append ? [...prev, ...rows.filter((p) => !existingIds.has(String(p.id)))] : rows;
        categoryListsRef.current.set(listKey, { rows: next, hasMore });
        return next;
''')

# Back from Catalog goes Home but keeps category and search
sub(r'if \(selectedCategory !== "Barchasi" \|\| search\.trim\(\) !== "" \|\| page === "catalog"\) \{\s*setSelectedCategory\("Barchasi"\);\s*setSearch\(""\);\s*if \(page !== "home"\) \{\s*setPage\("home"\);\s*setPageHistory\(\["home"\]\);\s*\}', lambda m:'if (page === "catalog") {\n      setPage("home");\n      setPageHistory(["home"]);')
open(P,'w',encoding='utf-8').write(s)
with open('src/App.css','a',encoding='utf-8') as f:
    f.write('\n/* keep-alive: do not replay entrance animations */\n.guliKept.seen .hero,\n.guliKept.seen .section,\n.guliKept.seen .productCard,\n.guliKept.seen main.page { animation: none !important; }\n')
PY
rm -rf tmp-audit; mkdir -p tmp-audit /tmp/out
ok=0; tests=skipped
{
  python3 /tmp/patch.py && cp src/App.tsx src/App.css /tmp/out/ && bun install && bun run build && ok=1
} > /tmp/log.txt 2>&1 || true
if [ "$ok" = 1 ] && grep -q '"test"' package.json; then
  if bun run test > /tmp/test.txt 2>&1; then tests=pass; else tests=fail; fi
fi
git checkout -q -- . ':!tmp-audit'
git clean -fdq -e tmp-audit
if [ "$ok" = 1 ]; then cp /tmp/out/App.tsx /tmp/out/App.css src/; fi
{ echo "OK=$ok TESTS=$tests"; tail -n 8 /tmp/log.txt; [ -f /tmp/test.txt ] && tail -n 20 /tmp/test.txt; true; } > tmp-audit/build.txt
