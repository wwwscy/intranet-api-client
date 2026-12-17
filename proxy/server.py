#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用户态本地代理：绕过浏览器 CORS。

用法（无需 root）:
  python3 proxy/server.py
  PORT=3927 python3 proxy/server.py
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "3927"))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")

    def _json(self, status: int, obj: dict) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        if status != 204:
            self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._json(204, {})

    def do_GET(self) -> None:  # noqa: N802
        if self.path in ("/", "/health"):
            self._json(
                200,
                {
                    "ok": True,
                    "service": "intranet-api-client-proxy",
                    "listen": f"http://{HOST}:{PORT}",
                },
            )
            return
        self._json(404, {"error": "Not found. POST /proxy"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/proxy":
            self._json(404, {"error": "Not found. POST /proxy"})
            return
        length = int(self.headers.get("Content-Length") or "0")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._json(400, {"error": "JSON 解析失败"})
            return
        url = payload.get("url")
        if not url:
            self._json(400, {"error": "缺少 url"})
            return

        method = str(payload.get("method") or "GET").upper()
        headers = dict(payload.get("headers") or {})
        for drop in ("Host", "host", "Content-Length", "content-length"):
            headers.pop(drop, None)
        body = payload.get("body")
        data = None
        if body is not None and method not in ("GET", "HEAD"):
            data = str(body).encode("utf-8")
            headers.setdefault("Content-Type", "application/octet-stream")

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        started = time.time()
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw_body = resp.read()
                header_obj = {k: v for k, v in resp.headers.items()}
                status = getattr(resp, "status", 200)
                result = {
                    "ok": 200 <= status < 400,
                    "status": status,
                    "statusText": getattr(resp, "reason", "") or "",
                    "headers": header_obj,
                    "contentType": header_obj.get("Content-Type", ""),
                    "body": raw_body.decode("utf-8", errors="replace"),
                    "durationMs": int((time.time() - started) * 1000),
                }
                self._json(200, result)
        except urllib.error.HTTPError as err:
            raw_body = err.read() if err.fp else b""
            header_obj = {k: v for k, v in (err.headers.items() if err.headers else [])}
            self._json(
                200,
                {
                    "ok": False,
                    "status": err.code,
                    "statusText": err.reason or "",
                    "headers": header_obj,
                    "contentType": header_obj.get("Content-Type", ""),
                    "body": raw_body.decode("utf-8", errors="replace"),
                    "durationMs": int((time.time() - started) * 1000),
                },
            )
        except Exception as err:  # noqa: BLE001
            self._json(502, {"error": str(err)})


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"内网 API 代理已启动: http://{HOST}:{PORT}")
    print(f"在页面勾选「经本地代理」，代理地址填: http://{HOST}:{PORT}")
    print("按 Ctrl+C 退出。无需 root。")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    main()
