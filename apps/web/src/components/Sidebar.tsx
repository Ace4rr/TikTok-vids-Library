"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { AiStatus, Filters, Folder, InboxItem, SmartCollection, Tag, VideoCounts } from "@/lib/types";
import {
  IconAlert,
  IconBookmark,
  IconBrand,
  IconCommand,
  IconDownload,
  IconEyeOff,
  IconFolder,
  IconFolderPlus,
  IconHardDrive,
  IconInbox,
  IconKey,
  IconKeyboard,
  IconLayers,
  IconPlus,
  IconSearch,
  IconSmartphone,
  IconStar,
  IconTag,
  IconUpload,
  IconX,
} from "./Icons";
import { STATUS_LABELS } from "./VideoCard";

export function Sidebar({
  folders,
  tags,
  aiStatus,
  inbox,
  counts,
  smartCollections,
  filters,
  onFilters,
  onSelectSmart,
  onDeleteSmart,
  onChanged,
  onChangeToken,
  onOpenPalette,
  onOpenShortcuts,
  onImportFile,
  onExport,
  canInstallPwa,
  onInstallPwa,
  importInputRef,
}: {
  folders: Folder[];
  tags: Tag[];
  aiStatus: AiStatus | null;
  inbox: InboxItem[];
  counts: VideoCounts | null;
  smartCollections: SmartCollection[];
  filters: Filters;
  onFilters: (f: Filters) => void;
  onSelectSmart: (col: SmartCollection) => void;
  onDeleteSmart: (id: string) => void;
  onChanged: () => void;
  onChangeToken: () => void;
  onOpenPalette: () => void;
  onOpenShortcuts: () => void;
  onImportFile: (file: File) => void;
  onExport: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  importInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [newFolder, setNewFolder] = useState("");
  const [subfolderParentId, setSubfolderParentId] = useState<number | null>(null);
  const [subfolderName, setSubfolderName] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(filters.q);
  const subfolderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (subfolderParentId != null) {
      subfolderInputRef.current?.focus();
    }
  }, [subfolderParentId]);

  const roots = useMemo(() => folders.filter((f) => f.parent_id == null), [folders]);
  const childrenByParent = useMemo(() => {
    const map = new Map<number, Folder[]>();
    for (const f of folders) {
      if (f.parent_id != null) {
        const list = map.get(f.parent_id) ?? [];
        list.push(f);
        map.set(f.parent_id, list);
      }
    }
    return map;
  }, [folders]);

  const errors = inbox.filter((i) => i.status === "error");

  const createFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolder.trim();
    if (!name) return;
    setFolderError(null);
    try {
      await api.post("/api/folders", { name });
      setNewFolder("");
      onChanged();
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : "ошибка создания папки");
    }
  };

  const createSubfolder = async (parentId: number, e: React.FormEvent) => {
    e.preventDefault();
    const name = subfolderName.trim();
    if (!name) return;
    setFolderError(null);
    try {
      await api.post("/api/folders", { name, parent_id: parentId });
      setSubfolderName("");
      setSubfolderParentId(null);
      onChanged();
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : "ошибка создания подпапки");
    }
  };

  const deleteFolder = async (folder: Folder, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Удалить папку «${folder.name}»? Видео останутся в библиотеке.`)) return;
    setFolderError(null);
    try {
      await api.delete(`/api/folders/${folder.id}`);
      if (filters.folderId === folder.id) {
        onFilters({ ...filters, folderId: null });
      }
      onChanged();
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : "ошибка удаления папки");
    }
  };

  const isAllActive =
    filters.folderId === null &&
    !filters.tag &&
    filters.viewed === null &&
    filters.favorite === null &&
    filters.untagged === null &&
    filters.minSaves === null &&
    filters.needsAttention === null &&
    filters.mediaMode === null &&
    !filters.smartId &&
    !filters.q;

  const smartIcon = (icon?: SmartCollection["icon"]) => {
    if (icon === "repeat") return <IconLayers size={15} />;
    if (icon === "untagged") return <IconTag size={15} />;
    if (icon === "attention") return <IconAlert size={15} />;
    if (icon === "file") return <IconHardDrive size={15} />;
    return <IconBookmark size={15} />;
  };

  const smartCount = (id: string): number | null => {
    if (!counts) return null;
    if (id === "smart-repeated") return counts.repeated;
    if (id === "smart-untagged") return counts.untagged;
    if (id === "smart-attention") return counts.needs_attention;
    if (id === "smart-local") return counts.local_files;
    return null;
  };

  const renderFolder = (folder: Folder, isChild = false) => (
    <div key={folder.id} className={`folder-row ${isChild ? "is-child" : ""}`}>
      <button
        type="button"
        className={`nav-item ${isChild ? "child" : ""} ${filters.folderId === folder.id ? "active" : ""}`}
        onClick={() =>
          onFilters({
            ...filters,
            folderId: filters.folderId === folder.id ? null : folder.id,
          })
        }
      >
        <span className="nav-icon">
          <IconFolder size={15} />
        </span>
        <span className="nav-label">{folder.name}</span>
      </button>
      <div className="folder-actions">
        {!isChild && (
          <button
            type="button"
            className="folder-act"
            title="Добавить подпапку"
            aria-label={`Добавить подпапку в ${folder.name}`}
            onClick={(e) => {
              e.stopPropagation();
              setSubfolderParentId(subfolderParentId === folder.id ? null : folder.id);
              setSubfolderName("");
            }}
          >
            <IconFolderPlus size={14} />
          </button>
        )}
        <button
          type="button"
          className="folder-act danger"
          title="Удалить папку"
          aria-label={`Удалить папку ${folder.name}`}
          onClick={(e) => void deleteFolder(folder, e)}
        >
          <IconX size={13} />
        </button>
      </div>
    </div>
  );

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand">
          <IconBrand size={20} />
          <h1 className="logo">TokLib</h1>
        </div>
        <div className="header-tools">
          <button
            type="button"
            className="icon-btn"
            title="Командная палитра (Ctrl+K)"
            aria-label="Командная палитра"
            onClick={onOpenPalette}
          >
            <IconCommand size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Горячие клавиши (?)"
            aria-label="Горячие клавиши"
            onClick={onOpenShortcuts}
          >
            <IconKeyboard size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Сменить токен"
            aria-label="Сменить токен"
            onClick={onChangeToken}
          >
            <IconKey size={14} />
          </button>
        </div>
      </div>

      <div className="search-box">
        <IconSearch size={14} className="search-icon" />
        <input
          value={searchInput}
          placeholder="Поиск"
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onFilters({ ...filters, q: searchInput.trim() });
            }
            if (e.key === "Escape") {
              setSearchInput("");
              onFilters({ ...filters, q: "" });
            }
          }}
        />
        {searchInput || filters.q ? (
          <button
            type="button"
            className="search-clear"
            aria-label="Очистить поиск"
            onClick={() => {
              setSearchInput("");
              onFilters({ ...filters, q: "" });
            }}
          >
            <IconX size={13} />
          </button>
        ) : (
          <kbd className="input-kbd">/</kbd>
        )}
      </div>

      <nav className="sidebar-nav">
        <button
          type="button"
          className={`nav-item ${isAllActive ? "active" : ""}`}
          onClick={() =>
            onFilters({
              ...filters,
              folderId: null,
              tag: null,
              viewed: null,
              favorite: null,
              untagged: null,
              minSaves: null,
              needsAttention: null,
              mediaMode: null,
              smartId: null,
              q: "",
            })
          }
        >
          <span className="nav-icon">
            <IconInbox size={15} />
          </span>
          <span className="nav-label">Все видео</span>
          {counts ? <span className="nav-count mono">{counts.all}</span> : <kbd className="nav-kbd">1</kbd>}
        </button>
        <button
          type="button"
          className={`nav-item ${filters.viewed === false && !filters.smartId ? "active" : ""}`}
          onClick={() =>
            onFilters({
              ...filters,
              smartId: null,
              viewed: filters.viewed === false ? null : false,
            })
          }
        >
          <span className="nav-icon">
            <IconEyeOff size={15} />
          </span>
          <span className="nav-label">Непросмотренные</span>
          {counts ? <span className="nav-count mono">{counts.unread}</span> : <kbd className="nav-kbd">2</kbd>}
        </button>
        <button
          type="button"
          className={`nav-item ${filters.favorite === true && !filters.smartId ? "active" : ""}`}
          onClick={() =>
            onFilters({
              ...filters,
              smartId: null,
              favorite: filters.favorite === true ? null : true,
            })
          }
        >
          <span className="nav-icon">
            <IconStar size={15} filled={filters.favorite === true} />
          </span>
          <span className="nav-label">Избранное</span>
          {counts ? <span className="nav-count mono">{counts.favorite}</span> : <kbd className="nav-kbd">3</kbd>}
        </button>
      </nav>

      <h3>Умные коллекции</h3>
      <nav className="sidebar-nav">
        {smartCollections.map((col) => {
          const count = smartCount(col.id);
          return (
            <div key={col.id} className="folder-row smart-row">
              <button
                type="button"
                className={`nav-item ${filters.smartId === col.id ? "active" : ""}`}
                onClick={() => onSelectSmart(col)}
              >
                <span className="nav-icon">{smartIcon(col.icon)}</span>
                <span className="nav-label">{col.name}</span>
                {count !== null && <span className="nav-count mono">{count}</span>}
              </button>
              {!col.builtin && (
                <div className="folder-actions">
                  <button
                    type="button"
                    className="folder-act danger"
                    title="Удалить коллекцию"
                    aria-label={`Удалить коллекцию ${col.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSmart(col.id);
                    }}
                  >
                    <IconX size={13} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <h3>Папки</h3>
      <nav className="sidebar-nav">
        {roots.map((folder) => (
          <div key={folder.id}>
            {renderFolder(folder)}
            {(childrenByParent.get(folder.id) ?? []).map((child) => renderFolder(child, true))}
            {subfolderParentId === folder.id && (
              <form
                className="folder-form is-subfolder"
                onSubmit={(e) => void createSubfolder(folder.id, e)}
              >
                <input
                  ref={subfolderInputRef}
                  value={subfolderName}
                  onChange={(e) => setSubfolderName(e.target.value)}
                  placeholder="подпапка"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSubfolderParentId(null);
                  }}
                />
                <button type="submit" disabled={!subfolderName.trim()} aria-label="Создать подпапку">
                  <IconPlus size={14} />
                </button>
              </form>
            )}
          </div>
        ))}
        {roots.length === 0 && <span className="muted small empty-hint">нет папок</span>}
      </nav>
      <form className="folder-form" onSubmit={createFolder}>
        <input
          value={newFolder}
          onChange={(e) => setNewFolder(e.target.value)}
          placeholder="Новая папка"
        />
        <button type="submit" disabled={!newFolder.trim()} aria-label="Создать папку">
          <IconPlus size={14} />
        </button>
      </form>
      {folderError && <p className="error-text small">{folderError}</p>}

      <h3>Теги</h3>
      <div className="tag-cloud">
        {tags.slice(0, 30).map((tag) => (
          <button
            type="button"
            key={tag.id}
            className={`chip ${filters.tag === tag.name ? "active" : ""} ${tag.kind === "ai" ? "ai" : ""}`}
            onClick={() =>
              onFilters({ ...filters, tag: filters.tag === tag.name ? null : tag.name })
            }
          >
            <span>{tag.name}</span>
            {tag.video_count ? <span className="chip-count">{tag.video_count}</span> : null}
          </button>
        ))}
        {tags.length === 0 && (
          <span className="muted small">теги появятся после обработки</span>
        )}
      </div>

      {errors.length > 0 && (
        <>
          <h3>Ошибки ({errors.length})</h3>
          <ul className="inbox-errors">
            {errors.slice(0, 5).map((item) => (
              <li key={item.id}>{item.error || "ошибка обработки"}</li>
            ))}
          </ul>
        </>
      )}

      <div className="sidebar-footer">
        {aiStatus && (
          <div className="ai-status">
            <span className="ai-mode-line">
              <span className="status-dot s-ready" aria-hidden="true" />
              <span>AI · {aiStatus.mode}</span>
            </span>
            <div className="muted small mono">
              очередь:{" "}
              {Object.entries(aiStatus.queue_depths)
                .map(([k, v]) => `${k}:${v}`)
                .join(" ") || "0"}{" "}
              · dead: {aiStatus.dead_letters}
              {aiStatus.download_success_24h !== null
                ? ` · 24ч: ${Math.round(aiStatus.download_success_24h * 100)}%`
                : ""}
            </div>
          </div>
        )}
        {canInstallPwa && (
          <button type="button" className="utility-btn pwa-install-btn" onClick={onInstallPwa}>
            <IconSmartphone size={14} />
            <span>Установить приложение</span>
          </button>
        )}
        <div className="utility-row">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.txt"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="utility-btn"
            onClick={() => importInputRef.current?.click()}
          >
            <IconUpload size={13} />
            <span>Импорт</span>
          </button>
          <button type="button" className="utility-btn" onClick={onExport}>
            <IconDownload size={13} />
            <span>Экспорт</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

export { STATUS_LABELS };
