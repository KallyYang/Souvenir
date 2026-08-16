"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactCrop, {
  centerCrop,
  makeAspectCrop,
  type Crop,
  type PixelCrop,
} from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import type { MemoryEntry } from "@/lib/memories";

const CROP_MODES = [
  { value: "free", label: "自由裁切" },
  { value: "square", label: "1:1", aspect: 1 },
  { value: "standard", label: "4:3", aspect: 4 / 3 },
  { value: "widescreen", label: "16:9", aspect: 16 / 9 },
] as const;

const MIN_CROP_SIZE = 80;

type CropMode = (typeof CROP_MODES)[number]["value"];

interface Props {
  date: string;
  entry: MemoryEntry | null;
  onChange: (entry: MemoryEntry | null, date: string) => void;
  imageDirection?: "left" | "right";
}

function getCenteredAspectCrop(mediaWidth: number, mediaHeight: number, aspect: number): Crop {
  return centerCrop(
    makeAspectCrop(
      {
        unit: "%",
        width: 90,
      },
      aspect,
      mediaWidth,
      mediaHeight,
    ),
    mediaWidth,
    mediaHeight,
  );
}

function getDefaultFreeCrop(): Crop {
  return {
    unit: "%",
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  };
}

export default function DayDetail({ date, entry, onChange, imageDirection = "left" }: Props) {
  const [note, setNote] = useState(entry?.note || "");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [previewPhase, setPreviewPhase] = useState<"closed" | "opening" | "open" | "closing">("closed");
  const [previewOriginRect, setPreviewOriginRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [previewTargetRect, setPreviewTargetRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const thumbButtonRef = useRef<HTMLButtonElement | null>(null);
  const thumbImgRef = useRef<HTMLImageElement | null>(null);
  const previewImgRef = useRef<HTMLImageElement | null>(null);
  const previewTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const PREVIEW_ANIM_DURATION = 380;
  const [cropOpen, setCropOpen] = useState(false);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [cropImageUrl, setCropImageUrl] = useState<string | null>(null);
  const [cropMode, setCropMode] = useState<CropMode>("free");
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [cropViewport, setCropViewport] = useState<{ width: number; height: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cropImageRef = useRef<HTMLImageElement | null>(null);
  const cropContainerRef = useRef<HTMLDivElement | null>(null);

  const [displayedDate, setDisplayedDate] = useState(date);
  const [displayedEntry, setDisplayedEntry] = useState<MemoryEntry | null>(entry);
  const [imagePhase, setImagePhase] = useState<"idle" | "exit" | "enter">("idle");
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageBoxRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastImageHeightRef = useRef<number | null>(null);
  const bottomAnimFrameRef = useRef<number | null>(null);
  const noteSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedNoteRef = useRef<string>(entry?.note || "");
  const statusHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [statusVisible, setStatusVisible] = useState(false);
  const [noteFocused, setNoteFocused] = useState(false);
  const IMAGE_ANIM_DURATION = 200;
  const NOTE_AUTOSAVE_DELAY = 800;
  const STATUS_HIDE_DELAY = 2000;

  useEffect(() => {
    if (date === displayedDate) {
      setDisplayedEntry(entry);
      return;
    }
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
    setImagePhase("exit");
    exitTimerRef.current = setTimeout(() => {
      setDisplayedDate(date);
      setDisplayedEntry(entry);
      setImagePhase("enter");
      enterTimerRef.current = setTimeout(() => {
        setImagePhase("idle");
      }, IMAGE_ANIM_DURATION);
    }, IMAGE_ANIM_DURATION);
  }, [date, entry, displayedDate]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
      if (noteSaveTimerRef.current) clearTimeout(noteSaveTimerRef.current);
      if (statusHideTimerRef.current) clearTimeout(statusHideTimerRef.current);
      if (previewTransitionTimerRef.current) clearTimeout(previewTransitionTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setNote(entry?.note || "");
    lastSavedNoteRef.current = entry?.note || "";
    if (noteSaveTimerRef.current) {
      clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    if (statusHideTimerRef.current) {
      clearTimeout(statusHideTimerRef.current);
      statusHideTimerRef.current = null;
    }
    setStatusVisible(false);
    setNoteFocused(false);
    setError(null);
    setInfo(null);
    // 仅当切换日期时重置状态栏显示；保存成功引起的 entry.note 更新不应重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => {
    if (!entry) return;
    if (note === lastSavedNoteRef.current) return;

    if (statusHideTimerRef.current) {
      clearTimeout(statusHideTimerRef.current);
      statusHideTimerRef.current = null;
    }

    if (noteSaveTimerRef.current) {
      clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = setTimeout(() => {
      noteSaveTimerRef.current = null;
      void saveNote(note);
    }, NOTE_AUTOSAVE_DELAY);

    return () => {
      if (noteSaveTimerRef.current) {
        clearTimeout(noteSaveTimerRef.current);
        noteSaveTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note, date, entry?.imageKey]);

  useEffect(() => {
    if (noteFocused) return;
    if (saving) return;
    if (!statusVisible) return;
    if (noteSaveTimerRef.current) return;

    if (statusHideTimerRef.current) {
      clearTimeout(statusHideTimerRef.current);
    }
    statusHideTimerRef.current = setTimeout(() => {
      statusHideTimerRef.current = null;
      setStatusVisible(false);
    }, STATUS_HIDE_DELAY);

    return () => {
      if (statusHideTimerRef.current) {
        clearTimeout(statusHideTimerRef.current);
        statusHideTimerRef.current = null;
      }
    };
  }, [noteFocused, saving, statusVisible]);

  useLayoutEffect(() => {
    const imageBox = imageBoxRef.current;
    const bottom = bottomRef.current;
    if (!imageBox || !bottom) return;

    const runFlip = (nextHeight: number) => {
      const prevHeight = lastImageHeightRef.current;
      lastImageHeightRef.current = nextHeight;
      if (prevHeight === null) return;
      const delta = prevHeight - nextHeight;
      if (Math.abs(delta) < 0.5) return;

      if (bottomAnimFrameRef.current !== null) {
        cancelAnimationFrame(bottomAnimFrameRef.current);
        bottomAnimFrameRef.current = null;
      }

      bottom.style.transition = "none";
      bottom.style.transform = `translateY(${delta}px)`;

      bottomAnimFrameRef.current = requestAnimationFrame(() => {
        bottomAnimFrameRef.current = requestAnimationFrame(() => {
          bottom.style.transition =
            "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)";
          bottom.style.transform = "translateY(0)";
        });
      });
    };

    const initialRect = imageBox.getBoundingClientRect();
    lastImageHeightRef.current = initialRect.height;

    const observer = new ResizeObserver((entries) => {
      for (const e of entries) {
        const h = e.contentRect.height;
        runFlip(h);
      }
    });
    observer.observe(imageBox);

    return () => {
      observer.disconnect();
      if (bottomAnimFrameRef.current !== null) {
        cancelAnimationFrame(bottomAnimFrameRef.current);
        bottomAnimFrameRef.current = null;
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!cropOpen) {
      setCropViewport(null);
      return;
    }

    const element = cropContainerRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCropViewport({ width: rect.width, height: rect.height });
      }
    };

    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    window.addEventListener("resize", updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, [cropOpen]);

  function resetCropState() {
    setCropMode("free");
    setCrop(undefined);
    setCompletedCrop(undefined);
    setImageSize(null);
    cropImageRef.current = null;
  }

  function openCropper(file: File) {
    setError(null);
    setInfo(null);

    const MAX = 50 * 1024 * 1024;
    if (file.size > MAX) {
      setError("图片大小不能超过 50MB");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setSourceFile(file);
    setCropImageUrl(objectUrl);
    resetCropState();
    setCropOpen(true);
  }

  function closeCropper() {
    if (cropImageUrl) {
      URL.revokeObjectURL(cropImageUrl);
    }
    setCropOpen(false);
    setSourceFile(null);
    setCropImageUrl(null);
    resetCropState();
  }

  function applyCropMode(mode: CropMode, width: number, height: number) {
    const selectedMode = CROP_MODES.find((item) => item.value === mode);
    const aspect = selectedMode && "aspect" in selectedMode ? selectedMode.aspect : undefined;
    const nextCrop = aspect
      ? getCenteredAspectCrop(width, height, aspect)
      : getDefaultFreeCrop();

    setCropMode(mode);
    setCrop(nextCrop);
  }

  async function createCroppedFile(): Promise<File> {
    if (!cropImageRef.current || !completedCrop || !sourceFile) {
      throw new Error("裁切信息不完整");
    }

    const canvas = document.createElement("canvas");
    const scaleX = cropImageRef.current.naturalWidth / cropImageRef.current.width;
    const scaleY = cropImageRef.current.naturalHeight / cropImageRef.current.height;
    const pixelWidth = Math.max(1, Math.floor(completedCrop.width * scaleX));
    const pixelHeight = Math.max(1, Math.floor(completedCrop.height * scaleY));
    const pixelX = Math.floor(completedCrop.x * scaleX);
    const pixelY = Math.floor(completedCrop.y * scaleY);

    canvas.width = pixelWidth;
    canvas.height = pixelHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("无法创建裁切画布");
    }

    ctx.drawImage(
      cropImageRef.current,
      pixelX,
      pixelY,
      pixelWidth,
      pixelHeight,
      0,
      0,
      pixelWidth,
      pixelHeight,
    );

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), sourceFile.type || "image/png", 0.92);
    });

    if (!blob) {
      throw new Error("裁切导出失败");
    }

    return new File([blob], sourceFile.name, {
      type: blob.type || sourceFile.type,
      lastModified: Date.now(),
    });
  }

  async function handlePickFile(file: File) {
    if (!file) return;
    openCropper(file);
  }

  async function handleConfirmCrop() {
    let file: File;
    try {
      file = await createCroppedFile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "裁切失败");
      return;
    }

    closeCropper();

    setUploading(true);
    try {
      const sigRes = await fetch("/api/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, contentType: file.type }),
      });
      if (!sigRes.ok) {
        const data = await sigRes.json().catch(() => ({}));
        throw new Error(data.error || "获取上传地址失败");
      }
      const { uploadUrl, key, publicUrl } = (await sigRes.json()) as {
        uploadUrl: string;
        key: string;
        publicUrl: string;
      };

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`上传到 R2 失败 (${putRes.status})`);
      }

      const saveRes = await fetch("/api/memories", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          imageKey: key,
          imageUrl: publicUrl,
          note,
        }),
      });
      if (!saveRes.ok) {
        const data = await saveRes.json().catch(() => ({}));
        throw new Error(data.error || "保存失败");
      }
      const { entry: saved } = (await saveRes.json()) as {
        entry: MemoryEntry;
      };
      onChange(saved, date);
      setInfo("图片已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传失败");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function saveNote(noteValue: string) {
    if (!entry) return;
    setSaving(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/memories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, note: noteValue }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "保存失败");
      }
      const { entry: saved } = (await res.json()) as { entry: MemoryEntry };
      lastSavedNoteRef.current = noteValue;
      onChange(saved, date);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!entry) return;
    if (!confirm("确定要删除这一天的回忆吗？")) return;
    if (noteSaveTimerRef.current) {
      clearTimeout(noteSaveTimerRef.current);
      noteSaveTimerRef.current = null;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/memories?date=${encodeURIComponent(date)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "删除失败");
      }
      onChange(null, date);
      setNote("");
      lastSavedNoteRef.current = "";
      setInfo("已删除");
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setSaving(false);
    }
  }

  const noteDirty = !!entry && note !== (entry.note || "");

  function getViewportSize() {
    if (typeof window === "undefined") return { vw: 0, vh: 0 };
    const vw =
      window.visualViewport?.width ??
      document.documentElement.clientWidth ??
      window.innerWidth;
    const vh =
      window.visualViewport?.height ??
      document.documentElement.clientHeight ??
      window.innerHeight;
    return { vw, vh };
  }

  function computeTargetRect(natW: number, natH: number) {
    const { vw, vh } = getViewportSize();
    if (!vw || !vh) return null;
    // 移动端使用更小的内边距，桌面端保持 16px
    const padding = vw < 640 ? 8 : 16;
    const maxW = Math.min(1024, vw - padding * 2);
    const maxH = vh * 0.88;
    const ratio = natW / natH;
    let width = maxW;
    let height = width / ratio;
    if (height > maxH) {
      height = maxH;
      width = height * ratio;
    }
    const left = (vw - width) / 2;
    const top = (vh - height) / 2;
    return { top, left, width, height };
  }

  function measureThumbRect() {
    // 优先测量图片元素本身（避免按钮 border/padding 的偏差）
    const el = thumbImgRef.current ?? thumbButtonRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
  }

  function beginOpenAnimation() {
    const img = previewImgRef.current;
    if (!img) return;
    if (!img.naturalWidth || !img.naturalHeight) return;
    const target = computeTargetRect(img.naturalWidth, img.naturalHeight);
    if (!target) return;
    setPreviewTargetRect(target);
    // 下一帧触发到 open：让浏览器先提交 opening 阶段的 transform，再过渡到 open
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPreviewPhase("open");
      });
    });
  }

  function openPreview() {
    if (!displayedEntry?.imageUrl) return;
    const origin = measureThumbRect();
    if (!origin) return;
    setPreviewOriginRect(origin);
    setPreviewTargetRect(null);
    setPreviewPhase("opening");
  }

  function handlePreviewImgLoad() {
    if (previewPhase !== "opening") return;
    beginOpenAnimation();
  }

  // 兜底：若图片已被浏览器缓存，onLoad 可能不触发，用 useEffect 直接启动
  useEffect(() => {
    if (previewPhase !== "opening") return;
    const img = previewImgRef.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) {
      beginOpenAnimation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewPhase]);

  function closePreview() {
    if (previewPhase === "closed" || previewPhase === "closing") return;
    // 关闭前重新测量缩略图当前位置，避免布局变动导致偏差
    const origin = measureThumbRect();
    if (origin) setPreviewOriginRect(origin);
    setPreviewPhase("closing");
    if (previewTransitionTimerRef.current) {
      clearTimeout(previewTransitionTimerRef.current);
    }
    previewTransitionTimerRef.current = setTimeout(() => {
      previewTransitionTimerRef.current = null;
      setPreviewPhase("closed");
      setPreviewOriginRect(null);
      setPreviewTargetRect(null);
    }, PREVIEW_ANIM_DURATION);
  }

  const previewMounted = previewPhase !== "closed";

  // 计算预览 img 的 transform：
  // - 始终以 target 尺寸渲染 img；
  // - opening/closing 时，用 translate+scale 将其映射到缩略图矩形，
  //   使起点/终点在视觉上"看起来"就是缩略图（scale 至覆盖 origin 区域，配合 clip-path 裁掉多余部分以模拟 object-cover）。
  const previewTransformStyle = (() => {
    if (!previewTargetRect) {
      // 尚未确定 target：先以 origin 尺寸占位（opening 起始）
      if (!previewOriginRect) return null;
      return {
        width: `${previewOriginRect.width}px`,
        height: `${previewOriginRect.height}px`,
        transform: `translate3d(${previewOriginRect.left}px, ${previewOriginRect.top}px, 0)`,
        clipPath: "none",
        borderRadius: "0.75rem",
      };
    }
    const collapsed = previewPhase !== "open"; // opening / closing
    if (collapsed && previewOriginRect) {
      // 用 scale 把 target 尺寸压缩到 origin 大小，位置对齐 origin
      const scaleX = previewOriginRect.width / previewTargetRect.width;
      const scaleY = previewOriginRect.height / previewTargetRect.height;
      // 为模拟 object-cover（缩略图会裁切），选择较大的 scale 铺满，再用 clip-path 裁到 origin 大小
      const scale = Math.max(scaleX, scaleY);
      const scaledW = previewTargetRect.width * scale;
      const scaledH = previewTargetRect.height * scale;
      // 让缩放后的图像中心与 origin 中心对齐
      const originCenterX = previewOriginRect.left + previewOriginRect.width / 2;
      const originCenterY = previewOriginRect.top + previewOriginRect.height / 2;
      const tx = originCenterX - scaledW / 2;
      const ty = originCenterY - scaledH / 2;
      // clip-path 相对 img 元素坐标（img 未被 transform 前的盒子尺寸是 target）
      // 需要把 origin 区域换算到 img 本地坐标
      const clipLeftPx = (previewOriginRect.left - tx) / scale;
      const clipTopPx = (previewOriginRect.top - ty) / scale;
      const clipRightPx = clipLeftPx + previewOriginRect.width / scale;
      const clipBottomPx = clipTopPx + previewOriginRect.height / scale;
      const clipPath = `inset(${clipTopPx}px ${previewTargetRect.width - clipRightPx}px ${previewTargetRect.height - clipBottomPx}px ${clipLeftPx}px round ${0.75 / scale}rem)`;
      return {
        width: `${previewTargetRect.width}px`,
        height: `${previewTargetRect.height}px`,
        transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
        clipPath,
        borderRadius: "0rem",
      };
    }
    // open：完整目标位置
    return {
      width: `${previewTargetRect.width}px`,
      height: `${previewTargetRect.height}px`,
      transform: `translate3d(${previewTargetRect.left}px, ${previewTargetRect.top}px, 0) scale(1)`,
      clipPath: `inset(0px 0px 0px 0px round 1rem)`,
      borderRadius: "0rem",
    };
  })();

  return (
    <div className="mt-4">
      <div ref={imageBoxRef}>
        <div
          className={[
            "image-anim",
            imagePhase === "exit"
              ? imageDirection === "left"
                ? "image-anim-exit-left"
                : "image-anim-exit-right"
              : "",
            imagePhase === "enter"
              ? imageDirection === "left"
                ? "image-anim-enter-left"
                : "image-anim-enter-right"
              : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {displayedEntry?.imageUrl ? (
            <button
              ref={thumbButtonRef}
              type="button"
              onClick={openPreview}
              className="group relative block w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 text-left dark:border-neutral-800 dark:bg-neutral-800"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={thumbImgRef}
                src={displayedEntry.imageUrl}
                alt={`${displayedDate} 的回忆`}
                className="h-auto w-full object-cover transition group-hover:scale-[1.02]"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/55 via-black/10 to-transparent px-3 py-3 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                <span className="text-xs font-medium">点击放大查看</span>
                <span className="text-lg leading-none">↗</span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-neutral-300 bg-neutral-50 text-sm text-neutral-500 transition hover:border-orange-400 hover:text-orange-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-800/50"
            >
              <span className="text-2xl">＋</span>
              <span>{uploading ? "上传中…" : "点击添加今天的图片"}</span>
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePickFile(f);
        }}
      />

      <div ref={bottomRef} className="will-change-transform">
        {displayedEntry?.imageUrl ? (
          <div className="mt-2 flex justify-end gap-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              aria-label={uploading ? "上传中" : "替换图片"}
              title={uploading ? "上传中…" : "替换图片"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-60 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
            >
              {uploading ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-spin"
                  aria-hidden="true"
                >
                  <path d="M8 1.5v2" />
                  <path d="M8 12.5v2" />
                  <path d="M3.4 3.4l1.4 1.4" />
                  <path d="M11.2 11.2l1.4 1.4" />
                  <path d="M1.5 8h2" />
                  <path d="M12.5 8h2" />
                  <path d="M3.4 12.6l1.4-1.4" />
                  <path d="M11.2 4.8l1.4-1.4" />
                </svg>
              ) : (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14 8a6 6 0 0 1-10.24 4.24" />
                  <path d="M2 8a6 6 0 0 1 10.24-4.24" />
                  <path d="M12.5 1.5v2.5H10" />
                  <path d="M3.5 14.5v-2.5H6" />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              aria-label="删除"
              title="删除"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60 dark:text-neutral-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 4h11" />
                <path d="M6 4V2.5h4V4" />
                <path d="M3.5 4l.75 9.5a1 1 0 0 0 1 .9h5.5a1 1 0 0 0 1-.9L12.5 4" />
                <path d="M6.5 7v4.5" />
                <path d="M9.5 7v4.5" />
              </svg>
            </button>
          </div>
        ) : null}

        <div className="mt-4">
        <label
          htmlFor="note"
          className="mb-1 block text-xs font-medium text-neutral-600 dark:text-neutral-300"
        >
          备注（可选）
        </label>
        <div className="relative">
          <textarea
            id="note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onFocus={() => {
              setNoteFocused(true);
              setStatusVisible(true);
              if (statusHideTimerRef.current) {
                clearTimeout(statusHideTimerRef.current);
                statusHideTimerRef.current = null;
              }
            }}
            onBlur={() => {
              setNoteFocused(false);
            }}
            placeholder="写下这一天值得记住的事…"
            maxLength={2000}
            rows={4}
            className="block w-full resize-none rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10 dark:border-neutral-700 dark:bg-neutral-950 dark:focus:border-neutral-100 dark:focus:ring-neutral-100/10"
          />
        </div>
        <div
          className={`mt-1 flex items-center justify-between overflow-hidden transition-all duration-300 ease-out ${
            statusVisible
              ? "max-h-5 translate-y-0 opacity-100"
              : "pointer-events-none max-h-0 -translate-y-1 opacity-0"
          }`}
          aria-hidden={!statusVisible}
        >
          <span className="text-xs text-neutral-400">
            {note.length}/2000
          </span>
          {entry ? (
            <span className="text-xs text-neutral-400">
              {saving ? "自动保存中…" : noteDirty ? "待自动保存" : "已自动保存"}
            </span>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      ) : null}
      {info ? (
        <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-600 dark:bg-green-950/40 dark:text-green-400">
          {info}
        </p>
      ) : null}
      </div>

      {previewMounted && displayedEntry?.imageUrl ? (
        <div
          className={`fixed inset-0 z-50 preview-backdrop ${
            previewPhase === "closing" ? "preview-backdrop-out" : "preview-backdrop-in"
          }`}
          onClick={closePreview}
        >
          <div className="absolute inset-0 bg-black/80" aria-hidden="true" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              closePreview();
            }}
            className={`absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-2xl text-white transition hover:bg-white/20 ${
              previewPhase === "closing" ? "preview-close-btn-out" : "preview-close-btn"
            }`}
          >
            ×
          </button>
          {previewTransformStyle ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              ref={previewImgRef}
              src={displayedEntry.imageUrl}
              alt={`${displayedDate} 的回忆大图`}
              onLoad={handlePreviewImgLoad}
              onClick={(e) => e.stopPropagation()}
              className={`preview-image-morph object-cover ${
                previewTargetRect ? "preview-image-morph--animate" : ""
              }`}
              style={{
                top: 0,
                left: 0,
                width: previewTransformStyle.width,
                height: previewTransformStyle.height,
                transform: previewTransformStyle.transform,
                clipPath: previewTransformStyle.clipPath,
                WebkitClipPath: previewTransformStyle.clipPath,
                pointerEvents: previewPhase === "open" ? "auto" : "none",
              }}
            />
          ) : null}
        </div>
      ) : null}

      {cropOpen && cropImageUrl ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm">
          <div className="flex h-dvh flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-white">
              <h3 className="text-sm font-medium">裁切图片</h3>
              <button
                type="button"
                onClick={closeCropper}
                className="rounded-md px-3 py-1 text-sm transition hover:bg-white/10"
              >
                取消
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-stretch px-4 py-4">
              <div className="mx-auto grid h-full max-h-full w-full max-w-7xl min-h-0 gap-4 overflow-hidden grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:grid-rows-1">
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div className="text-sm font-medium text-white">裁切比例</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {CROP_MODES.map((mode) => {
                      const active = cropMode === mode.value;

                      return (
                        <button
                          key={mode.value}
                          type="button"
                          onClick={() => {
                            if (!imageSize) {
                              setCropMode(mode.value);
                              return;
                            }

                            applyCropMode(mode.value, imageSize.width, imageSize.height);
                          }}
                          className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? "bg-white text-neutral-900"
                              : "bg-white/10 text-white hover:bg-white/20"
                          }`}
                        >
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-4 text-xs leading-5 text-white/70">
                    自由裁切模式下可以直接拖动四边和四角，自由调整宽高比例。
                  </p>
                </div>

                <div className="flex min-w-0 min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-3">
                  <div
                    ref={cropContainerRef}
                    className="relative flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-xl"
                  >
                    <ReactCrop
                      crop={crop}
                      onChange={(nextCrop) => setCrop(nextCrop)}
                      onComplete={(pixelCrop) => setCompletedCrop(pixelCrop)}
                      aspect={(() => {
                        const mode = CROP_MODES.find((item) => item.value === cropMode);
                        return mode && "aspect" in mode ? mode.aspect : undefined;
                      })()}
                      minWidth={MIN_CROP_SIZE}
                      minHeight={MIN_CROP_SIZE}
                      keepSelection
                      ruleOfThirds
                      style={
                        cropViewport
                          ? { maxWidth: cropViewport.width, maxHeight: cropViewport.height }
                          : { maxWidth: "100%", maxHeight: "100%" }
                      }
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={cropImageRef}
                        src={cropImageUrl}
                        alt="待裁切图片"
                        onLoad={(e) => {
                          const { width, height } = e.currentTarget;
                          setImageSize({ width, height });
                          applyCropMode(cropMode, width, height);
                        }}
                        style={
                          cropViewport
                            ? {
                                maxWidth: cropViewport.width,
                                maxHeight: cropViewport.height,
                                width: "auto",
                                height: "auto",
                              }
                            : { maxWidth: "100%", maxHeight: "100%" }
                        }
                        className="block object-contain"
                      />
                    </ReactCrop>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-white/10 px-4 py-4 text-white">
              <span className="text-xs text-white/70">
                拖动裁切框可移动，拖拽边角可调整大小；固定比例模式下会锁定比例。
              </span>
              <button
                type="button"
                onClick={handleConfirmCrop}
                disabled={!completedCrop?.width || !completedCrop?.height}
                className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                使用裁切结果
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
