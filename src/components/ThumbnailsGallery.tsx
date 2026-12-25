import { useEffect, useMemo, useRef, useState } from "react";
import { Contrast, Download, Grid2x2, Image as ImageIcon, Maximize2, Smartphone, X } from "lucide-react";
import type { ScarletMediaItem } from "../../shared/types";
import { api } from "@/lib/api";

interface ThumbnailsGalleryProps {
  media: ScarletMediaItem[];
  projectName: string;
}

export function ThumbnailsGallery({ media, projectName }: ThumbnailsGalleryProps) {
  const [viewMode, setViewMode] = useState<"grid" | "phone">("grid");
  const [grayscale, setGrayscale] = useState(false);
  const [showDurationBadge, setShowDurationBadge] = useState(true);
  const [lightbox, setLightbox] = useState<ScarletMediaItem | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const images = useMemo(
    () => media.filter((m) => m.kind === "image" || m.kind === "graphic"),
    [media]
  );

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (lightbox && !dlg.open) {
      dlg.showModal();
    } else if (!lightbox && dlg.open) {
      dlg.close();
    }
  }, [lightbox]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Sub-toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-6">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium text-foreground">Thumbnails & Images</h2>
          <span className="badge font-mono text-[11px]" data-variant="secondary">
            {images.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Basecoat Tabs */}
          <div className="tabs">
            <nav role="tablist" aria-label="Thumbnail view mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                className="gap-1.5 text-xs"
              >
                <Grid2x2 className="size-3.5" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "phone"}
                onClick={() => setViewMode("phone")}
                className="gap-1.5 text-xs"
              >
                <Smartphone className="size-3.5" />
                <span>Phone (168px)</span>
              </button>
            </nav>
          </div>

          <button
            type="button"
            className="btn text-xs"
            data-variant={grayscale ? "secondary" : "outline"}
            data-size="sm"
            onClick={() => setGrayscale((v) => !v)}
          >
            <Contrast className="size-3.5" />
            <span>B&W</span>
          </button>

          <button
            type="button"
            className="btn text-xs"
            data-variant={showDurationBadge ? "secondary" : "outline"}
            data-size="sm"
            onClick={() => setShowDurationBadge((v) => !v)}
          >
            YT Time Badge
          </button>
        </div>
      </div>

      {/* Gallery Surface */}
      <div className="flex-1 overflow-y-auto p-6">
        {images.length === 0 ? (
          <div className="mx-auto max-w-sm py-24 text-center">
            <ImageIcon className="mx-auto size-7 text-muted-foreground/60" />
            <p className="mt-3 text-sm font-medium text-foreground">No project images yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Thumbnails saved in Scarlet with <code className="font-mono">asset_add</code> appear here at full resolution.
            </p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {images.map((img) => {
              const src = api.mediaFileUrl(img.id);
              return (
                <div
                  key={img.id}
                  className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card"
                >
                  <div
                    onClick={() => setLightbox(img)}
                    className="relative aspect-video cursor-zoom-in overflow-hidden bg-black"
                  >
                    <img
                      src={src}
                      alt={img.name}
                      className={`size-full object-contain transition-[filter] duration-150 ${
                        grayscale ? "grayscale" : ""
                      }`}
                    />
                    {showDurationBadge && (
                      <span className="absolute right-2 bottom-2 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white">
                        14:28
                      </span>
                    )}
                    <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/70 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="size-3.5" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground" title={img.name}>
                        {img.name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {img.kind}
                        {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                      </p>
                    </div>
                    <a
                      href={src}
                      download={img.name}
                      className="btn shrink-0"
                      data-variant="ghost"
                      data-size="icon-sm"
                      title="Download original"
                    >
                      <Download className="size-4" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto max-w-lg space-y-3">
            <p className="text-xs text-muted-foreground">
              168px wide suggested-video preview. Verify focal contrast and headline legibility.
            </p>
            {images.map((img) => {
              const src = api.mediaFileUrl(img.id);
              const cleanTitle = img.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightbox(img)}
                  className="flex w-full gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-accent/50"
                >
                  <div className="relative h-[94px] w-[168px] shrink-0 overflow-hidden rounded-md bg-black">
                    <img
                      src={src}
                      alt={img.name}
                      className={`size-full object-cover ${grayscale ? "grayscale" : ""}`}
                    />
                    {showDurationBadge && (
                      <span className="absolute right-1 bottom-1 rounded bg-black/85 px-1 py-0.5 font-mono text-[10px] font-medium text-white">
                        14:28
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 py-0.5">
                    <p className="line-clamp-2 text-[13px] leading-snug font-medium text-foreground">
                      {cleanTitle}
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">{projectName}</p>
                    <p className="text-[11px] text-muted-foreground/75">12K views · 2 hours ago</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Native Basecoat <dialog class="dialog"> Lightbox */}
      <dialog
        ref={dialogRef}
        id="thumbnail-lightbox"
        className="dialog w-full max-w-5xl"
        onClose={() => setLightbox(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setLightbox(null);
        }}
      >
        {lightbox && (
          <div>
            <header className="flex flex-row items-center justify-between gap-4 pr-10">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">{lightbox.name}</h2>
                <p className="font-mono text-xs text-muted-foreground">
                  {lightbox.width && lightbox.height ? `${lightbox.width}×${lightbox.height} · ` : ""}
                  {lightbox.id}
                </p>
              </div>
              <a
                href={api.mediaFileUrl(lightbox.id)}
                download={lightbox.name}
                className="btn shrink-0"
                data-variant="outline"
                data-size="sm"
              >
                <Download className="size-3.5" />
                <span>Download</span>
              </a>
            </header>
            <section>
              <div className="overflow-hidden rounded-md border border-border bg-black">
                <img
                  src={api.mediaFileUrl(lightbox.id)}
                  alt={lightbox.name}
                  className={`max-h-[76vh] w-full object-contain ${grayscale ? "grayscale" : ""}`}
                />
              </div>
            </section>
            <button
              type="button"
              className="btn"
              data-variant="ghost"
              data-size="icon-sm"
              aria-label="Close dialog"
              onClick={() => setLightbox(null)}
            >
              <X className="size-4" />
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
