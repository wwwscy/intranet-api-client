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

  function splitUrl(url) {
    var raw = url == null ? "" : String(url);
    var hash = "";
    var hashAt = raw.indexOf("#");
    if (hashAt >= 0) {
      hash = raw.slice(hashAt);
      raw = raw.slice(0, hashAt);
    }
    var queryAt = raw.indexOf("?");
    return {
      path: queryAt >= 0 ? raw.slice(0, queryAt) : raw,
      query: queryAt >= 0 ? raw.slice(queryAt + 1) : "",
      hash: hash
    };
  }

  function encodeQueryComponent(text) {
    return encodeURIComponent(text == null ? "" : String(text))
      .replace(/%7B/g, "{")
      .replace(/%7D/g, "}");
  }

  function encodeSentComponent(text) {
    var raw = text == null ? "" : String(text);
    return raw.split(/(\{\{[^{}]+\}\})/).map(function (part, index) {
      if (index % 2 === 1) return part;
      return encodeURIComponent(part);
    }).join("");
  }

  function decodeQueryComponent(text) {
    var raw = text == null ? "" : String(text);
    if (!raw) return "";
    try {
      return decodeURIComponent(raw.replace(/\+/g, "%2B"));
    } catch (err) {
      return raw;
    }
  }

  function parseQuery(query) {
    var rows = [];
    if (!query) return rows;
    String(query).split("&").forEach(function (part) {
      if (!part) return;
      var eq = part.indexOf("=");
      var key = eq >= 0 ? part.slice(0, eq) : part;
      var value = eq >= 0 ? part.slice(eq + 1) : "";
      rows.push({
        key: decodeQueryComponent(key),
        value: decodeQueryComponent(value),
        enabled: true
      });
    });
    return rows;
  }

  function applyQuery(url, rows) {
    var parts = splitUrl(url);
    var pairs = [];
    (rows || []).forEach(function (row) {
      if (!row || row.enabled === false) return;
      var key = row.key == null ? "" : String(row.key);
      var value = row.value == null ? "" : String(row.value);
      if (!key && !value) return;
      pairs.push(encodeQueryComponent(key) + "=" + encodeQueryComponent(value));
    });
    var query = pairs.join("&");
    return parts.path + (query ? "?" + query : "") + parts.hash;
  }

  function syncQuery(url, params) {
    var rawUrl = url == null ? "" : String(url);
    var fromUrl = parseQuery(splitUrl(rawUrl).query);
    var fromTable = [];
    (params || []).forEach(function (row) {
      if (!row) return;
      var key = row.key == null ? "" : String(row.key);
      var value = row.value == null ? "" : String(row.value);
      if (!key && !value) return;
      fromTable.push({
        key: key,
        value: value,
        enabled: row.enabled !== false
      });
    });
    var merged = fromTable.slice();
    fromUrl.forEach(function (row) {
      var exists = merged.some(function (item) {
        return item.key === row.key && item.value === row.value;
      });
      if (!exists) merged.push(row);
    });
    if (!merged.length) {
      return {
        url: applyQuery(rawUrl, []),
        params: [{ key: "", value: "", enabled: true }]
      };
    }
    return {
      url: applyQuery(rawUrl, merged),
      params: merged
    };
  }

  function buildUrl(url, params, map) {
    var parts = splitUrl(String(url || "").trim());
    var path = IACEnv.interpolate(parts.path, map);
    var hash = IACEnv.interpolate(parts.hash, map);
    var queryParts = [];
    var sawParam = false;
    (params || []).forEach(function (row) {
      if (!row || row.enabled === false) return;
      var rawKey = row.key == null ? "" : String(row.key);
      var rawValue = row.value == null ? "" : String(row.value);
      if (!rawKey && !rawValue) return;
      sawParam = true;
      queryParts.push(
        encodeSentComponent(IACEnv.interpolate(rawKey, map)) +
          "=" +
          encodeSentComponent(IACEnv.interpolate(rawValue, map))
      );
    });
    var query = sawParam ? queryParts.join("&") : IACEnv.interpolate(parts.query, map);
    return path + (query ? "?" + query : "") + hash;
  }

  function hostFromUrl(url) {
    try {
      var u = new URL(url);
      return u.host;
    } catch (err) {
      return "";
    }
  }

  function cookieHeaderForUrl(url, cookies) {
    var host = hostFromUrl(url);
    if (!host) return "";
    var parts = [];
    (cookies || []).forEach(function (c) {
      if (!c || !c.enabled || !c.name) return;
      var domain = String(c.domain || "").trim().toLowerCase();
      if (!domain) return;
      var h = host.toLowerCase();
      var suffix = "." + domain;
      if (h === domain || h.slice(-suffix.length) === suffix) {
        parts.push(c.name + "=" + (c.value == null ? "" : c.value));
      }
    });
    return parts.join("; ");
  }

  function parseSetCookieLines(headersText) {
    var found = [];
    String(headersText || "")
      .split(/\r?\n/)
      .forEach(function (line) {
        var m = line.match(/^set-cookie:\s*(.+)$/i);
        if (!m) return;
        var chunk = m[1];
        var first = chunk.split(";")[0];
        var eq = first.indexOf("=");
        if (eq <= 0) return;
        found.push({
          name: first.slice(0, eq).trim(),
          value: first.slice(eq + 1).trim()
        });
      });
    return found;
  }

  function hasHeader(headers, name) {
    var lower = name.toLowerCase();
    return Object.keys(headers).some(function (k) {
      return k.toLowerCase() === lower;
    });
  }

  function buildHeaders(req, map, options) {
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

    if (options && options.autoApplyCookies && !hasHeader(headers, "Cookie")) {
      var cookie = cookieHeaderForUrl(options.url || "", options.cookies || []);
      if (cookie) headers.Cookie = cookie;
    }
    return headers;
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

  function runPreRequest(script, ctx) {
    var notes = [];
    if (!script || !String(script).trim()) return notes;
    var lines = String(script).split(/\r?\n/);
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed || trimmed.charAt(0) === "#") return;
      var m = trimmed.match(/^set\s+([a-zA-Z0-9_.-]+)\s*=\s*(.*)$/i);
      if (m) {
        var key = m[1];
        var value = m[2];
        ctx.map[key] = value;
        var env = ctx.env;
        env.variables = env.variables || [];
        var existing = env.variables.find(function (v) {
          return v.key === key;
        });
        if (existing) {
          existing.value = value;
          existing.enabled = true;
        } else {
          env.variables.push({ key: key, value: value, enabled: true });
        }
        notes.push("set " + key);
        return;
      }
      notes.push("忽略: " + trimmed);
    });
    return notes;
  }

  function runTests(script, result) {
    var tests = [];
    if (!script || !String(script).trim()) return tests;
    String(script)
      .split(/\r?\n/)
      .forEach(function (line) {
        var trimmed = line.trim();
        if (!trimmed || trimmed.charAt(0) === "#") return;
        var statusMatch = trimmed.match(/^status\s*(==|!=|>=|<=|>|<)\s*(\d+)$/i);
        if (statusMatch) {
          var op = statusMatch[1];
          var expect = Number(statusMatch[2]);
          var actual = Number(result.status || 0);
          var pass = false;
          if (op === "==") pass = actual === expect;
          else if (op === "!=") pass = actual !== expect;
          else if (op === ">=") pass = actual >= expect;
          else if (op === "<=") pass = actual <= expect;
          else if (op === ">") pass = actual > expect;
          else if (op === "<") pass = actual < expect;
          tests.push({ name: trimmed, pass: pass, detail: "实际 " + actual });
          return;
        }
        var containsMatch = trimmed.match(/^body\s+contains\s+(.+)$/i);
        if (containsMatch) {
          var needle = containsMatch[1].replace(/^["']|["']$/g, "");
          var ok = String(result.rawBody || "").indexOf(needle) >= 0;
          tests.push({ name: trimmed, pass: ok, detail: ok ? "命中" : "未命中" });
          return;
        }
        var jsonMatch = trimmed.match(/^json\s+([a-zA-Z0-9_\[\]\.]+)\s*(==|!=)\s*(.+)$/i);
        if (jsonMatch) {
          var path = jsonMatch[1];
          var jop = jsonMatch[2];
          var expectedRaw = jsonMatch[3].trim();
          var expected;
          try {
            expected = JSON.parse(expectedRaw);
          } catch (err) {
            expected = expectedRaw.replace(/^["']|["']$/g, "");
          }
          var parsed;
          try {
            parsed = JSON.parse(result.rawBody || "");
          } catch (err) {
            tests.push({ name: trimmed, pass: false, detail: "响应不是 JSON" });
            return;
          }
          var cur = parsed;
          path.split(".").forEach(function (part) {
            if (cur == null) return;
            var idx = part.match(/^([^\[]+)(?:\[(\d+)\])?$/);
            if (!idx) return;
            cur = cur[idx[1]];
            if (idx[2] != null && cur != null) cur = cur[Number(idx[2])];
          });
          var jpass = jop === "==" ? cur === expected : cur !== expected;
          tests.push({
            name: trimmed,
            pass: jpass,
            detail: "实际 " + JSON.stringify(cur)
          });
          return;
        }
        tests.push({ name: trimmed, pass: false, detail: "无法识别的断言" });
      });
    return tests;
  }

  function previewSubstitution(req, map) {
    var safeReq = req || {};
    var url = buildUrl(safeReq.url, safeReq.params, map);
    var headers = buildHeaders(safeReq, map, {
      url: url,
      cookies: [],
      autoApplyCookies: false
    });
    var body = buildBody(safeReq, map);
    var missing = [];
    function collect(text) {
      IACEnv.unresolved(text).forEach(function (key) {
        if (missing.indexOf(key) < 0) missing.push(key);
      });
    }
    collect(url);
    Object.keys(headers).forEach(function (key) {
      collect(key);
      collect(headers[key]);
    });
    if (typeof body === "string") collect(body);
    return {
      url: url,
      headers: headers,
      bodyText: body == null ? "" : String(body),
      missing: missing
    };
  }

  function send(req, options) {
    var env = IACEnv.getActiveEnv(options.state);
    var map = IACEnv.buildMap(env);
    var preNotes = runPreRequest((req.scripts && req.scripts.preRequest) || "", {
      map: map,
      env: env
    });

    var method = (req.method || "GET").toUpperCase();
    var url = buildUrl(req.url, req.params, map);
    var headers = buildHeaders(req, map, {
      url: url,
      cookies: options.state.cookies || [],
      autoApplyCookies: !!(options.state.settings && options.state.settings.autoApplyCookies)
    });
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
            var result = {
              ok: !!payload.ok,
              status: payload.status,
              statusText: payload.statusText || "",
              durationMs: payload.durationMs != null ? payload.durationMs : durationMs,
              headersText: headersToText(payload.headers || {}),
              bodyText: prettyBody(payload.body || "", payload.contentType || ""),
              rawBody: payload.body || "",
              finalUrl: url,
              warnings: missing,
              preNotes: preNotes
            };
            result.tests = runTests((req.scripts && req.scripts.tests) || "", result);
            result.capturedCookies = parseSetCookieLines(result.headersText).map(function (c) {
              return {
                domain: hostFromUrl(url),
                name: c.name,
                value: c.value,
                enabled: true
              };
            });
            return result;
          });
        }
        return res.text().then(function (text) {
          var result = {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            durationMs: durationMs,
            headersText: headersToText(res.headers),
            bodyText: prettyBody(text, res.headers.get("content-type")),
            rawBody: text,
            finalUrl: url,
            warnings: missing,
            preNotes: preNotes
          };
          result.tests = runTests((req.scripts && req.scripts.tests) || "", result);
          result.capturedCookies = [];
          return result;
        });
      })
      .catch(function (err) {
        var durationMs = Math.round(performance.now() - started);
        var msg = err && err.message ? err.message : String(err);
        if (!options.useProxy && /Failed to fetch|NetworkError|CORS/i.test(msg)) {
          msg +=
            "\n\n提示：目标接口可能禁止浏览器跨域。可勾选「经本地代理」并启动 proxy/server.js 或 proxy/server.py。";
        }
        var result = {
          ok: false,
          status: 0,
          statusText: "ERROR",
          durationMs: durationMs,
          headersText: "",
          bodyText: msg,
          rawBody: msg,
          finalUrl: url,
          warnings: missing,
          preNotes: preNotes,
          error: true,
          capturedCookies: []
        };
        result.tests = runTests((req.scripts && req.scripts.tests) || "", result);
        return result;
      });
  }

  global.IACRequest = {
    send: send,
    previewSubstitution: previewSubstitution,
    prettyBody: prettyBody,
    buildUrl: buildUrl,
    splitUrl: splitUrl,
    parseQuery: parseQuery,
    applyQuery: applyQuery,
    syncQuery: syncQuery,
    cookieHeaderForUrl: cookieHeaderForUrl,
    parseSetCookieLines: parseSetCookieLines,
    hostFromUrl: hostFromUrl
  };
})(window);
