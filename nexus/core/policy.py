"""Central policy vocabulary for actions requiring approval."""

from enum import StrEnum


class ActionClass(StrEnum):
    READ_ONLY = "read_only"
    REVERSIBLE_WRITE = "reversible_write"
    SENSITIVE = "sensitive"
    IRREVERSIBLE = "irreversible"


APPROVAL_REQUIRED: frozenset[ActionClass] = frozenset(
    {ActionClass.SENSITIVE, ActionClass.IRREVERSIBLE}
)


def requires_human_approval(action: ActionClass) -> bool:
    """Return whether an action must be approved by a human."""
    return action in APPROVAL_REQUIRED
