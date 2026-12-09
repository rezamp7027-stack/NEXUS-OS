from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_split_queue_migration_is_version_controlled() -> None:
    migration = ROOT / "database/migrations/20261209185203_nexus_split_execution_queues.sql"
    source = migration.read_text(encoding="utf-8")
    assert "nexus_external_jobs" in source
    assert "queue_name" in source
    assert "pgmq.read('nexus_external_jobs'" in source
    assert "pgmq.archive(v_job.queue_name" in source


def test_pg_net_is_installed_outside_public_schema() -> None:
    migration = ROOT / "database/migrations/20261209191114_nexus_move_pg_net_to_extensions.sql"
    source = migration.read_text(encoding="utf-8")
    assert "drop extension pg_net" in source.lower()
    assert "create extension pg_net with schema extensions" in source.lower()


def test_external_edge_worker_scheduler_migration_matches_live_version() -> None:
    migration = ROOT / "database/migrations/20261209185257_nexus_external_edge_worker_scheduler.sql"
    source = migration.read_text(encoding="utf-8")
    assert "nexus-external-worker" in source
    assert "private.nexus_invoke_worker" in source
    assert "vault.create_secret" in source
