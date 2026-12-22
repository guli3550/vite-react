from pathlib import Path

def patch(path, pairs):
    p = Path(path)
    s = p.read_text()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old, s.count(old))
        s = s.replace(old, new)
    p.write_text(s)

patch("src/App.tsx", [
 ('import { createPortal } from "react-dom";\n', 'import { createPortal } from "react-dom";\nimport { ratingOf, reviewCountOf } from "./utils/productRating";\n'),
 ('const ratingValue = p.rating && p.rating > 0 ? p.rating : 5.0;', 'const ratingValue = ratingOf(p.rating);'),
 ('const reviewCount = p.reviews && p.reviews > 0 ? p.reviews : Math.floor(((p.id * 17) % 45) + 8);', 'const reviewCount = reviewCountOf(p.reviews);'),
 ('const productRating = selectedProduct.rating && selectedProduct.rating > 0 ? selectedProduct.rating : 5.0;', 'const productRating = ratingOf(selectedProduct.rating);'),
 ('const productReviewsCount = selectedProduct.reviews && selectedProduct.reviews > 0 ? selectedProduct.reviews : Math.floor(((selectedProduct.id * 17) % 45) + 8);', 'const productReviewsCount = reviewCountOf(selectedProduct.reviews);'),
 ('<span className="ratingVal">{ratingValue.toFixed(1)}</span>', '<span className="ratingVal">{ratingValue > 0 ? ratingValue.toFixed(1) : "\u2014"}</span>'),
 ('<strong className="detailRatingScore">{productRating.toFixed(1)}</strong>', '<strong className="detailRatingScore">{productRating > 0 ? productRating.toFixed(1) : "\u2014"}</strong>'),
 ('      if (!forceUnfiltered && activeListKeyRef.current !== listKey) return rows;\n',
  '      // A stale or Home-only response must not replace the list the customer selected.\n      if (activeListKeyRef.current !== listKey) {\n        if (forceUnfiltered && isUnfilteredHomeFeed && rows.length > 0) setHomeCatalogSnapshot(rows);\n        return rows;\n      }\n'),
 ('    } catch (error) {\n      if (!append) {\n        const message =\n          error instanceof Error ? error.message : "Mahsulotlarni yuklashda xatolik";',
  '    } catch (error) {\n      if (activeListKeyRef.current !== listKey) return [];\n      if (!append) {\n        const message =\n          error instanceof Error ? error.message : "Mahsulotlarni yuklashda xatolik";'),
 ('    if (productId == null) return;\n\n    setSelectedProduct((prev) =>',
  '    if (productId == null) return;\n\n    categoryListsRef.current.forEach((entry) => {\n      entry.rows = entry.rows.map((product) =>\n        product.id === productId ? { ...product, rating: newRating, reviews: newCount } : product);\n    });\n\n    setSelectedProduct((prev) =>'),
])

css = 'import "./VideoAdCard.css";\n'
patch("src/components/videoAds/VideoAdCard.tsx", [
 (css, css + 'import { isOnHiddenPage, pauseIfHiddenPage } from "../../utils/keepAliveVideo";\n'),
 ('    const handlePlayAttempt = () => {\n', '    const handlePlayAttempt = () => {\n      if (isOnHiddenPage(video)) return;\n'),
 ('                  onWaiting={() => {', '                  onPlay={(e) => pauseIfHiddenPage(e.currentTarget)}\n                  onWaiting={() => {'),
 ('                    setIsBuffering(true);\n                    if (videoRef.current?.paused && !isDismissed && !isFullscreen) {',
  '                    setIsBuffering(true);\n                    if (videoRef.current?.paused && !isDismissed && !isFullscreen && !isOnHiddenPage(videoRef.current)) {'),
 ('                  onCanPlay={() => {\n                    setIsBuffering(false);\n                    if (videoRef.current?.paused && !isDismissed && !isFullscreen) {',
  '                  onCanPlay={() => {\n                    setIsBuffering(false);\n                    if (videoRef.current?.paused && !isDismissed && !isFullscreen && !isOnHiddenPage(videoRef.current)) {'),
 ('if (v.paused && !isDismissed && !isFullscreen) {', 'if (v.paused && !isDismissed && !isFullscreen && !isOnHiddenPage(v)) {'),
])

css = 'import "./VideoAdHighlights.css";\n'
patch("src/components/videoAds/VideoAdHighlights.tsx", [
 (css, css + 'import { pauseIfHiddenPage } from "../../utils/keepAliveVideo";\n'),
 ('                  autoPlay\n', '                  autoPlay\n                  onPlay={(e) => pauseIfHiddenPage(e.currentTarget)}\n'),
])
