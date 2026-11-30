"use client";

import { useEffect, useRef, useState } from "react";

const MAX_PHOTOS = 3;
const MAX_SIDE = 1280;
const QUALITY = 0.7;

// Phone photos are several MB; shrink each to a JPEG of at most 1280px on the
// long side so up to three fit in one form submission.
async function downscale(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, "image/jpeg", QUALITY));
    if (!blob) throw new Error("Couldn't compress the photo.");
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The overflow toggle, plus up to three photos while it's on. The
// compressed files go into a hidden file input named "photos", so the form
// still posts straight to the server action.
export default function OverflowPhotos({ overflow, onOverflowChange }: { overflow: boolean; onOverflowChange: (v: boolean) => void }) {
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hidden = useRef<HTMLInputElement>(null);

  const current = useRef(photos);
  current.current = photos;

  useEffect(() => {
    if (!hidden.current) return;
    try {
      const dt = new DataTransfer();
      photos.forEach(p => dt.items.add(p.file));
      hidden.current.files = dt.files;
    } catch {
      setError("This browser can't attach photos. The pickup will still be logged.");
    }
  }, [photos, overflow]);

  useEffect(() => () => current.current.forEach(p => URL.revokeObjectURL(p.url)), []);

  function remove(url: string) {
    URL.revokeObjectURL(url);
    setPhotos(prev => prev.filter(p => p.url !== url));
  }

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS - photos.length);
    e.target.value = "";
    if (!picked.length) return;
    setBusy(true);
    setError("");
    try {
      const files = await Promise.all(picked.map(downscale));
      setPhotos(prev => [...prev, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_PHOTOS));
    } catch {
      setError("Couldn't read that photo. Try taking it again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="pickup-toggle">
        <input id="overflow" name="overflow" type="checkbox" value="true" checked={overflow} onChange={e => onOverflowChange(e.target.checked)} />
        <span>Bin is overflowing / waste outside the bin</span>
      </label>

      {overflow && (
        <div className="photo-picker">
          <input ref={hidden} type="file" name="photos" multiple hidden tabIndex={-1} aria-hidden />
          <div>
            <label htmlFor="overflow-photo" className="pickup-photo-btn" aria-disabled={busy || photos.length >= MAX_PHOTOS}>
              {photos.length >= MAX_PHOTOS ? `${MAX_PHOTOS} photos added` : photos.length ?`Add another photo (${photos.length}/${MAX_PHOTOS})` : `Take a photo of the overflow (optional, up to ${MAX_PHOTOS})`}
            </label>
            <input id="overflow-photo" className="pickup-visually-hidden" type="file" accept="image/*" capture="environment" multiple
              onChange={add} disabled={busy || photos.length >= MAX_PHOTOS} />
          </div>
          {busy && <p className="photo-picker-note">Compressing&hellip;</p>}
          {error && <p className="banner banner-error" style={{ margin: 0 }}>{error}</p>}
          {photos.length > 0 && (
            <div className="photo-picker-previews">
              {photos.map((p, i) => (
                <figure key={p.url}>
                  <img src={p.url} alt={`Overflow photo ${i + 1}`} />
                  <button type="button" className="btn btn-secondary btn-small" aria-label={`Remove photo ${i + 1}`}
                    onClick={() => remove(p.url)}>&times;</button>
                </figure>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
