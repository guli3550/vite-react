"""One-off patch: stable feed order and mixed categories in "Barchasi"."""
import pathlib
import re


def patch(path, pattern, change, flags=0):
    file = pathlib.Path(path)
    source, count = re.subn(pattern, change, file.read_text(), flags=flags)
    assert count == 1, (path, pattern, count)
    file.write_text(source)


HELPER = '''function categoryKey(value) {
  const s = String(value || "").trim().toLowerCase();
  if (s.includes("tursik") || s.includes("trusik")) return "tursik";
  if (s.includes("penyuar") || s.includes("pinyuar")) return "penyuar";
  if (s.includes("byus")) return "byusgalter";
  return s;
}

// Round-robin across categories; rows keep their sort_order inside each category.
function mixByCategory(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = categoryKey(row.category);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const mixed = [];
  for (let i = 0; mixed.length < rows.length; i += 1) {
    for (const queue of groups.values()) if (i < queue.length) mixed.push(queue[i]);
  }
  return mixed;
}

'''

# 1. Client keeps the server order, so cards no longer jump up while scrolling.
patch(
    "src/App.tsx",
    r"\s*\.sort\(\(a, b\) => \{\s*const catA = normalizeCategory\(a\.category\);.*?"
    r"return \(a\.sort_order \|\| 0\) - \(b\.sort_order \|\| 0\);\s*\}\)",
    lambda m: "",
    re.S,
)
# The sort was the only user of this import; tsc rejects unused imports.
patch(
    "src/App.tsx",
    r"import \{ getSynchronizedCategories, normalizeCategory \}",
    lambda m: "import { getSynchronizedCategories }",
)

# 2. Vercel catalog (web, Telegram Mini App)
patch("api/_catalog.js", r"export async function listProducts", lambda m: HELPER + m.group(0))
patch(
    "api/_catalog.js",
    r'  if \(featured !== undefined\) query = query\.eq\("featured", Boolean\(featured\)\);\n',
    lambda m: m.group(0) + '''
  const wanted = String(category || "").trim();
  if (!wanted || wanted === "Barchasi") {
    const all = await query.range(0, 999);
    if (all.error) throw all.error;
    const rows = mixByCategory(all.data || []);
    const page = rows.slice(numOffset, numOffset + numLimit).map(toProduct);
    return {
      data: page,
      pagination: { limit: numLimit, offset: numOffset, total: rows.length, hasMore: numOffset + page.length < rows.length },
    };
  }
''',
)

# 3. Render catalog (gateway)
patch("backend/catalog.js", r"async function listProducts", lambda m: HELPER + m.group(0))
patch(
    "backend/catalog.js",
    r'  if \(featured !== undefined\) query = query\.eq\("featured", featured\);\n',
    lambda m: m.group(0) + '''
  if (!search?.trim() && (!category || category === "Barchasi")) {
    const all = await query.range(0, 999);
    if (all.error) throw all.error;
    const page = mixByCategory(all.data || []).slice(numOffset, numOffset + numLimit).map(toProduct);
    page.totalCount = (all.data || []).length;
    page.count = page.totalCount;
    return page;
  }
''',
)
