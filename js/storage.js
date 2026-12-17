(function (global) {
  "use strict";

  var STORAGE_KEY = "intranet-api-client:v1";
  var HISTORY_LIMIT = 80;

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function defaultState() {
    return {
      version: 1,
      activeEnvId: "env_default",
      environments: [
        {
          id: "env_default",
          name: "默认",
          variables: [
            { key: "baseUrl", value: "https://httpbin.org", enabled: true },
            { key: "token", value: "", enabled: true }
          ]
        }
      ],
      collections: [
        {
          id: "col_samples",
          name: "示例",
          requests: [
            {
              id: "req_get",
              name: "GET JSON",
              method: "GET",
              url: "{{baseUrl}}/get",
              params: [{ key: "foo", value: "bar", enabled: true }],
              headers: [{ key: "Accept", value: "application/json", enabled: true }],
              auth: { type: "none" },
              body: { type: "none", raw: "", form: [] }
            }
          ]
        }
      ],
      history: [],
      settings: {
        useProxy: false,
        proxyUrl: "http://127.0.0.1:3927"
      }
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return defaultState();
      var base = defaultState();
      return {
        version: 1,
        activeEnvId: parsed.activeEnvId || base.activeEnvId,
        environments: Array.isArray(parsed.environments) && parsed.environments.length
          ? parsed.environments
          : base.environments,
        collections: Array.isArray(parsed.collections) ? parsed.collections : base.collections,
        history: Array.isArray(parsed.history) ? parsed.history : [],
        settings: Object.assign({}, base.settings, parsed.settings || {})
      };
    } catch (err) {
      console.warn("加载本地数据失败，使用默认值", err);
      return defaultState();
    }
  }

  function save(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function exportJson(state) {
    return JSON.stringify(
      {
        app: "intranet-api-client",
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          activeEnvId: state.activeEnvId,
          environments: state.environments,
          collections: state.collections,
          history: state.history,
          settings: state.settings
        }
      },
      null,
      2
    );
  }

  function importJson(text, current) {
    var parsed = JSON.parse(text);
    var data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== "object") throw new Error("无效的导入文件");
    return {
      version: 1,
      activeEnvId: data.activeEnvId || current.activeEnvId,
      environments: Array.isArray(data.environments) && data.environments.length
        ? data.environments
        : current.environments,
      collections: Array.isArray(data.collections) ? data.collections : current.collections,
      history: Array.isArray(data.history) ? data.history : current.history,
      settings: Object.assign({}, current.settings, data.settings || {})
    };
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
    state.history = [next].concat(state.history).slice(0, HISTORY_LIMIT);
    return next;
  }

  global.IACStorage = {
    STORAGE_KEY: STORAGE_KEY,
    uid: uid,
    defaultState: defaultState,
    load: load,
    save: save,
    exportJson: exportJson,
    importJson: importJson,
    pushHistory: pushHistory
  };
})(window);
