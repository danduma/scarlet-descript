import { useMemo, useState } from "react";
import { Contrast, Download, Grid2x2, Image as ImageIcon, Maximize2, Smartphone } from "lucide-react";
import type { ScarletMediaItem } from "../../shared/types";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Sub-toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b px-6">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium text-foreground">Thumbnails & Images</h2>
          <Badge variant="secondary" className="font-mono text-[11px] font-normal">
            {images.length}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "grid" | "phone")}>
            <TabsList className="h-8">
              <TabsTrigger value="grid" className="h-6.5 gap-1.5 px-2.5 text-xs">
                <Grid2x2 className="size-3.5" />
                Grid
              </TabsTrigger>
              <TabsTrigger value="phone" className="h-6.5 gap-1.5 px-2.5 text-xs">
                <Smartphone className="size-3.5" />
                Phone (168px)
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Button
            type="button"
            variant={grayscale ? "secondary" : "outline"}
            size="sm"
            onClick={() => setGrayscale((v) => !v)}
            className="h-8 text-xs"
          >
            <Contrast className="size-3.5" />
            B&W
          </Button>

          <Button
            type="button"
            variant={showDurationBadge ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowDurationBadge((v) => !v)}
            className="h-8 text-xs"
          >
            YT Time Badge
          </Button>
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
                  className="group flex flex-col overflow-hidden rounded-lg border bg-card"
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
                    <Button asChild variant="ghost" size="icon-sm" className="shrink-0">
                      <a href={src} download={img.name} title="Download original">
                        <Download className="size-4" />
                      </a>
                    </Button>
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
                  className="flex w-full gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent/50"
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

      {/* Fullscreen Lightbox Dialog */}
      <Dialog open={Boolean(lightbox)} onOpenChange={(open) => !open && setLightbox(null)}>
        <DialogContent className="max-w-5xl p-4 sm:max-w-5xl">
          {lightbox && (
            <>
              <DialogHeader className="flex-row items-center justify-between space-y-0 pr-8">
                <div className="min-w-0">
                  <DialogTitle className="truncate text-sm">{lightbox.name}</DialogTitle>
                  <DialogDescription className="font-mono text-xs">
                    {lightbox.width && lightbox.height ? `${lightbox.width}×${lightbox.height} · ` : ""}
                    {lightbox.id}
                  </DialogDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={api.mediaFileUrl(lightbox.id)} download={lightbox.name}>
                    <Download className="size-3.5" />
                    Download
                  </a>
                </Button>
              </DialogHeader>
              <div className="overflow-hidden rounded-md border bg-black">
                <img
                  src={api.mediaFileUrl(lightbox.id)}
                  alt={lightbox.name}
                  className={`max-h-[76vh] w-full object-contain ${grayscale ? "grayscale" : ""}`}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
