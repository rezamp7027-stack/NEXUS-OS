from nexus.core.policy import ActionClass, requires_human_approval


def test_read_only_actions_do_not_require_approval() -> None:
    assert not requires_human_approval(ActionClass.READ_ONLY)


def test_sensitive_and_irreversible_actions_require_approval() -> None:
    assert requires_human_approval(ActionClass.SENSITIVE)
    assert requires_human_approval(ActionClass.IRREVERSIBLE)
