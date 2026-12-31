"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, mediaUrl } from "@/lib/api";
import type { Folder, Tag, VideoDetail } from "@/lib/types";
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconExternalLink,
  IconEye,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconStar,
  IconTrash,
  IconX,
} from "./Icons";
import { STATUS_LABELS } from "./VideoCard";

export function VideoModal({
  video: initial,
  folders,
  tags,
  hasPrev = false,
  hasNext = false,
  positionLabel,
  onPrev,
  onNext,
  onClose,
  onChanged,
  onDelete,
  onCopyUrl,
  onTagsUpdated,
}: {
  video: VideoDetail;
  folders: Folder[];
  tags: Tag[];
  hasPrev?: boolean;
  hasNext?: boolean;
  positionLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onChanged: (detail: VideoDetail) => void;
  onDelete: (id: number) => Promise<void>;
  onCopyUrl: (url: string) => void;
  onTagsUpdated: () => void;
}) {
  const [video, setVideo] = useState<VideoDetail>(initial);
  const [noteText, setNoteText] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [addingTag, setAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const tagInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setVideo(initial);
    setActionMessage(null);
    setActionError(null);
  }, [initial]);

  useEffect(() => {
    if (addingTag) tagInputRef.current?.focus();
  }, [addingTag]);

  const folderOptions = useMemo(() => {
    const byId = new Map<number, Folder>();
    for (const f of folders) byId.set(f.id, f);
    return folders.map((f) => {
      const parent = f.parent_id != null ? byId.get(f.parent_id) : undefined;
      return { id: f.id, label: parent ? `${parent.name} / ${f.name}` : f.name };
    });
  }, [folders]);

  const apply = (detail: VideoDetail) => {
    setVideo(detail);
    onChanged(detail);
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "ошибка операции");
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: Record<string, unknown>) =>
    runAction(async () => {
      apply(await api.patch<VideoDetail>(`/api/videos/${video.id}`, body));
    });

  const reanalyze = () =>
    runAction(async () => {
      await api.post(`/api/videos/${video.id}/reanalyze`, { force: true });
      apply(await api.get<VideoDetail>(`/api/videos/${video.id}`));
      setActionMessage("Повторный AI-анализ поставлен в очередь");
    });

  const retry = () =>
    runAction(async () => {
      await api.post(`/api/system/retry/${video.id}`, {});
      apply(await api.get<VideoDetail>(`/api/videos/${video.id}`));
      setActionMessage("Этап поставлен в очередь на повтор");
    });

  const handleCopy = () => {
    if (!video.url) return;
    onCopyUrl(video.url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const handleDelete = () =>
    runAction(async () => {
      await onDelete(video.id);
    });

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    await runAction(async () => {
      await api.post(`/api/videos/${video.id}/notes`, { text: noteText.trim() });
      setNoteText("");
      apply(await api.get<VideoDetail>(`/api/videos/${video.id}`));
    });
  };

  const attachTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTagName.trim().replace(/^#+/, "");
    if (!cleaned) return;
    await runAction(async () => {
      const existing = tags.find((t) => t.name.toLowerCase() === cleaned.toLowerCase());
      const tag = existing ?? (await api.post<Tag>("/api/tags", { name: cleaned, kind: "user" }));
      const currentIds = (video.tags ?? []).map((t) => t.id);
      if (!currentIds.includes(tag.id)) {
        apply(await api.patch<VideoDetail>(`/api/videos/${video.id}`, { tag_ids: [...currentIds, tag.id] }));
        onTagsUpdated();
      }
      setNewTagName("");
      setAddingTag(false);
    });
  };

  const detachTag = (tagId: number) =>
    runAction(async () => {
      const nextIds = (video.tags ?? []).filter((t) => t.id !== tagId).map((t) => t.id);
      apply(await api.patch<VideoDetail>(`/api/videos/${video.id}`, { tag_ids: nextIds }));
      onTagsUpdated();
    });

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (addingTag) {
          setAddingTag(false);
        } else {
          onClose();
        }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if ((e.key === "ArrowLeft" || key === "k") && hasPrev) {
        e.preventDefault();
        onPrev?.();
      } else if ((e.key === "ArrowRight" || key === "j") && hasNext) {
        e.preventDefault();
        onNext?.();
      } else if (key === "f") {
        e.preventDefault();
        void patch({ favorite: !video.favorite });
      } else if (key === "e") {
        e.preventDefault();
        void patch({ viewed: !video.viewed });
      } else if (key === "c") {
        e.preventDefault();
        handleCopy();
      } else if (key === "a") {
        e.preventDefault();
        void reanalyze();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        void handleDelete();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const hasFile = video.media_mode === "file" && video.tiktok_id;
  const embedId = video.tiktok_id;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      {hasPrev && onPrev && (
        <button
          type="button"
          className="modal-nav prev"
          aria-label="Предыдущее видео"
          title="Предыдущее (←)"
          onClick={(e) => {
            e.stopPropagation();
            onPrev();
          }}
        >
          <IconChevronLeft size={20} />
        </button>
      )}
      {hasNext && onNext && (
        <button
          type="button"
          className="modal-nav next"
          aria-label="Следующее видео"
          title="Следующее (→)"
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
        >
          <IconChevronRight size={20} />
        </button>
      )}

      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-topbar">
          <div className="modal-topbar-left">
            <span className={`status-inline s-${video.status}`}>
              <span className="status-dot" aria-hidden="true" />
              <span>{STATUS_LABELS[video.status] ?? video.status}</span>
            </span>
            {positionLabel && <span className="modal-pos mono">{positionLabel}</span>}
          </div>
          <div className="modal-topbar-right">
            {(hasPrev || hasNext) && (
              <div className="modal-top-nav">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!hasPrev}
                  aria-label="Предыдущее видео"
                  onClick={onPrev}
                >
                  <IconChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!hasNext}
                  aria-label="Следующее видео"
                  onClick={onNext}
                >
                  <IconChevronRight size={15} />
                </button>
              </div>
            )}
            <button
              type="button"
              className="modal-close-inline"
              aria-label="Закрыть"
              title="Закрыть (Esc)"
              onClick={onClose}
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        <div className="player">
          {hasFile ? (
            <video
              src={mediaUrl(`/api/media/${video.id}/file`)}
              controls
              poster={mediaUrl(`/api/media/${video.id}/cover`)}
            />
          ) : embedId ? (
            <iframe
              src={`https://www.tiktok.com/embed/v2/${embedId}`}
              allow="autoplay; encrypted-media; fullscreen; accelerometer; gyroscope"
              title={video.caption || "TikTok"}
            />
          ) : (
            <div className="player-empty">видео ещё резолвится…</div>
          )}
        </div>

        <div className="modal-body">
          <div className="modal-actions">
            <button
              type="button"
              className={video.favorite ? "is-fav" : ""}
              disabled={busy}
              onClick={() => void patch({ favorite: !video.favorite })}
            >
              <IconStar size={14} filled={video.favorite} />
              <span>{video.favorite ? "В избранном" : "В избранное"}</span>
              <kbd>F</kbd>
            </button>
            <button
              type="button"
              className={video.viewed ? "is-active" : ""}
              disabled={busy}
              onClick={() => void patch({ viewed: !video.viewed })}
            >
              {video.viewed ? <IconCheck size={14} /> : <IconEye size={14} />}
              <span>{video.viewed ? "Просмотрено" : "Просмотр"}</span>
              <kbd>E</kbd>
            </button>
            <button type="button" disabled={busy} onClick={handleCopy}>
              {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              <span>{copied ? "Скопировано" : "Ссылка"}</span>
              <kbd>C</kbd>
            </button>
            <button type="button" disabled={busy} onClick={() => void reanalyze()}>
              <IconSparkles size={14} />
              <span>AI-анализ</span>
              <kbd>A</kbd>
            </button>
            {(video.status === "error" || video.partial_ai) && (
              <button type="button" disabled={busy} onClick={() => void retry()}>
                <IconRefresh size={14} />
                <span>Повторить этап</span>
              </button>
            )}
            {video.url && (
              <a className="button-link" href={video.url} target="_blank" rel="noreferrer">
                <IconExternalLink size={14} />
                <span>TikTok</span>
              </a>
            )}
            <select
              disabled={busy}
              aria-label="Папка"
              value={video.folders?.[0]?.id ?? ""}
              onChange={(e) => {
                const folderId = e.target.value ? Number(e.target.value) : null;
                void patch({ folder_ids: folderId ? [folderId] : [] });
              }}
            >
              <option value="">Без папки</option>
              {folderOptions.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="danger-btn"
              disabled={busy}
              onClick={() => void handleDelete()}
            >
              <IconTrash size={14} />
              <span>Удалить</span>
            </button>
          </div>

          {actionMessage && <p className="inbox-message small">{actionMessage}</p>}
          {actionError && <p className="error-text">{actionError}</p>}

          <p className="caption">{video.caption || "(без подписи)"}</p>
          <p className="meta">
            @{video.author_username || "—"}
            {video.partial_ai && " · частично (Tier-0)"}
            {video.health === "dead" && " · мёртвая ссылка"}
            {video.save_count > 1 && ` · сохранено ×${video.save_count}`}
          </p>
          {video.last_error && <p className="error-text">Ошибка: {video.last_error}</p>}

          {video.analysis && (
            <div className="analysis">
              {video.analysis.key_idea && <p className="key-idea">{video.analysis.key_idea}</p>}
              {video.analysis.summary && <p className="summary">{video.analysis.summary}</p>}
              <p className="meta mono">
                модель: {video.analysis.model} · категория: {video.analysis.category ?? "—"}
              </p>
            </div>
          )}

          <div className="tag-row">
            {(video.tags ?? []).map((tag) => (
              <span key={tag.id} className={`chip static ${tag.kind === "ai" ? "ai" : ""}`}>
                <span>{tag.name}</span>
                <button
                  type="button"
                  className="chip-remove"
                  aria-label={`Убрать тег ${tag.name}`}
                  onClick={() => void detachTag(tag.id)}
                >
                  <IconX size={11} />
                </button>
              </span>
            ))}
            {(video.hashtags ?? []).map((h) => (
              <span key={`h-${h}`} className="chip static muted">
                #{h}
              </span>
            ))}
            {addingTag ? (
              <form className="inline-tag-form" onSubmit={(e) => void attachTag(e)}>
                <input
                  ref={tagInputRef}
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="имя тега"
                  onBlur={() => {
                    if (!newTagName.trim()) setAddingTag(false);
                  }}
                />
                <button type="submit" disabled={!newTagName.trim()}>
                  <IconPlus size={12} />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="chip add-tag-btn"
                onClick={() => setAddingTag(true)}
              >
                <IconPlus size={12} />
                <span>тег</span>
              </button>
            )}
          </div>

          {video.transcript && (
            <div className="transcript">
              <button
                type="button"
                className="link"
                onClick={() => setShowTranscript(!showTranscript)}
              >
                {showTranscript
                  ? "Скрыть транскрипт"
                  : `Транскрипт (${video.transcript.language ?? "?"}, ${video.transcript.model ?? "правлен"})`}
              </button>
              {showTranscript && (
                <div className="transcript-segments">
                  {(video.transcript.segments ?? []).map((seg, i) => (
                    <p key={i}>
                      <span className="muted mono">[{formatTs(seg.start)}]</span> {seg.text}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <h4>Заметки</h4>
          <ul className="notes">
            {(video.notes ?? []).map((note) => (
              <li key={note.id} className={note.kind !== "user" ? "ai-note" : ""}>
                {note.text}
              </li>
            ))}
          </ul>
          <form className="note-form" onSubmit={(e) => void addNote(e)}>
            <input
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Заметка: зачем я это сохранил"
              disabled={busy}
            />
            <button type="submit" disabled={busy || !noteText.trim()} aria-label="Добавить заметку">
              <IconPlus size={15} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function formatTs(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
