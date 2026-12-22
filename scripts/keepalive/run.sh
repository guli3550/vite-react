set -e
mkdir -p tmp-audit
{
  echo "TOTAL $(wc -l < src/App.tsx)"
  grep -nE 'page (===|!==) "|<main|</main>|<PullToRefresh|</PullToRefresh|<RotatingCategoriesSection|<VideoAdHighlights|<GuliMarketProfile|<ModernProfileView|<ReelsFeed|className="hero|^  return \(|^  const render' src/App.tsx
} > tmp-audit/index.txt
