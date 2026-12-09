class RetryableJobError(Exception):
    """A job failure that may succeed on a later attempt."""


class NonRetryableJobError(Exception):
    """A job failure that should be dead-lettered immediately."""
