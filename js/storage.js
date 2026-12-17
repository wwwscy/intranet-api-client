(function (global) {
  "use strict";

  var STORAGE_KEY = "intranet-api-client:v1";
  var HISTORY_LIMIT = 80;
  var SCHEMA_VERSION = 2;

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function blankRequestFields() {
    return {
      method: "GET",
      url: "{{baseUrl}}/get",
      params: [{ key: "foo", value: "bar", enabled: true }],
      headers: [{ key: "Accept", value: "application/json", enabled: true }],
      auth: { type: "none", token: "", username: "", password: "", headerName: "", headerValue: "" },
      body: { type: "none", raw: "", form: [] },
      scripts: { preRequest: "", tests: "" }
    };
  }

  function sampleRequest() {
    var base = blankRequestFields();
    base.id = "req_get";
    base.name = "GET JSON";
    base.type = "request";
    return base;
  }

  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      activeEnvId: "env_default",
      environments: [
        {
          id: "env_default",
          name: "默认",
          variables: [
            { key: "baseUrl", value: "https://httpbin.org", enabled: true },
            { key: "token", value: "", enabled: true }
          ]
        },
        {
          id: "env_test",
          name: "测试",
          variables: [
            { key: "baseUrl", value: "https://httpbin.org/anything", enabled: true },
            { key: "token", value: "test-token", enabled: true }
          ]
        }
      ],
      collections: [
        {
          id: "col_samples",
          name: "示例",
          items: [sampleRequest()]
        }
      ],
      history: [],
      authPresets: [],
      cookies: [],
      draft: null,
      settings: {
        useProxy: false,
        proxyUrl: "http://127.0.0.1:3927",
        autoApplyCookies: true
      }
    };
  }

  function asRequestItem(req) {
    if (!req || typeof req !== "object") return null;
    var base = blankRequestFields();
    return {
      type: "request",
      id: req.id || uid("req"),
      name: req.name || "未命名",
      method: req.method || base.method,
      url: req.url == null ? base.url : req.url,
      params: Array.isArray(req.params) ? req.params : base.params,
      headers: Array.isArray(req.headers) ? req.headers : base.headers,
      auth: Object.assign({}, base.auth, req.auth || {}),
      body: Object.assign({}, base.body, req.body || {}),
      scripts: Object.assign({}, base.scripts, req.scripts || {})
    };
  }

  function normalizeItems(items) {
    if (!Array.isArray(items)) return [];
    return items
      .map(function (item) {
        if (!item || typeof item !== "object") return null;
        if (item.type === "folder") {
          return {
            type: "folder",
            id: item.id || uid("fld"),
            name: item.name || "文件夹",
            collapsed: !!item.collapsed,
            items: normalizeItems(item.items)
          };
        }
        return asRequestItem(item);
      })
      .filter(Boolean);
  }

  function normalizeCollection(col) {
    if (!col || typeof col !== "object") return null;
    var items = Array.isArray(col.items)
      ? col.items
      : Array.isArray(col.requests)
        ? col.requests
        : [];
    return {
      id: col.id || uid("col"),
      name: col.name || "未命名集合",
      items: normalizeItems(items)
    };
  }

  function normalizeVariable(variable) {
    if (!variable || typeof variable !== "object") return null;
    var key = variable.key == null ? "" : String(variable.key);
    var value = variable.value == null ? "" : String(variable.value);
    if (!key.trim() && !value.trim()) return null;
    return {
      key: key,
      value: value,
      enabled: variable.enabled !== false
    };
  }

  function normalizeEnvironment(env) {
    if (!env || typeof env !== "object") return null;
    var variables = Array.isArray(env.variables) ? env.variables : [];
    return {
      id: env.id ? String(env.id) : uid("env"),
      name: env.name ? String(env.name) : "未命名环境",
      variables: variables.map(normalizeVariable).filter(Boolean)
    };
  }

  function normalizeEnvironments(list, fallback) {
    var source = Array.isArray(list) && list.length ? list : fallback;
    var envs = (source || []).map(normalizeEnvironment).filter(Boolean);
    if (!envs.length) envs = (fallback || []).map(normalizeEnvironment).filter(Boolean);
    return envs;
  }

  function migrate(parsed) {
    var base = defaultState();
    if (!parsed || typeof parsed !== "object") return base;

    var collections = Array.isArray(parsed.collections)
      ? parsed.collections.map(normalizeCollection).filter(Boolean)
      : base.collections;

    var environments = normalizeEnvironments(parsed.environments, base.environments);
    var activeEnvId = parsed.activeEnvId ? String(parsed.activeEnvId) : base.activeEnvId;
    if (!environments.some(function (env) { return env.id === activeEnvId; })) {
      activeEnvId = environments[0].id;
    }

    return {
      version: SCHEMA_VERSION,
      activeEnvId: activeEnvId,
      environments: environments,
      collections: collections,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      authPresets: Array.isArray(parsed.authPresets) ? parsed.authPresets : [],
      cookies: Array.isArray(parsed.cookies) ? parsed.cookies : [],
      draft: parsed.draft && typeof parsed.draft === "object" ? parsed.draft : null,
      settings: Object.assign({}, base.settings, parsed.settings || {})
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      return migrate(parsed);
    } catch (err) {
      console.warn("加载本地数据失败，使用默认值", err);
      return defaultState();
    }
  }

  function save(state) {
    try {
      var payload = JSON.stringify(migrate(state));
      localStorage.setItem(STORAGE_KEY, payload);
      return { ok: true };
    } catch (err) {
      console.warn("保存本地数据失败", err);
      return {
        ok: false,
        error: err && err.name === "QuotaExceededError"
          ? "存储空间不足，请导出备份后清理历史或 Cookie"
          : "无法写入 localStorage：" + (err && err.message ? err.message : String(err))
      };
    }
  }

  function clearAll() {
    localStorage.removeItem(STORAGE_KEY);
    return defaultState();
  }

  function exportJson(state) {
    var normalized = migrate(state);
    return JSON.stringify(
      {
        app: "intranet-api-client",
        version: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
          activeEnvId: normalized.activeEnvId,
          environments: normalized.environments,
          collections: normalized.collections,
          history: normalized.history,
          authPresets: normalized.authPresets,
          cookies: normalized.cookies,
          draft: normalized.draft,
          settings: normalized.settings
        }
      },
      null,
      2
    );
  }

  function importJson(text, current, options) {
    var opts = options || {};
    var mode = opts.mode === "merge" ? "merge" : "replace";
    var parsed = JSON.parse(text);
    var data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== "object") throw new Error("无效的导入文件");

    var incoming = migrate(data);
    if (mode === "replace") {
      return incoming;
    }

    var byId = function (list) {
      var map = {};
      (list || []).forEach(function (item) {
        if (item && item.id) map[item.id] = item;
      });
      return map;
    };

    var envMap = byId(current.environments);
    incoming.environments.forEach(function (env) {
      envMap[env.id] = env;
    });

    var colMap = byId(current.collections);
    incoming.collections.forEach(function (col) {
      colMap[col.id] = col;
    });

    var presetMap = byId(current.authPresets);
    incoming.authPresets.forEach(function (p) {
      presetMap[p.id] = p;
    });

    var cookieKey = function (c) {
      return String(c.domain || "") + "\0" + String(c.name || "");
    };
    var cookieMap = {};
    (current.cookies || []).forEach(function (c) {
      cookieMap[cookieKey(c)] = c;
    });
    incoming.cookies.forEach(function (c) {
      cookieMap[cookieKey(c)] = c;
    });

    var hist = (incoming.history || []).concat(current.history || []);
    var seen = {};
    hist = hist.filter(function (h) {
      if (!h || !h.id || seen[h.id]) return false;
      seen[h.id] = true;
      return true;
    }).slice(0, HISTORY_LIMIT);

    return migrate({
      activeEnvId: incoming.activeEnvId || current.activeEnvId,
      environments: Object.keys(envMap).map(function (k) {
        return envMap[k];
      }),
      collections: Object.keys(colMap).map(function (k) {
        return colMap[k];
      }),
      history: hist,
      authPresets: Object.keys(presetMap).map(function (k) {
        return presetMap[k];
      }),
      cookies: Object.keys(cookieMap).map(function (k) {
        return cookieMap[k];
      }),
      draft: incoming.draft || current.draft,
      settings: Object.assign({}, current.settings, incoming.settings || {})
    });
  }

  function pushHistory(state, entry) {
    var next = {
      id: uid("hist"),
      at: new Date().toISOString(),
      method: entry.method,
      url: entry.url,
      status: entry.status,
      ok: entry.ok,
      durationMs: entry.durationMs,
      request: entry.request
    };
    state.history = [next].concat(state.history || []).slice(0, HISTORY_LIMIT);
    return next;
  }

  function findRequest(collections, requestId) {
    var found = null;
    function walk(items, trail) {
      (items || []).some(function (item) {
        if (item.type === "folder") return walk(item.items, trail.concat(item));
        if (item.id === requestId) {
          found = { request: item, trail: trail };
          return true;
        }
        return false;
      });
      return !!found;
    }
    (collections || []).some(function (col) {
      if (walk(col.items, [{ type: "collection", id: col.id, name: col.name, collection: col }])) {
        return true;
      }
      return false;
    });
    return found;
  }

  function upsertRequest(collections, collectionId, folderId, request) {
    var col = (collections || []).find(function (c) {
      return c.id === collectionId;
    });
    if (!col) return false;
    var target = col.items;
    if (folderId) {
      var folder = null;
      function findFolder(items) {
        for (var i = 0; i < (items || []).length; i++) {
          var item = items[i];
          if (item.type === "folder" && item.id === folderId) return item;
          if (item.type === "folder") {
            var nested = findFolder(item.items);
            if (nested) return nested;
          }
        }
        return null;
      }
      folder = findFolder(col.items);
      if (!folder) return false;
      target = folder.items;
    }

    var idx = target.findIndex(function (item) {
      return item.type !== "folder" && item.id === request.id;
    });
    var normalized = asRequestItem(request);
    if (idx >= 0) target[idx] = normalized;
    else target.push(normalized);
    return true;
  }

  function removeItem(collections, itemId) {
    function walk(items) {
      var list = items || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === itemId) {
          list.splice(i, 1);
          return true;
        }
        if (list[i].type === "folder" && walk(list[i].items)) return true;
      }
      return false;
    }
    return (collections || []).some(function (col) {
      return walk(col.items);
    });
  }

  function storageAvailable() {
    try {
      var k = STORAGE_KEY + ":ping";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
      return true;
    } catch (err) {
      return false;
    }
  }

  global.IACStorage = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    uid: uid,
    defaultState: defaultState,
    blankRequestFields: blankRequestFields,
    asRequestItem: asRequestItem,
    migrate: migrate,
    load: load,
    save: save,
    clearAll: clearAll,
    exportJson: exportJson,
    importJson: importJson,
    pushHistory: pushHistory,
    findRequest: findRequest,
    upsertRequest: upsertRequest,
    removeItem: removeItem,
    storageAvailable: storageAvailable
  };
})(window);
