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
