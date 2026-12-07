"""Production entrypoint for container hosts (Railway, Docker): `python -m app.serve`.

Listens on $PORT and trusts proxy headers, so rate limits see the real client IP behind the
Vercel rewrite and the host's edge proxy instead of the proxy's own address.
"""

import os

import uvicorn


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8000")),
        workers=1,
        proxy_headers=True,
        forwarded_allow_ips="*",
    )


if __name__ == "__main__":
    main()
