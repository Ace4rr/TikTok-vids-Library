"""Интеграционные тесты MVP-критериев (docs/03 §7): инбокс → карточка → поиск."""

import json

from conftest import add_video, run_stage
from toklib_core.enums import JobType


def test_health_open_without_auth(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


def test_inbox_creates_card(client):
    resp = add_video(client)
    assert resp.status_code == 201
    body = resp.json()
    assert body["result"] == "created"
    assert body["video"]["status"] == "inbox"

    # дедуп FR-1.4: повторная ссылка → exists + счётчик
    resp2 = add_video(client)
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["result"] == "exists"
    assert body2["video"]["save_count"] == 2


def test_inbox_rejects_non_tiktok(client):
    resp = client.post("/api/inbox", json={"text": "https://youtube.com/watch?v=1"})
    assert resp.status_code == 400


def test_full_pipeline_embed_mode(client, fake_llm):
    """Ссылка → карточка:Tier-0 после резолва, embed-fallback → ready (MVP-критерий 1,2)."""
    body = add_video(client).json()
    video_id = body["video_id"]

    assert run_stage(client.app, JobType.RESOLVE, video_id) == "resolved"
    assert run_stage(client.app, JobType.DOWNLOAD, video_id) == "downloaded"  # embed provider

    detail = client.get(f"/api/videos/{video_id}").json()
    assert detail["status"] == "ready"
    assert detail["media_mode"] == "embed"
    # Tier-0 словарные теги по подписи (FR-6.1)
    tag_names = [t["name"] for t in detail["tags"]]
    assert "рецепт" in tag_names
    assert detail["author_username"] == "user"
    assert detail["caption"].startswith("рецепт")


def test_pipeline_with_llm_tags_and_search(client, fake_llm):
    body = add_video(client).json()
    video_id = body["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    # reanalyze (FR-6.9): LLM-теги поверх Tier-0
    resp = client.post(f"/api/videos/{video_id}/reanalyze", json={"force": True})
    assert resp.status_code == 202
    run_stage(client.app, JobType.ANALYZE, video_id, force=True)

    detail = client.get(f"/api/videos/{video_id}").json()
    tag_names = [t["name"] for t in detail["tags"]]
    assert "фарш" in tag_names
    assert detail["analysis"]["summary"].startswith("Готовим")
    assert detail["analysis"]["key_idea"]

    # поиск FR-7.1: по подписи
    found = client.get("/api/search", params={"q": "фарш"}).json()
    assert found["total"] >= 1
    assert any(hit["video"]["id"] == video_id for hit in found["items"])
    # оператор author: (FR-7.3)
    found_author = client.get("/api/search", params={"q": "author:user"}).json()
    assert found_author["total"] >= 1


def test_notes_saved_and_searchable(client, fake_llm):
    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    resp = client.post(f"/api/videos/{video_id}/notes", json={"text": "попробовать в субботу"})
    assert resp.status_code == 201

    found = client.get(
        "/api/search", params={"q": "субботу"}
    ).json()  # заметка ищется (MVP-критерий 4)
    assert found["total"] == 1


def test_folders_tags_crud_and_assign(client):
    folder = client.post("/api/folders", json={"name": "Кулинария"}).json()
    tag = client.post("/api/tags", json={"name": "ужин"}).json()

    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    resp = client.patch(
        f"/api/videos/{video_id}",
        json={"folder_ids": [folder["id"]], "tag_ids": [tag["id"]], "favorite": True},
    )
    assert resp.status_code == 200
    detail = resp.json()
    assert [f["id"] for f in detail["folders"]] == [folder["id"]]
    assert any(t["name"] == "ужин" for t in detail["tags"])
    assert detail["favorite"] is True

    # фильтр ленты по папке (FR-3.4)
    feed = client.get("/api/videos", params={"folder_id": folder["id"]}).json()
    assert feed["total"] == 1

    # переименование папки не двигает файлы (Р5) и работает
    renamed = client.patch(f"/api/folders/{folder['id']}", json={"name": "Еда"}).json()
    assert renamed["name"] == "Еда"

    # слияние тегов (FR-3.3): связи from переводятся на to (или дубли удаляются)
    other_tag = client.post("/api/tags", json={"name": "ужин2"}).json()
    client.patch(f"/api/videos/{video_id}", json={"tag_ids": [tag["id"], other_tag["id"]]})
    merged = client.post("/api/tags/merge", json={"from_id": other_tag["id"], "to_id": tag["id"]})
    assert merged.status_code == 200
    assert merged.json()["merged"] in (0, 1)
    names_after = [t["name"] for t in client.get(f"/api/videos/{video_id}").json()["tags"]]
    assert "ужин" in names_after and "ужин2" not in names_after


def test_dead_link_best_effort(client, monkeypatch):
    from toklib_core.enums import ErrorKind
    from toklib_core.oembed import MetadataError
    from toklib_ingest import resolver as resolver_mod

    def dead(**kw):
        raise MetadataError(ErrorKind.TERMINAL, "oEmbed 404")

    monkeypatch.setattr(resolver_mod, "resolve_metadata", dead)
    video_id = add_video(
        client, text="https://www.tiktok.com/@user/video/7309999999999999999"
    ).json()["video_id"]
    outcome = run_stage(client.app, JobType.RESOLVE, video_id)
    assert outcome == "dead"

    detail = client.get(f"/api/videos/{video_id}").json()
    assert detail["health"] == "dead"
    assert detail["status"] == "ready"  # best-effort, не error (docs/09 §9.8)


def test_media_range_requests(client):
    video_id = add_video(client).json()["video_id"]
    resp = client.get(f"/api/media/{video_id}/file")
    assert resp.status_code == 404  # embed-режим: файла нет


def test_transcript_edit_and_reembed(client, fake_llm):
    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    resp = client.patch(
        f"/api/videos/{video_id}/transcript",
        json={"segments": [{"start": 0.0, "end": 2.0, "text": "исправленный текст"}]},
    )
    assert resp.status_code == 200
    assert resp.json()["source"] == "user_edit"  # FR-6.8

    found = client.get("/api/search", params={"q": "исправленный"}).json()
    assert found["total"] == 1


def test_export_json(client):
    id1 = add_video(client, text="https://www.tiktok.com/@user/video/7301234567890123456").json()[
        "video_id"
    ]
    id2 = add_video(client, text="https://www.tiktok.com/@user/video/7301234567890999999").json()[
        "video_id"
    ]
    run_stage(client.app, JobType.RESOLVE, id1)
    run_stage(client.app, JobType.RESOLVE, id2)
    resp = client.get("/api/system/export")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["videos"]) == 2
    assert all("tiktok_id" in v for v in body["videos"])


def test_import_data_export(client):
    """Массовый импорт архива TikTok: ссылки → ленивая очередь (FR-1.5/9.3)."""
    archive = json.dumps(
        {
            "ActivityList": [
                {
                    "Link": "https://www.tiktok.com/@x/video/7301234567890123999",
                    "Date": "2025-06-01 12:00:00",
                },
                {
                    "Link": "https://www.tiktok.com/@x/video/7301234567890123888",
                    "Date": "2025-06-02 12:00:00",
                },
            ]
        }
    ).encode("utf-8")
    resp = client.post(
        "/api/system/import/data-export",
        files={"file": ("export.json", archive, "application/json")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["added"] == 2
    assert body["links_found"] == 2

    # карточки появились в ленте (ещё в инбоксе — backlog-обработка ночью)
    feed = client.get("/api/videos").json()
    assert feed["total"] == 2

    # повторный импорт — дубликаты
    resp2 = client.post(
        "/api/system/import/data-export",
        files={"file": ("export.json", archive, "application/json")},
    )
    assert resp2.json()["duplicates"] == 2

    empty = client.post(
        "/api/system/import/data-export", files={"file": ("e.json", b"{}", "application/json")}
    )
    assert empty.status_code == 422


def test_system_ai_status(client):
    body = client.get("/api/system/ai").json()
    assert body["mode"] == "local_only"  # NFR-9: по умолчанию
    assert body["providers"]["stt"]["provider"] == "faster_whisper"
    assert body["providers"]["llm"]["base_url"] == "http://ollama:11434"
    assert "queue_depths" in body


def test_hard_delete_removes_embeddings(client, fake_llm):
    """Hard delete чистит и embedding-строки (нет FK на video — сироты недопустимы)."""
    from toklib_core.db import Embedding

    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)  # embed-провайдер → ready

    session = client.app.state.ctx.session()
    session.add(
        Embedding(
            entity_type="video",
            entity_id=video_id,
            model_id="m",
            dim=3,
            content_hash="h",
            vector=b"abc",
        )
    )
    session.commit()
    session.close()

    resp = client.delete(f"/api/videos/{video_id}?hard=true")
    assert resp.status_code == 200
    assert resp.json()["hard"] is True

    session = client.app.state.ctx.session()
    try:
        assert session.query(Embedding).filter(Embedding.entity_id == video_id).count() == 0
    finally:
        session.close()


def test_repeated_reanalyze_after_completion(client, fake_llm):
    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    assert client.post(f"/api/videos/{video_id}/reanalyze", json={"force": True}).status_code == 202
    session = client.app.state.ctx.session()
    try:
        from toklib_core import queue as job_queue

        claim = job_queue.claim_next(session, "w1", [JobType.ANALYZE])
        assert claim is not None
        job_queue.complete(session, claim.id)
    finally:
        session.close()

    resp = client.post(f"/api/videos/{video_id}/reanalyze", json={"force": True})
    assert resp.status_code == 202


def test_soft_delete_and_readd_restores(client):
    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)

    assert client.delete(f"/api/videos/{video_id}").status_code == 200
    assert client.get("/api/videos").json()["total"] == 0

    readded = add_video(client)
    assert readded.status_code == 201
    assert readded.json()["video_id"] == video_id
    assert client.get("/api/videos").json()["total"] == 1


def test_delete_parent_folder_promotes_child(client):
    parent = client.post("/api/folders", json={"name": "Parent"}).json()
    child = client.post("/api/folders", json={"name": "Child", "parent_id": parent["id"]}).json()

    resp = client.delete(f"/api/folders/{parent['id']}")
    assert resp.status_code == 200

    folders = client.get("/api/folders").json()
    assert len(folders) == 1
    assert folders[0]["id"] == child["id"]
    assert folders[0]["parent_id"] is None


def test_tag_rename_conflict_and_deleted_count(client):
    t1 = client.post("/api/tags", json={"name": "one"}).json()
    t2 = client.post("/api/tags", json={"name": "two"}).json()

    assert client.patch(f"/api/tags/{t1['id']}", json={"name": "two"}).status_code == 409

    video_id = add_video(client).json()["video_id"]
    client.patch(f"/api/videos/{video_id}", json={"tag_ids": [t1["id"]]})
    assert any(t["id"] == t1["id"] and t["video_count"] == 1 for t in client.get("/api/tags").json())

    client.delete(f"/api/videos/{video_id}")
    assert any(t["id"] == t1["id"] and t["video_count"] == 0 for t in client.get("/api/tags").json())
    assert t2["id"] is not None


def test_search_with_sidebar_filters(client):
    folder = client.post("/api/folders", json={"name": "Kitchen"}).json()
    video_id = add_video(client).json()["video_id"]
    run_stage(client.app, JobType.RESOLVE, video_id)
    run_stage(client.app, JobType.DOWNLOAD, video_id)
    client.patch(f"/api/videos/{video_id}", json={"folder_ids": [folder["id"]], "favorite": True})

    res_match = client.get(
        "/api/search",
        params={"q": "фарш", "folder_id": folder["id"], "favorite": True},
    ).json()
    assert res_match["total"] == 1

    res_miss = client.get(
        "/api/search",
        params={"q": "фарш", "favorite": False},
    ).json()
    assert res_miss["total"] == 0


def test_smart_collection_filters_and_counts(client):
    from toklib_core.db import Video
    from toklib_core.enums import Health, MediaMode, VideoStatus

    session = client.app.state.ctx.session()
    try:
        v1 = Video(
            url="https://www.tiktok.com/@a/video/7300000000000001001",
            tiktok_id="7300000000000001001",
            save_count=3,
            status=VideoStatus.READY,
            media_mode=MediaMode.FILE,
            viewed=False,
            favorite=True,
        )
        v2 = Video(
            url="https://www.tiktok.com/@a/video/7300000000000001002",
            tiktok_id="7300000000000001002",
            save_count=1,
            status=VideoStatus.ERROR,
            media_mode=MediaMode.EMBED,
            health=Health.DEAD,
            viewed=True,
            favorite=False,
        )
        v3 = Video(
            url="https://www.tiktok.com/@a/video/7300000000000001003",
            tiktok_id="7300000000000001003",
            save_count=1,
            status=VideoStatus.READY,
            media_mode=MediaMode.EMBED,
            partial_ai=True,
            viewed=False,
            favorite=False,
        )
        session.add_all([v1, v2, v3])
        session.commit()
        v1_id = v1.id
    finally:
        session.close()

    tag = client.post("/api/tags", json={"name": "tagged"}).json()
    client.patch(f"/api/videos/{v1_id}", json={"tag_ids": [tag["id"]]})

    counts = client.get("/api/videos/counts").json()
    assert counts["all"] == 3
    assert counts["unread"] == 2
    assert counts["favorite"] == 1
    assert counts["repeated"] == 1
    assert counts["untagged"] == 2
    assert counts["needs_attention"] == 2
    assert counts["local_files"] == 1

    assert client.get("/api/videos", params={"untagged": True}).json()["total"] == 2
    assert client.get("/api/videos", params={"min_saves": 2}).json()["total"] == 1
    assert client.get("/api/videos", params={"needs_attention": True}).json()["total"] == 2
    assert client.get("/api/videos", params={"media_mode": "file"}).json()["total"] == 1
