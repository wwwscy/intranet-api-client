(function (global) {
  "use strict";

  function encodeBasic(user, pass) {
    var raw = String(user || "") + ":" + String(pass || "");
    try {
      return btoa(unescape(encodeURIComponent(raw)));
    } catch (err) {
      return btoa(raw);
    }
  }

  function kvToObject(rows, map) {
    var out = {};
    (rows || []).forEach(function (row) {
      if (!row || !row.enabled || !row.key) return;
      var key = IACEnv.interpolate(row.key, map);
      var value = IACEnv.interpolate(row.value == null ? "" : row.value, map);
      if (!key) return;
      out[key] = value;
    });
    return out;
  }

  function buildUrl(url, params, map) {
    var resolved = IACEnv.interpolate(url || "", map).trim();
    var query = [];
    (params || []).forEach(function (row) {
      if (!row || !row.enabled || !row.key) return;
      var k = IACEnv.interpolate(row.key, map);
      var v = IACEnv.interpolate(row.value == null ? "" : row.value, map);
      if (!k) return;
      query.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
    });
    if (!query.length) return resolved;
    return resolved + (resolved.indexOf("?") >= 0 ? "&" : "?") + query.join("&");
  }

  function buildHeaders(req, map) {
    var headers = kvToObject(req.headers, map);
    var auth = req.auth || { type: "none" };
    if (auth.type === "bearer") {
      var token = IACEnv.interpolate(auth.token || "", map);
      if (token) headers.Authorization = "Bearer " + token;
    } else if (auth.type === "basic") {
      headers.Authorization =
        "Basic " +
        encodeBasic(
          IACEnv.interpolate(auth.username || "", map),
          IACEnv.interpolate(auth.password || "", map)
        );
    } else if (auth.type === "custom") {
      var name = IACEnv.interpolate(auth.headerName || "", map);
      var value = IACEnv.interpolate(auth.headerValue || "", map);
      if (name) headers[name] = value;
    }

    var body = req.body || { type: "none" };
    if (body.type === "json" && !hasHeader(headers, "Content-Type")) {
      headers["Content-Type"] = "application/json";
    } else if (body.type === "text" && !hasHeader(headers, "Content-Type")) {
      headers["Content-Type"] = "text/plain;charset=UTF-8";
    } else if (body.type === "form" && !hasHeader(headers, "Content-Type")) {
      headers["Content-Type"] = "application/x-www-form-urlencoded;charset=UTF-8";
    }
    return headers;
  }

  function hasHeader(headers, name) {
    var lower = name.toLowerCase();
    return Object.keys(headers).some(function (k) {
      return k.toLowerCase() === lower;
    });
  }

  function buildBody(req, map) {
    var body = req.body || { type: "none" };
    if (body.type === "none") return undefined;
    if (body.type === "json" || body.type === "text") {
      return IACEnv.interpolate(body.raw || "", map);
    }
    if (body.type === "form") {
      var parts = [];
      (body.form || []).forEach(function (row) {
        if (!row || !row.enabled || !row.key) return;
        var k = IACEnv.interpolate(row.key, map);
        var v = IACEnv.interpolate(row.value == null ? "" : row.value, map);
        if (!k) return;
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
      });
      return parts.join("&");
    }
    return undefined;
  }

  function prettyBody(text, contentType) {
    if (text == null) return "";
    var raw = String(text);
    var ct = (contentType || "").toLowerCase();
    if (ct.indexOf("json") >= 0 || /^\s*[\[{]/.test(raw)) {
      try {
        return JSON.stringify(JSON.parse(raw), null, 2);
      } catch (err) {
        return raw;
      }
    }
    return raw;
  }

  function headersToText(headers) {
    if (!headers) return "";
    if (typeof headers.forEach === "function") {
      var lines = [];
      headers.forEach(function (value, key) {
        lines.push(key + ": " + value);
      });
      return lines.join("\n");
    }
    return Object.keys(headers)
      .map(function (k) {
        return k + ": " + headers[k];
      })
      .join("\n");
  }

  function send(req, options) {
    var env = IACEnv.getActiveEnv(options.state);
    var map = IACEnv.buildMap(env);
    var method = (req.method || "GET").toUpperCase();
    var url = buildUrl(req.url, req.params, map);
    var headers = buildHeaders(req, map);
    var body = buildBody(req, map);
    var missing = IACEnv.unresolved(url);
    Object.keys(headers).forEach(function (k) {
      missing = missing.concat(IACEnv.unresolved(k), IACEnv.unresolved(headers[k]));
    });
    if (typeof body === "string") missing = missing.concat(IACEnv.unresolved(body));
    missing = missing.filter(function (v, i, arr) {
      return arr.indexOf(v) === i;
    });

    var fetchUrl = url;
    var fetchInit = {
      method: method,
      headers: headers
    };
    if (body !== undefined && method !== "GET" && method !== "HEAD") {
      fetchInit.body = body;
    }

    if (options.useProxy) {
      var proxyBase = String(options.proxyUrl || "").replace(/\/$/, "");
      fetchUrl = proxyBase + "/proxy";
      fetchInit = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: method,
          url: url,
          headers: headers,
          body: body === undefined ? null : body
        })
      };
    }

    var started = performance.now();
    return fetch(fetchUrl, fetchInit)
      .then(function (res) {
        var durationMs = Math.round(performance.now() - started);
        if (options.useProxy) {
          return res.json().then(function (payload) {
            if (!res.ok && payload && payload.error) {
              throw new Error(payload.error);
            }
            return {
              ok: !!payload.ok,
              status: payload.status,
              statusText: payload.statusText || "",
              durationMs: payload.durationMs != null ? payload.durationMs : durationMs,
              headersText: headersToText(payload.headers || {}),
              bodyText: prettyBody(payload.body || "", payload.contentType || ""),
              rawBody: payload.body || "",
              finalUrl: url,
              warnings: missing
            };
          });
        }
        return res.text().then(function (text) {
          return {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            durationMs: durationMs,
            headersText: headersToText(res.headers),
            bodyText: prettyBody(text, res.headers.get("content-type")),
            rawBody: text,
            finalUrl: url,
            warnings: missing
          };
        });
      })
      .catch(function (err) {
        var durationMs = Math.round(performance.now() - started);
        var msg = err && err.message ? err.message : String(err);
        if (!options.useProxy && /Failed to fetch|NetworkError|CORS/i.test(msg)) {
          msg +=
            "\n\n提示：目标接口可能禁止浏览器跨域。可勾选「经本地代理」并启动 proxy/server.js 或 proxy/server.py。";
        }
        return {
          ok: false,
          status: 0,
          statusText: "ERROR",
          durationMs: durationMs,
          headersText: "",
          bodyText: msg,
          rawBody: msg,
          finalUrl: url,
          warnings: missing,
          error: true
        };
      });
  }

  global.IACRequest = {
    send: send,
    prettyBody: prettyBody,
    buildUrl: buildUrl
  };
})(window);
