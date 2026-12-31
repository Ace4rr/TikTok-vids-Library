"use client";

import { useState } from "react";
import { mediaUrl } from "@/lib/api";
import type { Folder, Video, ViewDensity } from "@/lib/types";
import { IconCheck, IconCopy, IconEye, IconFolder, IconPlay, IconStar } from "./Icons";

export const STATUS_LABELS: Record<string, string> = {
  inbox: "принято",
  resolving: "резолвится",
  downloading: "качается",
  transcribing: "транскрибируется",
  analyzing: "анализируется",
  ready: "готово",
  error: "ошибка",
};

export function VideoCard({
  video,
  density = "gallery",
  folders = [],
  onOpen,
  onQuickPatch,
  onCopyUrl,
}: {
  video: Video;
  density?: ViewDensity;
  folders?: Folder[];
  onOpen: () => void;
  onQuickPatch?: (id: number, body: Record<string, unknown>) => void;
  onCopyUrl?: (url: string) => void;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);

  const processing = !["ready", "error"].includes(video.status);
  const showCover = !coverFailed && (Boolean(video.cover_url) || video.media_mode === "file");

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!video.url) return;
    onCopyUrl?.(video.url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const handleToggleFav = (e: React.MouseEvent) => {
    e.stopPropagation();
    onQuickPatch?.(video.id, { favorite: !video.favorite });
  };

  const handleToggleViewed = (e: React.MouseEvent) => {
    e.stopPropagation();
    onQuickPatch?.(video.id, { viewed: !video.viewed });
  };

  const handleAssignFolder = (e: React.MouseEvent, folderId: number) => {
    e.stopPropagation();
    onQuickPatch?.(video.id, { folder_ids: [folderId] });
    setFolderMenuOpen(false);
  };

  const statusNode = (
    <span className={`status-inline s-${video.status}`}>
      <span className="status-dot" aria-hidden="true" />
      <span>{processing ? `${STATUS_LABELS[video.status] ?? video.status}…` : STATUS_LABELS[video.status] ?? video.status}</span>
    </span>
  );

  const quickActions = (
    <div
      className={`card-dock ${folderMenuOpen ? "is-open" : ""}`}
      onClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setFolderMenuOpen(false)}
    >
      <button
        type="button"
        className={`dock-btn ${video.favorite ? "is-fav" : ""}`}
        title={video.favorite ? "Убрать из избранного" : "В избранное"}
        aria-label={video.favorite ? "Убрать из избранного" : "В избранное"}
        onClick={handleToggleFav}
      >
        <IconStar size={14} filled={video.favorite} />
      </button>
      <button
        type="button"
        className={`dock-btn ${video.viewed ? "is-active" : ""}`}
        title={video.viewed ? "Отметить непросмотренным" : "Отметить просмотренным"}
        aria-label={video.viewed ? "Отметить непросмотренным" : "Отметить просмотренным"}
        onClick={handleToggleViewed}
      >
        {video.viewed ? <IconCheck size={14} /> : <IconEye size={14} />}
      </button>
      <button
        type="button"
        className="dock-btn"
        title="Копировать ссылку"
        aria-label="Копировать ссылку"
        onClick={handleCopy}
      >
        {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      </button>
      {folders.length > 0 && (
        <div className="dock-folder-wrap">
          <button
            type="button"
            className={`dock-btn ${folderMenuOpen ? "is-active" : ""}`}
            title="Переместить в папку"
            aria-label="Переместить в папку"
            onClick={(e) => {
              e.stopPropagation();
              setFolderMenuOpen((v) => !v);
            }}
          >
            <IconFolder size={14} />
          </button>
          {folderMenuOpen && (
            <div className="folder-popover" role="menu">
              {folders.map((folder) => (
                <button
                  type="button"
                  key={folder.id}
                  className="folder-popover-item"
                  onClick={(e) => handleAssignFolder(e, folder.id)}
                >
                  <IconFolder size={13} />
                  <span>{folder.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (density === "list") {
    return (
      <article className={`list-row ${video.viewed ? "viewed" : ""}`} onClick={onOpen}>
        <div className="list-thumb">
          {showCover ? (
            <img
              src={mediaUrl(`/api/media/${video.id}/cover`)}
              alt={video.caption || ""}
              loading="lazy"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <div className="thumb-embed">
              <IconPlay size={14} />
            </div>
          )}
        </div>
        <div className="list-main">
          <p className="caption">{video.caption || "(без подписи)"}</p>
          <div className="list-meta">
            <span>@{video.author_username || "—"}</span>
            {video.save_count > 1 && <span className="mono">×{video.save_count}</span>}
            {video.duration_sec != null && <span className="mono">{formatDuration(video.duration_sec)}</span>}
            {video.media_mode === "embed" && <span className="meta-pill">embed</span>}
            {statusNode}
            {video.partial_ai && <span className="status-tag s-partial">Tier-0</span>}
            {video.health === "dead" && <span className="status-tag s-dead">мёртвая</span>}
          </div>
        </div>
        <div className="list-actions">{quickActions}</div>
      </article>
    );
  }

  return (
    <article
      className={`card ${video.viewed ? "viewed" : ""} ${folderMenuOpen ? "menu-open" : ""}`}
      onClick={onOpen}
    >
      <div className="thumb">
        {showCover ? (
          <img
            src={mediaUrl(`/api/media/${video.id}/cover`)}
            alt={video.caption || ""}
            loading="lazy"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <div className="thumb-embed">
            <IconPlay size={18} />
            <span>{video.media_mode === "embed" ? "embed" : "TikTok"}</span>
          </div>
        )}
        {video.favorite && (
          <span className="fav-star" title="Избранное">
            <IconStar size={12} filled />
          </span>
        )}
        {video.media_mode === "embed" && <span className="mode-badge">embed</span>}
        {video.duration_sec != null && (
          <span className="duration">{formatDuration(video.duration_sec)}</span>
        )}
        {quickActions}
      </div>
      <div className="card-body">
        <p className="caption">{video.caption || "(без подписи)"}</p>
        <p className="meta">
          <span>@{video.author_username || "—"}</span>
          {video.save_count > 1 && <span className="mono"> · ×{video.save_count}</span>}
        </p>
        <div className="card-badges">
          {statusNode}
          {video.partial_ai && <span className="status-tag s-partial">Tier-0</span>}
          {video.health === "dead" && <span className="status-tag s-dead">мёртвая</span>}
        </div>
      </div>
    </article>
  );
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
