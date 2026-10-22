// Coordinates are in browser-decoded, orientation-corrected source pixels.
export function cropBounds(width, height, view) {
  const zoom = Math.min(4, Math.max(1, view.zoom));
  const size = Math.min(width, height) / zoom;
  const x = Math.min(width - size / 2, Math.max(size / 2, view.x));
  const y = Math.min(height - size / 2, Math.max(size / 2, view.y));
  return { zoom, x, y, size, left: x - size / 2, top: y - size / 2 };
}

export function drawProfileCrop(canvas, image, view) {
  const crop = cropBounds(image.naturalWidth, image.naturalHeight, view);
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, crop.left, crop.top, crop.size, crop.size, 0, 0, canvas.width, canvas.height);
}

export function exportProfileCrop(canvas) {
  // PNG preserves source transparency without introducing circular corners.
  // The fixed 800px canvas bounds memory and output size, even for noisy photos.
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob || blob.size > 5 * 1024 * 1024) reject(new Error("profilePhotoFailed"));
      else resolve(new File([blob], "profile-photo.png", { type: "image/png" }));
    }, "image/png");
  });
}
