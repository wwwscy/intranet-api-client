(function (global) {
  "use strict";

  function getActiveEnv(state) {
    var list = state.environments || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === state.activeEnvId) return list[i];
    }
    return list[0] || { id: "", name: "", variables: [] };
  }

  function buildMap(env) {
    var map = {};
    (env.variables || []).forEach(function (v) {
      if (!v || !v.enabled || !v.key) return;
      map[String(v.key)] = v.value == null ? "" : String(v.value);
    });
    return map;
  }

  function interpolate(text, map) {
    if (text == null) return "";
    return String(text).replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, function (_, key) {
      if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
      return "{{" + key + "}}";
    });
  }

  function unresolved(text) {
    var found = [];
    String(text || "").replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, function (_, key) {
      found.push(key);
      return "";
    });
    return found;
  }

  global.IACEnv = {
    getActiveEnv: getActiveEnv,
    buildMap: buildMap,
    interpolate: interpolate,
    unresolved: unresolved
  };
})(window);
