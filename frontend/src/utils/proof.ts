// для пруфа подходят только абсолютные ссылки http и https
export function getWebProofURL(proofURI: string): URL | null {
  try {
    const url = new URL(proofURI);

    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

// расширение берется из пути без параметров ссылки
export function getProofImageURL(proofURI: string): string | null {
  const url = getWebProofURL(proofURI);

  if (!url || !/\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname)) {
    return null;
  }

  return url.href;
}
