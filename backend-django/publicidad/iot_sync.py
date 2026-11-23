"""Avisa al panel FastAPI (/iot) para que las tablets refresquen la playlist por SSE."""

from __future__ import annotations

import logging
import urllib.error
import urllib.request

from django.conf import settings

log = logging.getLogger(__name__)


def avisar_playlist(paradero_ids: list[int] | None = None) -> None:
    """POST a gowayki-iot. Fallar en silencio: no debe romper el flujo de aprobación/pago."""
    base = getattr(settings, 'IOT_PANEL_URL', '') or ''
    token = getattr(settings, 'PANEL_IOT_TOKEN', '') or ''
    if not base.strip() or not token.strip():
        return

    url = base.rstrip('/') + '/api/internal/playlist-refresh'
    body = b'{}'
    if paradero_ids:
        # Un aviso por paradero (dispositivos mapeados a ese id)
        import json
        for pid in {int(p) for p in paradero_ids if p}:
            _post(url, token, json.dumps({'paradero_id': pid}).encode())
        return
    _post(url, token, body)


def _post(url: str, token: str, body: bytes) -> None:
    req = urllib.request.Request(
        url,
        data=body,
        method='POST',
        headers={
            'Content-Type': 'application/json',
            'X-Panel-Token': token,
            'Accept': 'application/json',
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=3) as res:
            res.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        log.warning('iot playlist-refresh falló (%s): %s', url, exc)
