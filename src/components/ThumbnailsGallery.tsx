import { useMemo, useState } from "react";
import { Contrast, Download, Image as ImageIcon, Maximize2, Smartphone, Grid2x2, X } from "lucide-react";
import type { ScarletMediaItem } from "../../shared/types";
import { api } from "../lib/api";

interface ThumbnailsGalleryProps {
  media: ScarletMediaItem[];
  projectName: string;
}

export function ThumbnailsGallery({ media, projectName }: ThumbnailsGalleryProps) {
  const [viewMode, setViewMode] = useState<"grid" | "phone">("grid");
  const [grayscale, setGrayscale] = useState(false);
  const [showDurationBadge, setShowDurationBadge] = useState(true);
  const [lightbox, setLightbox] = useState<ScarletMediaItem | null>(null);

  const images = useMemo(
    () => media.filter((m) => m.kind === "image" || m.kind === "graphic"),
    [media]
  );

  return (
    <div className="flex flex-col h-full bg-[#0d0e11] overflow-hidden">
      {/* Toolbar */}
      <div className="px-6 py-3 border-b border-[#1e212b] bg-[#111318] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ImageIcon className="w-4 h-4 text-rose-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Project Thumbnails & Images
          </h2>
          <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-[#1b1e28] text-zinc-400 border border-[#282c3a]">
            {images.length} {images.length === 1 ? "image" : "images"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#181b23] rounded-lg p-0.5 border border-[#262a36]">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === "grid" ? "bg-rose-500/20 text-rose-200" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              Studio Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode("phone")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === "phone" ? "bg-rose-500/20 text-rose-200" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Phone Size (168px)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setGrayscale((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              grayscale
                ? "bg-zinc-200 text-zinc-950 border-white"
                : "bg-[#181b23] text-zinc-300 border-[#262a36] hover:border-zinc-500"
            }`}
            title="Check light/dark contrast in black & white"
          >
            <Contrast className="w-3.5 h-3.5" />
            B&W Check
          </button>

          <button
            type="button"
            onClick={() => setShowDurationBadge((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              showDurationBadge
                ? "bg-rose-500/15 text-rose-200 border-rose-500/40"
                : "bg-[#181b23] text-zinc-400 border-[#262a36]"
            }`}
          >
            YT Time Badge
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {images.length === 0 ? (
          <div className="max-w-md mx-auto text-center py-24 space-y-2">
            <ImageIcon className="w-8 h-8 text-zinc-600 mx-auto" />
            <p className="text-sm text-zinc-300 font-medium">No images or thumbnails in this Scarlet project yet</p>
            <p className="text-xs text-zinc-500">
              Any thumbnails saved via <code className="text-zinc-300">asset_add</code> or imported into Scarlet will appear here at full resolution.
            </p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 max-w-7xl mx-auto">
            {images.map((img) => {
              const src = api.mediaFileUrl(img.id);
              return (
                <div
                  key={img.id}
                  className="rounded-xl bg-[#13151c] border border-[#242836] overflow-hidden flex flex-col shadow-lg group"
                >
                  <div
                    onClick={() => setLightbox(img)}
                    className="relative aspect-video bg-[#090a0d] overflow-hidden cursor-zoom-in"
                  >
                    <img
                      src={src}
                      alt={img.name}
                      className={`w-full h-full object-contain transition-all duration-200 ${
                        grayscale ? "grayscale" : ""
                      }`}
                    />
                    {showDurationBadge && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[11px] font-semibold font-mono">
                        14:28
                      </span>
                    )}
                    <button
                      type="button"
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Inspect full size"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-100 truncate" title={img.name}>
                        {img.name}
                      </p>
                      <p className="text-xs text-zinc-500 font-mono mt-0.5">
                        {img.kind}
                        {img.width && img.height ? ` · ${img.width}×${img.height}` : ""}
                      </p>
                    </div>
                    <a
                      href={src}
                      download={img.name}
                      className="p-2 rounded-lg bg-[#1c202c] hover:bg-[#262b3a] text-zinc-300 hover:text-white transition-colors shrink-0"
                      title="Download original image"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Realistic YouTube Suggested-Video Phone Preview (168px wide thumbs) */
          <div className="max-w-lg mx-auto space-y-4">
            <p className="text-xs text-zinc-400">
              Actual 168px wide suggested-video size — verify the focal point and headline read immediately:
            </p>
            {images.map((img) => {
              const src = api.mediaFileUrl(img.id);
              const cleanTitle = img.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
              return (
                <div
                  key={img.id}
                  onClick={() => setLightbox(img)}
                  className="flex gap-3 p-3 rounded-xl bg-[#13151c] border border-[#242836] hover:border-zinc-600 cursor-pointer transition-colors"
                >
                  <div className="relative w-[168px] h-[94px] shrink-0 rounded-lg overflow-hidden bg-black">
                    <img
                      src={src}
                      alt={img.name}
                      className={`w-full h-full object-cover ${grayscale ? "grayscale" : ""}`}
                    />
                    {showDurationBadge && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/85 text-white text-[10px] font-semibold font-mono">
                        14:28
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex flex-col justify-between py-0.5">
                    <div>
                      <p className="text-[13px] font-semibold text-zinc-100 leading-snug line-clamp-2">
                        {cleanTitle}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1 truncate">{projectName}</p>
                      <p className="text-[11px] text-zinc-500">12K views · 2 hours ago</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-6"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-6xl w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-zinc-200">
              <div>
                <h3 className="text-sm font-semibold">{lightbox.name}</h3>
                <p className="text-xs text-zinc-400 font-mono">
                  {lightbox.width && lightbox.height ? `${lightbox.width}×${lightbox.height} · ` : ""}
                  {lightbox.id}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={api.mediaFileUrl(lightbox.id)}
                  download={lightbox.name}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={api.mediaFileUrl(lightbox.id)}
              alt={lightbox.name}
              className={`max-h-[82vh] w-full object-contain rounded-xl border border-zinc-800 bg-black ${
                grayscale ? "grayscale" : ""
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
