"""Server-side Supabase client factory. Never use this module in browser code."""
from supabase import Client, create_client

from nexus.core.config import get_settings


def create_server_client() -> Client:
    """Create a privileged client from managed server environment variables."""
    settings = get_settings()
    if not settings.supabase_url or settings.supabase_secret_key is None:
        raise RuntimeError("SUPABASE_URL and server-side SUPABASE_SECRET_KEY are required")
    secret = settings.supabase_secret_key.get_secret_value()
    if not secret:
        raise RuntimeError("SUPABASE_SECRET_KEY is empty")
    return create_client(settings.supabase_url, secret)
