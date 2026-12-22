set -e
mkdir -p tmp-audit
{
  sed -n '3470,3515p;4839,4845p;4960,4975p;5036,5243p;5658,5662p' src/App.tsx
  echo "=== HOOKS"
  grep -nE 'IntersectionObserver|setInterval|visibilit|offsetParent|window.scrollY|autoPlay|\.play\(\)' src/components/RotatingCategorySection.tsx src/components/videoAds/VideoAdHighlights.tsx src/components/PullToRefresh.tsx
  echo "=== CSS"
  grep -nE '\.appShell ?>|> ?main|main\.page ?\+|\.hero:first' src/App.css src/responsive.css | head -20
} > tmp-audit/render.txt
