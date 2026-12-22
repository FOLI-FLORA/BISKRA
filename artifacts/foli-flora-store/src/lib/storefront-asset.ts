export function storefrontImageUrl(filename: string): string {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
  const publicId = filename.replace(/\.[^.]+$/, '');
  if (cloudName) {
    return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/foli-flora/storefront/${publicId}`;
  }
  return `${import.meta.env.BASE_URL}assets/${filename}`;
}
