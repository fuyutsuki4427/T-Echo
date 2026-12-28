import { useState } from "react";
import { MagnifyingGlassMinus, MagnifyingGlassPlus, X } from "@phosphor-icons/react";
import type { ContentBlock } from "../types";
import { contentUrl } from "../lib/storage";

interface FigureLightboxProps {
  figure: ContentBlock | null;
  onClose: () => void;
}

export function FigureLightbox({ figure, onClose }: FigureLightboxProps) {
  const [zoom, setZoom] = useState(1);

  if (!figure || !figure.image_path) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={figure.en || "插图放大查看"}
      className="safe-top safe-bottom fixed inset-0 z-50 flex flex-col bg-black/92 text-white"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{figure.en}</div>
          <div className="truncate text-xs text-white/75">{figure.zh}</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            aria-label="缩小图片"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-white/15"
          >
            <MagnifyingGlassMinus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
            aria-label="放大图片"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-white/15"
          >
            <MagnifyingGlassPlus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              onClose();
            }}
            aria-label="关闭放大视图"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-white/15"
          >
            <X size={22} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        onClick={onClose}
        className="flex flex-1 items-center justify-center overflow-auto p-4"
      >
        <img
          src={contentUrl(figure.image_path)}
          alt={figure.en}
          onClick={(e) => {
            e.stopPropagation();
            setZoom((z) => (z === 1 ? 2 : 1));
          }}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: "center center",
            transition: "transform 180ms ease",
          }}
          className="max-h-full max-w-full cursor-zoom-in rounded-lg object-contain"
        />
      </div>
    </div>
  );
}
