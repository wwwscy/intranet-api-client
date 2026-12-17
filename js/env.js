(function (global) {
  "use strict";

  var VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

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
    return String(text).replace(VAR_RE, function (_, key) {
      if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
      return "{{" + key + "}}";
    });
  }

  function unresolved(text) {
    var found = [];
    String(text || "").replace(VAR_RE, function (_, key) {
      found.push(key);
      return "";
    });
    return found;
  }

  function listVars(text) {
    var found = [];
    String(text || "").replace(VAR_RE, function (full, key) {
      found.push({ raw: full, key: key });
      return "";
    });
    return found;
  }

  function highlightHtml(text, map) {
    var source = text == null ? "" : String(text);
    var out = "";
    var last = 0;
    var re = new RegExp(VAR_RE.source, "g");
    var match;
    function esc(s) {
      return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }
    while ((match = re.exec(source))) {
      out += esc(source.slice(last, match.index));
      var key = match[1];
      var known = Object.prototype.hasOwnProperty.call(map || {}, key);
      out +=
        '<mark class="var-chip ' +
        (known ? "known" : "missing") +
        '" title="' +
        (known ? esc(String(map[key])) : "未定义变量") +
        '">' +
        esc(match[0]) +
        "</mark>";
      last = match.index + match[0].length;
    }
    out += esc(source.slice(last));
    return out || "&nbsp;";
  }

  global.IACEnv = {
    VAR_RE: VAR_RE,
    getActiveEnv: getActiveEnv,
    buildMap: buildMap,
    interpolate: interpolate,
    unresolved: unresolved,
    listVars: listVars,
    highlightHtml: highlightHtml
  };
})(window);
