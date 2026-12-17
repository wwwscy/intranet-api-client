#!/usr/bin/env node
/**
 * 用户态本地代理：绕过浏览器 CORS。
 * 用法（无需 root）:
 *   node proxy/server.js
 *   PORT=3927 node proxy/server.js
 */
"use strict";

var http = require("http");
var https = require("https");
var { URL } = require("url");

var PORT = Number(process.env.PORT || 3927);
var HOST = process.env.HOST || "127.0.0.1";

function sendJson(res, status, obj) {
  var body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    req.on("data", function (c) {
      chunks.push(c);
    });
    req.on("end", function () {
      resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

function forward(target) {
  return new Promise(function (resolve, reject) {
    var url;
    try {
      url = new URL(target.url);
    } catch (err) {
      reject(new Error("无效 URL: " + target.url));
      return;
    }
    var lib = url.protocol === "https:" ? https : http;
    var headers = Object.assign({}, target.headers || {});
    delete headers["host"];
    delete headers["Host"];
    delete headers["content-length"];
    delete headers["Content-Length"];

    var bodyBuf = null;
    if (target.body != null && target.method !== "GET" && target.method !== "HEAD") {
      bodyBuf = Buffer.from(String(target.body), "utf8");
      headers["Content-Length"] = String(bodyBuf.length);
    }

    var started = Date.now();
    var req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: url.pathname + url.search,
        method: (target.method || "GET").toUpperCase(),
        headers: headers,
        timeout: 60000
      },
      function (upstream) {
        var chunks = [];
        upstream.on("data", function (c) {
          chunks.push(c);
        });
        upstream.on("end", function () {
          var buf = Buffer.concat(chunks);
          var headerObj = {};
          Object.keys(upstream.headers || {}).forEach(function (k) {
            var v = upstream.headers[k];
            headerObj[k] = Array.isArray(v) ? v.join(", ") : v;
          });
          resolve({
            ok: upstream.statusCode >= 200 && upstream.statusCode < 400,
            status: upstream.statusCode,
            statusText: upstream.statusMessage || "",
            headers: headerObj,
            contentType: headerObj["content-type"] || "",
            body: buf.toString("utf8"),
            durationMs: Date.now() - started
          });
        });
      }
    );
    req.on("timeout", function () {
      req.destroy(new Error("上游请求超时"));
    });
    req.on("error", reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

var server = http.createServer(async function (req, res) {
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }

  if (req.url === "/" || req.url === "/health") {
    sendJson(res, 200, {
      ok: true,
      service: "intranet-api-client-proxy",
      listen: "http://" + HOST + ":" + PORT
    });
    return;
  }

  if (req.method === "POST" && req.url === "/proxy") {
    try {
      var raw = await readBody(req);
      var payload = JSON.parse(raw.toString("utf8") || "{}");
      if (!payload.url) {
        sendJson(res, 400, { error: "缺少 url" });
        return;
      }
      var result = await forward(payload);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 502, { error: err && err.message ? err.message : String(err) });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found. POST /proxy" });
});

server.listen(PORT, HOST, function () {
  console.log("内网 API 代理已启动: http://" + HOST + ":" + PORT);
  console.log("在页面勾选「经本地代理」，代理地址填: http://" + HOST + ":" + PORT);
  console.log("按 Ctrl+C 退出。无需 root。");
});
