"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { IconPlus } from "./Icons";

export function InboxForm({
  inputRef,
  onAdded,
}: {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onAdded: (message?: string) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const resp = await api.post<{ result: string; video_id: number | null }>("/api/inbox", {
        text: text.trim(),
        source: "web",
      });
      const msg =
        resp.result === "exists"
          ? `Уже в библиотеке (#${resp.video_id}, счётчик +1)`
          : `Принято (#${resp.video_id}) — обработка запущена`;
      setText("");
      onAdded(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ошибка сохранения");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inbox-wrap">
      <form className="inbox-form" onSubmit={submit}>
        <div className="inbox-input-wrap">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Вставьте ссылку TikTok или share-текст"
            disabled={busy}
          />
          {!text && <kbd className="input-kbd">N</kbd>}
        </div>
        <button type="submit" className="btn-primary" disabled={busy || !text.trim()}>
          <IconPlus size={15} />
          <span>{busy ? "Сохранение…" : "Сохранить"}</span>
        </button>
      </form>
      {error && <p className="inbox-message is-error">{error}</p>}
    </div>
  );
}
