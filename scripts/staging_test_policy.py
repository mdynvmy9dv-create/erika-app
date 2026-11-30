from urllib.parse import urlsplit


def permitted_staging_request(base, url, method, *, check_session=False):
    """Allow inspection of one preview and optionally its session-only actions."""
    preview, target = urlsplit(base), urlsplit(url)
    if not preview.netloc or (target.scheme, target.netloc) != (preview.scheme, preview.netloc):
        return False
    if method in ("GET", "HEAD"):
        return True
    return check_session and method == "POST" and not target.query and target.path in (
        "/auth/owner", "/auth/logout",
    )
