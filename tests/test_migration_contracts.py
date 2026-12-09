from pathlib import Path


def test_strategy_lab_invoker_migration_keeps_the_security_contract() -> None:
    migration = Path("database/migrations/20261208111717_strategy_lab_invoker_security.sql")
    sql = migration.read_text(encoding="utf-8").lower()

    assert "security invoker" in sql
    assert "set search_path = ''" in sql
    assert "strategy_lab_runs_insert_analyst" in sql
    assert "strategy_lab_trades_insert_analyst" in sql
    assert (
        "grant insert on public.strategy_lab_runs, public.strategy_lab_trades "
        "to authenticated"
    ) in sql
    assert "revoke all on function public.create_strategy_lab_run" in sql


def test_nexus_queue_migration_enforces_durable_worker_contract() -> None:
    migration = Path("database/migrations/20261209183803_nexus_queue_worker.sql")
    sql = migration.read_text(encoding="utf-8").lower()

    assert "create extension if not exists pgmq" in sql
    assert "create extension if not exists pg_cron" in sql
    assert "create table public.nexus_jobs" in sql
    assert "create table public.nexus_job_events" in sql
    assert "nexus_jobs_idempotency_uidx" in sql
    assert "for select to authenticated" in sql
    assert "security definer set search_path = ''" in sql
    assert "pgmq.read('nexus_jobs'" in sql
    assert "pgmq.archive('nexus_jobs'" in sql
    assert "pgmq.set_vt('nexus_jobs'" in sql
    assert "nexus_jobs_dead_letter" in sql
    assert "nexus-queue-worker" in sql
    assert "nexus-queue-lease-reaper" in sql


def test_nexus_queue_hardening_makes_idempotency_race_safe() -> None:
    migration = Path("database/migrations/20261209183857_nexus_queue_idempotency_hardening.sql")
    sql = migration.read_text(encoding="utf-8").lower()

    assert "on conflict (workspace_id,requested_by,idempotency_key)" in sql
    assert "do nothing" in sql
    assert "v_previous_status" in sql


def test_public_job_rpc_wrappers_do_not_run_as_definer() -> None:
    migration = Path("database/migrations/20261209184751_nexus_private_job_rpc_wrappers.sql")
    sql = migration.read_text(encoding="utf-8").lower()

    assert "alter function public.nexus_enqueue_job" in sql
    assert "set schema private" in sql
    assert "security invoker" in sql
    assert "grant execute on function private.nexus_enqueue_job" in sql
    assert "revoke all on function private.nexus_enqueue_job" in sql
