/** Helpers for videos inside Home/Catalog pages that stay mounted while hidden. */
export function isOnHiddenPage(element: Element | null): boolean {
  const page = element?.closest(".guliKept") as HTMLElement | null | undefined;
  return Boolean(page) && page!.style.display === "none";
}

/** Pause a video that started on a hidden page and let App.tsx resume it on return. */
export function pauseIfHiddenPage(video: HTMLVideoElement): void {
  if (!isOnHiddenPage(video)) return;
  video.dataset.guliResume = "1";
  video.pause();
}
