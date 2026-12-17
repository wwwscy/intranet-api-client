(function () {
  "use strict";

  var state = IACStorage.load();
  var current = blankRequest();
  var cleanSnapshot = "";
  var activeRequestId = null;
  var lastResponse = null;
  var respMode = "pretty";
  var importMode = "replace";
  var dirtyResolver = null;
  var draftTimer = null;
  var nameTimer = null;
  var querySyncLock = false;
  var paramSyncPath = null;
  var envEditorOpen = false;
  var envPersistTimer = null;

  var els = {
    method: document.getElementById("method"),
    url: document.getElementById("url"),
    urlPreview: document.getElementById("url-preview"),
    btnSend: document.getElementById("btn-send"),
    btnSave: document.getElementById("btn-save"),
    btnDuplicate: document.getElementById("btn-duplicate"),
    useProxy: document.getElementById("use-proxy"),
    proxyUrl: document.getElementById("proxy-url"),
    envSelect: document.getElementById("env-select"),
    envSelectMain: document.getElementById("env-select-main"),
    envChips: document.getElementById("env-chips"),
    envEditor: document.getElementById("env-editor"),
    envName: document.getElementById("env-name"),
    envVarsRows: document.getElementById("env-vars-rows"),
    urlResolved: document.getElementById("url-resolved"),
    substExtra: document.getElementById("subst-extra"),
    authResolved: document.getElementById("auth-resolved"),
    bodyResolved: document.getElementById("body-resolved"),
    collectionsList: document.getElementById("collections-list"),
    historyList: document.getElementById("history-list"),
    paramsRows: document.getElementById("params-rows"),
    headersRows: document.getElementById("headers-rows"),
    bodyType: document.getElementById("body-type"),
    bodyRaw: document.getElementById("body-raw"),
    bodyForm: document.getElementById("body-form"),
    bodyVarHint: document.getElementById("body-var-hint"),
    authType: document.getElementById("auth-type"),
    authToken: document.getElementById("auth-token"),
    authUser: document.getElementById("auth-user"),
    authPass: document.getElementById("auth-pass"),
    authHeaderName: document.getElementById("auth-header-name"),
    authHeaderValue: document.getElementById("auth-header-value"),
    authBearer: document.getElementById("auth-bearer"),
    authBasic: document.getElementById("auth-basic"),
    authCustom: document.getElementById("auth-custom"),
    authPresetSelect: document.getElementById("auth-preset-select"),
    scriptPre: document.getElementById("script-pre"),
    scriptTests: document.getElementById("script-tests"),
    autoCookies: document.getElementById("auto-cookies"),
    cookieRows: document.getElementById("cookie-rows"),
    cookiesEmpty: document.getElementById("cookies-empty"),
    respMeta: document.getElementById("resp-meta"),
    respBody: document.getElementById("resp-body"),
    respHeaders: document.getElementById("resp-headers"),
    respTests: document.getElementById("resp-tests"),
    respSearch: document.getElementById("resp-search"),
    respSearchMeta: document.getElementById("resp-search-meta"),
    reqName: document.getElementById("req-name"),
    dirtyBadge: document.getElementById("dirty-badge"),
    persistStatus: document.getElementById("persist-status"),
    dlgSave: document.getElementById("dlg-save"),
    dlgCollection: document.getElementById("dlg-collection"),
    dlgFolder: document.getElementById("dlg-folder"),
    dlgData: document.getElementById("dlg-data"),
    dlgDirty: document.getElementById("dlg-dirty"),
    importFile: document.getElementById("import-file"),
    paramsEmpty: document.getElementById("params-empty")
  };

  function blankRequest() {
    var base = IACStorage.blankRequestFields();
    return {
      id: null,
      name: "",
      collectionId: null,
      folderId: null,
      method: base.method,
      url: base.url,
      params: [{ key: "", value: "", enabled: true }],
      headers: [
        { key: "Accept", value: "application/json", enabled: true },
        { key: "", value: "", enabled: true }
      ],
      auth: Object.assign({}, base.auth),
      body: { type: "none", raw: "", form: [{ key: "", value: "", enabled: true }] },
      scripts: { preRequest: "", tests: "" }
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function setPersistStatus(text, level) {
    els.persistStatus.textContent = text;
    els.persistStatus.className = "persist-status" + (level ? " " + level : "");
  }

  function persist(options) {
    if (envEditorOpen && !(options && options.skipEnvFlush)) flushEnvEditor();
    state.settings.useProxy = !!els.useProxy.checked;
    state.settings.proxyUrl = els.proxyUrl.value.trim() || "http://127.0.0.1:3927";
    state.settings.autoApplyCookies = !!els.autoCookies.checked;
    var result = IACStorage.save(state);
    if (!result.ok) {
      setPersistStatus(result.error || "保存失败", "err");
      return false;
    }
    setPersistStatus("本地已保存 · " + new Date().toLocaleTimeString(), "");
    return true;
  }

  function scheduleDraftSave() {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      syncFromForm();
      state.draft = {
        activeRequestId: activeRequestId,
        request: clone(current),
        savedAt: new Date().toISOString()
      };
      persist();
      updateDirtyUi();
    }, 350);
  }

  function snapshotOf(req) {
    return JSON.stringify({
      method: req.method,
      url: req.url,
      params: req.params,
      headers: req.headers,
      auth: req.auth,
      body: req.body,
      scripts: req.scripts,
      name: req.name || "",
      collectionId: req.collectionId || null,
      folderId: req.folderId || null,
      id: req.id || null
    });
  }

  function isDirty() {
    syncFromForm();
    return snapshotOf(current) !== cleanSnapshot;
  }

  function markClean() {
    cleanSnapshot = snapshotOf(current);
    updateDirtyUi();
  }

  function updateDirtyUi() {
    var dirty = snapshotOf(current) !== cleanSnapshot;
    els.dirtyBadge.classList.toggle("hidden", !dirty);
    els.reqName.placeholder = current.id ? "连接名称" : "未保存的连接";
    if (document.activeElement !== els.reqName) {
      els.reqName.value = current.name || "";
    }
  }

  function syncCleanName(name) {
    var nextName = name || "";
    if (!cleanSnapshot) {
      updateDirtyUi();
      return;
    }
    try {
      var snap = JSON.parse(cleanSnapshot);
      snap.name = nextName;
      cleanSnapshot = JSON.stringify(snap);
    } catch (err) {
      /* 名称同步失败时保留原快照，脏状态仍按整份请求比较 */
    }
    updateDirtyUi();
  }

  function dialogOpen() {
    return Array.prototype.some.call(document.querySelectorAll("dialog"), function (dlg) {
      return dlg.open;
    });
  }

  function cancelNameTimer() {
    if (nameTimer) clearTimeout(nameTimer);
    nameTimer = null;
  }

  function flushPendingName() {
    cancelNameTimer();
    if (!current.id || !els.reqName) return;
    renameSavedRequest(current.id, els.reqName.value, {
      keepInput: document.activeElement === els.reqName
    });
  }

  function confirmIfDirty() {
    flushPendingName();
    if (!isDirty()) return Promise.resolve(true);
    return new Promise(function (resolve) {
      dirtyResolver = resolve;
      els.dlgDirty.showModal();
    });
  }

  function syncFromForm() {
    current.name = els.reqName.value;
    current.method = els.method.value;
    current.url = els.url.value;
    current.params = readKv(els.paramsRows);
    current.headers = readKv(els.headersRows);
    current.auth = {
      type: els.authType.value,
      token: els.authToken.value,
      username: els.authUser.value,
      password: els.authPass.value,
      headerName: els.authHeaderName.value,
      headerValue: els.authHeaderValue.value
    };
    current.body = {
      type: els.bodyType.value,
      raw: els.bodyRaw.value,
      form: readKv(els.bodyForm)
    };
    current.scripts = {
      preRequest: els.scriptPre.value,
      tests: els.scriptTests.value
    };
  }

  function loadIntoForm(req, meta) {
    current = clone(req);
    if (!current.auth) current.auth = blankRequest().auth;
    if (!current.body) current.body = blankRequest().body;
    if (!current.scripts) current.scripts = blankRequest().scripts;
    if (!current.params || !current.params.length) current.params = blankRequest().params;
    if (!current.headers || !current.headers.length) current.headers = blankRequest().headers;
    if (!current.body.form || !current.body.form.length) {
      current.body.form = blankRequest().body.form;
    }
    if (meta) {
      current.collectionId = meta.collectionId || null;
      current.folderId = meta.folderId || null;
    }
    activeRequestId = current.id || null;
    var syncedQuery = IACRequest.syncQuery(current.url, current.params);
    current.url = syncedQuery.url;
    current.params = syncedQuery.params;
    paramSyncPath = IACRequest.splitUrl(current.url || "").path;

    els.method.value = current.method || "GET";
    els.url.value = current.url || "";
    els.reqName.value = current.name || "";
    renderKv(els.paramsRows, current.params);
    renderKv(els.headersRows, current.headers);
    els.authType.value = current.auth.type || "none";
    els.authToken.value = current.auth.token || "";
    els.authUser.value = current.auth.username || "";
    els.authPass.value = current.auth.password || "";
    els.authHeaderName.value = current.auth.headerName || "";
    els.authHeaderValue.value = current.auth.headerValue || "";
    updateAuthVisibility();
    els.bodyType.value = current.body.type || "none";
    els.bodyRaw.value = current.body.raw || "";
    renderKv(els.bodyForm, current.body.form);
    updateBodyVisibility();
    els.scriptPre.value = (current.scripts && current.scripts.preRequest) || "";
    els.scriptTests.value = (current.scripts && current.scripts.tests) || "";
    updateVarHints();
    updateParamsEmpty();
    markClean();
    renderCollections();
  }

  function renderKv(container, rows) {
    container.innerHTML = "";
    (rows || []).forEach(function (row) {
      container.appendChild(kvRow(row, kvEditorOptions(container)));
    });
  }

  function kvEditorOptions(container) {
    return {
      preview: true,
      onInput: function () {
        if (container === els.paramsRows) writeUrlFromParams();
        updateSubstitutionPreview();
        scheduleDraftSave();
      },
      onRemove: function () {
        if (container === els.paramsRows) writeUrlFromParams();
        updateSubstitutionPreview();
        scheduleDraftSave();
      }
    };
  }

  function sameParamRows(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if ((a[i].enabled === false) !== (b[i].enabled === false)) return false;
      if ((a[i].key || "") !== (b[i].key || "")) return false;
      if ((a[i].value || "") !== (b[i].value || "")) return false;
    }
    return true;
  }

  function fillParamsFromUrl() {
    if (querySyncLock) return;
    var parts = IACRequest.splitUrl(els.url.value);
    var parsed = IACRequest.parseQuery(parts.query);
    var existing = readKv(els.paramsRows);
    var disabled = [];
    if (paramSyncPath === parts.path) {
      disabled = existing.filter(function (row) {
        if (row.enabled !== false) return false;
        if (!row.key && !row.value) return false;
        return !parsed.some(function (item) {
          return item.key === row.key && item.value === row.value;
        });
      });
    }
    paramSyncPath = parts.path;
    var merged = parsed.concat(disabled);
    if (!merged.length) merged = [{ key: "", value: "", enabled: true }];
    if (sameParamRows(existing, merged)) return;
    querySyncLock = true;
    renderKv(els.paramsRows, merged);
    updateParamsEmpty();
    querySyncLock = false;
  }

  function writeUrlFromParams() {
    if (querySyncLock) return;
    var next = IACRequest.applyQuery(els.url.value, readKv(els.paramsRows));
    paramSyncPath = IACRequest.splitUrl(next).path;
    if (next === els.url.value) return;
    querySyncLock = true;
    els.url.value = next;
    querySyncLock = false;
  }

  function kvRow(row, options) {
    options = options || {};
    var wrap = document.createElement("div");
    wrap.className = "kv-row" + (options.preview ? " has-preview" : "");

    function notify() {
      if (options.preview) paintRowPreview(wrap);
      if (options.onInput) options.onInput();
      else scheduleDraftSave();
    }

    var enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = row.enabled !== false;
    enabled.title = "启用";
    enabled.addEventListener("change", notify);

    var key = document.createElement("input");
    key.className = "input";
    key.type = "text";
    key.placeholder = options.keyPlaceholder || "名称";
    key.value = row.key || "";
    key.spellcheck = false;
    key.addEventListener("input", notify);

    var value = document.createElement("input");
    value.className = "input";
    value.type = "text";
    value.placeholder = options.valuePlaceholder || "值";
    value.value = row.value || "";
    value.spellcheck = false;
    value.addEventListener("input", notify);

    var del = document.createElement("button");
    del.type = "button";
    del.className = "btn-ghost danger";
    del.textContent = "删";
    del.addEventListener("click", function () {
      wrap.remove();
      updateParamsEmpty();
      if (options.onRemove) options.onRemove();
      else {
        updateSubstitutionPreview();
        scheduleDraftSave();
      }
    });

    wrap.appendChild(enabled);
    wrap.appendChild(key);
    wrap.appendChild(value);
    wrap.appendChild(del);
    if (options.preview) {
      var preview = document.createElement("div");
      preview.className = "kv-resolved is-empty";
      wrap.appendChild(preview);
      paintRowPreview(wrap);
    }
    return wrap;
  }

  function readKv(container) {
    return Array.prototype.map.call(container.querySelectorAll(".kv-row"), function (row) {
      var inputs = row.querySelectorAll("input");
      return {
        enabled: inputs[0].checked,
        key: inputs[1].value,
        value: inputs[2].value
      };
    });
  }

  function updateAuthVisibility() {
    var t = els.authType.value;
    els.authBearer.classList.toggle("hidden", t !== "bearer");
    els.authBasic.classList.toggle("hidden", t !== "basic");
    els.authCustom.classList.toggle("hidden", t !== "custom");
  }

  function updateBodyVisibility() {
    var t = els.bodyType.value;
    var showRaw = t === "json" || t === "text";
    var showForm = t === "form";
    els.bodyRaw.classList.toggle("hidden", !showRaw);
    els.bodyForm.classList.toggle("hidden", !showForm);
    document.getElementById("btn-format-json").classList.toggle("hidden", t !== "json");
  }

  function updateParamsEmpty() {
    var rows = els.paramsRows.querySelectorAll(".kv-row");
    var hasMeaningful = Array.prototype.some.call(rows, function (row) {
      var inputs = row.querySelectorAll("input");
      return inputs[1].value.trim() || inputs[2].value.trim();
    });
    // Hide hint whenever any row exists in the editor (even a blank starter row).
    els.paramsEmpty.classList.toggle("hidden", hasMeaningful || rows.length > 0);
  }

  function activeVarMap() {
    return IACEnv.buildMap(IACEnv.getActiveEnv(state));
  }

  function clipText(text, max) {
    var compact = String(text || "").replace(/\s+/g, " ").trim();
    if (compact.length <= max) return compact;
    return compact.slice(0, max) + "…";
  }

  function paintRowPreview(row) {
    var preview = row.querySelector(".kv-resolved");
    if (!preview) return;
    var inputs = row.querySelectorAll("input");
    var key = inputs[1].value;
    var value = inputs[2].value;
    if (!/\{\{/.test(key + value)) {
      preview.textContent = "";
      preview.classList.add("is-empty");
      preview.classList.remove("missing");
      return;
    }
    var map = activeVarMap();
    var resolvedKey = IACEnv.interpolate(key, map);
    var resolvedValue = IACEnv.interpolate(value, map);
    var missing = IACEnv.unresolved(resolvedKey + resolvedValue);
    preview.classList.remove("is-empty");
    preview.classList.toggle("missing", missing.length > 0);
    preview.textContent = "替换后：" + resolvedKey + " = " + resolvedValue;
  }

  function paintKvPreviews(container) {
    if (!container) return;
    container.querySelectorAll(".kv-row").forEach(paintRowPreview);
  }

  function authPreviewLine(auth, map) {
    if (!auth || !auth.type || auth.type === "none") return "";
    if (auth.type === "bearer") {
      var token = IACEnv.interpolate(auth.token || "", map);
      return "认证：Bearer " + (token || "（空）");
    }
    if (auth.type === "basic") {
      return (
        "认证：Basic " +
        IACEnv.interpolate(auth.username || "", map) +
        " / " +
        IACEnv.interpolate(auth.password || "", map)
      );
    }
    if (auth.type === "custom") {
      var name = IACEnv.interpolate(auth.headerName || "", map);
      var value = IACEnv.interpolate(auth.headerValue || "", map);
      return "认证：" + (name || "（未填名称）") + " = " + value;
    }
    return "";
  }

  function updateSubstitutionPreview() {
    syncFromForm();
    var map = activeVarMap();
    var preview = IACRequest.previewSubstitution(current, map);
    els.urlPreview.innerHTML = IACEnv.highlightHtml(els.url.value, map);
    var urlMissing = IACEnv.unresolved(preview.url);
    els.urlResolved.textContent = "将发送：" + (current.method || "GET") + " " + preview.url;
    els.urlResolved.classList.toggle("missing", urlMissing.length > 0);

    var extras = [];
    var authLine = authPreviewLine(current.auth, map);
    if (authLine) extras.push(authLine);
    (current.headers || []).forEach(function (header) {
      if (!header || header.enabled === false || !header.key) return;
      if (!/\{\{/.test(String(header.key) + String(header.value || ""))) return;
      extras.push(
        "请求头 " +
          IACEnv.interpolate(header.key, map) +
          ": " +
          IACEnv.interpolate(header.value || "", map)
      );
    });
    var bodyHasVar = false;
    if (current.body.type === "json" || current.body.type === "text") {
      bodyHasVar = /\{\{/.test(current.body.raw || "");
    } else if (current.body.type === "form") {
      bodyHasVar = (current.body.form || []).some(function (row) {
        return row && /\{\{/.test(String(row.key || "") + String(row.value || ""));
      });
    }
    if (bodyHasVar) extras.push("正文：" + clipText(preview.bodyText || "（空）", 180));
    els.substExtra.textContent = extras.join("\n");

    if (els.bodyType.value === "json" || els.bodyType.value === "text") {
      var vars = IACEnv.listVars(els.bodyRaw.value);
      if (!vars.length) els.bodyVarHint.textContent = "";
      else {
        els.bodyVarHint.innerHTML =
          "变量：" +
          vars
            .map(function (item) {
              var known = Object.prototype.hasOwnProperty.call(map, item.key);
              return (
                '<mark class="var-chip ' +
                (known ? "known" : "missing") +
                '">' +
                item.raw +
                "</mark>"
              );
            })
            .join(" ");
      }
    } else {
      els.bodyVarHint.textContent = "";
    }

    if (bodyHasVar) {
      var resolvedBody = preview.bodyText || "（空）";
      els.bodyResolved.textContent = "替换后：" + resolvedBody;
      els.bodyResolved.classList.toggle("missing", IACEnv.unresolved(resolvedBody).length > 0);
    } else {
      els.bodyResolved.textContent = "";
      els.bodyResolved.classList.remove("missing");
    }

    if (authLine) {
      els.authResolved.textContent = "将发送 " + authLine.replace(/^认证：/, "");
      els.authResolved.classList.toggle("missing", IACEnv.unresolved(authLine).length > 0);
    } else {
      els.authResolved.textContent = "";
      els.authResolved.classList.remove("missing");
    }

    paintKvPreviews(els.paramsRows);
    paintKvPreviews(els.headersRows);
    paintKvPreviews(els.bodyForm);
  }

  function updateVarHints() {
    updateSubstitutionPreview();
  }

  function fillEnvSelect(select) {
    select.innerHTML = "";
    state.environments.forEach(function (env) {
      var opt = document.createElement("option");
      opt.value = env.id;
      opt.textContent = env.name || "未命名环境";
      if (env.id === state.activeEnvId) opt.selected = true;
      select.appendChild(opt);
    });
  }

  function renderEnvSelects() {
    fillEnvSelect(els.envSelect);
    fillEnvSelect(els.envSelectMain);
  }

  function renderEnvChips() {
    var env = IACEnv.getActiveEnv(state);
    var vars = (env.variables || []).filter(function (variable) {
      return variable && variable.enabled !== false && variable.key;
    });
    els.envChips.innerHTML = "";
    if (!vars.length) {
      var empty = document.createElement("span");
      empty.className = "env-chips-empty";
      empty.textContent = "还没有变量，点「定义变量」添加";
      els.envChips.appendChild(empty);
      return;
    }
    vars.forEach(function (variable) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "env-chip";
      btn.textContent = variable.key + "=" + (variable.value ? variable.value : "（空）");
      btn.title = "插入 {{" + variable.key + "}} 到光标处";
      btn.addEventListener("mousedown", function (event) {
        event.preventDefault();
      });
      btn.addEventListener("click", function () {
        insertVarToken(variable.key);
      });
      els.envChips.appendChild(btn);
    });
  }

  function flashEnvSelect() {
    els.envSelectMain.classList.remove("flash");
    void els.envSelectMain.offsetWidth;
    els.envSelectMain.classList.add("flash");
  }

  function flushEnvEditor() {
    var env = state.environments.find(function (item) {
      return item.id === state.activeEnvId;
    });
    if (!env || !els.envName) return;
    var name = els.envName.value.trim();
    env.name = name || "未命名环境";
    env.variables = readKv(els.envVarsRows);
  }

  function renderEnvEditor() {
    var env = IACEnv.getActiveEnv(state);
    els.envName.value = env.name || "";
    els.envVarsRows.innerHTML = "";
    var variables = (env.variables && env.variables.length)
      ? env.variables
      : [{ key: "", value: "", enabled: true }];
    variables.forEach(function (variable) {
      els.envVarsRows.appendChild(kvRow(variable, {
        preview: false,
        keyPlaceholder: "变量名",
        valuePlaceholder: "变量值",
        onInput: scheduleEnvPersist,
        onRemove: scheduleEnvPersist
      }));
    });
  }

  function scheduleEnvPersist() {
    flushEnvEditor();
    renderEnvSelects();
    renderEnvChips();
    updateSubstitutionPreview();
    if (envPersistTimer) clearTimeout(envPersistTimer);
    envPersistTimer = setTimeout(function () {
      persist();
    }, 180);
  }

  function setEnvEditorOpen(open) {
    envEditorOpen = open;
    els.envEditor.classList.toggle("hidden", !open);
    document.getElementById("btn-env-define").textContent = open ? "收起变量" : "定义变量";
  }

  function openEnvEditor() {
    setEnvEditorOpen(true);
    renderEnvEditor();
    els.envEditor.scrollIntoView({ block: "nearest" });
    els.envName.focus();
    els.envName.select();
  }

  function closeEnvEditor() {
    flushEnvEditor();
    persist();
    setEnvEditorOpen(false);
    renderEnvSelects();
    renderEnvChips();
    updateSubstitutionPreview();
  }

  function renderEnvs() {
    var active = IACEnv.getActiveEnv(state);
    if (active && active.id) state.activeEnvId = active.id;
    renderEnvSelects();
    renderEnvChips();
    if (envEditorOpen) renderEnvEditor();
    updateSubstitutionPreview();
  }

  function setActiveEnv(id) {
    var exists = state.environments.some(function (env) {
      return env.id === id;
    });
    if (!exists) return;
    if (envEditorOpen) flushEnvEditor();
    state.activeEnvId = id;
    persist({ skipEnvFlush: true });
    renderEnvSelects();
    renderEnvChips();
    if (envEditorOpen) renderEnvEditor();
    updateSubstitutionPreview();
    flashEnvSelect();
  }

  function insertVarToken(key) {
    var token = "{{" + key + "}}";
    var input = document.activeElement;
    var inEnvEditor = input && input.closest && input.closest("#env-editor");
    var editable =
      input &&
      (input.tagName === "INPUT" || input.tagName === "TEXTAREA") &&
      !inEnvEditor &&
      input.id !== "env-select" &&
      input.id !== "env-select-main" &&
      input.id !== "resp-search";
    if (!editable) input = els.url;
    var start = input.selectionStart == null ? input.value.length : input.selectionStart;
    var end = input.selectionEnd == null ? start : input.selectionEnd;
    input.value = input.value.slice(0, start) + token + input.value.slice(end);
    var pos = start + token.length;
    if (input.setSelectionRange) input.setSelectionRange(pos, pos);
    input.focus();
    updateSubstitutionPreview();
    scheduleDraftSave();
  }

  function addEnvironment(copyFrom) {
    if (envEditorOpen) flushEnvEditor();
    var env = {
      id: IACStorage.uid("env"),
      name: copyFrom ? (copyFrom.name || "环境") + " 副本" : "新环境",
      variables: copyFrom
        ? clone(copyFrom.variables || [])
        : [{ key: "baseUrl", value: "", enabled: true }]
    };
    state.environments.push(env);
    state.activeEnvId = env.id;
    persist({ skipEnvFlush: true });
    setEnvEditorOpen(true);
    renderEnvs();
    els.envName.focus();
    els.envName.select();
    flashEnvSelect();
  }

  function deleteActiveEnvironment() {
    if (state.environments.length <= 1) {
      alert("至少保留一个环境");
      return;
    }
    var env = IACEnv.getActiveEnv(state);
    if (!confirm("删除环境「" + (env.name || "未命名环境") + "」？")) return;
    var keepOpen = envEditorOpen;
    envEditorOpen = false;
    state.environments = state.environments.filter(function (item) {
      return item.id !== env.id;
    });
    state.activeEnvId = state.environments[0].id;
    persist({ skipEnvFlush: true });
    envEditorOpen = keepOpen;
    renderEnvs();
    flashEnvSelect();
  }

  function renderAuthPresets() {
    var select = els.authPresetSelect;
    var currentVal = select.value;
    select.innerHTML = '<option value="">（当前请求）</option>';
    (state.authPresets || []).forEach(function (p) {
      var opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name + " · " + (p.auth && p.auth.type ? p.auth.type : "none");
      select.appendChild(opt);
    });
    if (currentVal) select.value = currentVal;
  }

  function renderCookies() {
    els.cookieRows.innerHTML = "";
    var cookies = state.cookies || [];
    els.cookiesEmpty.classList.toggle("hidden", cookies.length > 0);
    cookies.forEach(function (cookie, idx) {
      var wrap = document.createElement("div");
      wrap.className = "cookie-row";

      var enabled = document.createElement("input");
      enabled.type = "checkbox";
      enabled.checked = cookie.enabled !== false;
      enabled.addEventListener("change", function () {
        state.cookies[idx].enabled = enabled.checked;
        persist();
      });

      function field(placeholder, value, key) {
        var input = document.createElement("input");
        input.className = "input";
        input.type = "text";
        input.placeholder = placeholder;
        input.value = value || "";
        input.spellcheck = false;
        input.addEventListener("change", function () {
          state.cookies[idx][key] = input.value;
          persist();
        });
        return input;
      }

      var del = document.createElement("button");
      del.type = "button";
      del.className = "btn-ghost danger";
      del.textContent = "删";
      del.addEventListener("click", function () {
        state.cookies.splice(idx, 1);
        persist();
        renderCookies();
      });

      wrap.appendChild(enabled);
      wrap.appendChild(field("域名", cookie.domain, "domain"));
      wrap.appendChild(field("名称", cookie.name, "name"));
      wrap.appendChild(field("值", cookie.value, "value"));
      wrap.appendChild(del);
      els.cookieRows.appendChild(wrap);
    });
  }

  function actionBtn(label, title, onClick, danger) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-ghost" + (danger ? " danger" : "");
    btn.textContent = label;
    btn.title = title;
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  function openRequestSafe(req, meta) {
    confirmIfDirty().then(function (ok) {
      if (!ok) return;
      loadIntoForm(req, meta);
    });
  }

  function renderRequestItem(req, meta, depthClass) {
    var row = document.createElement("div");
    row.className = "list-item request-row" + (req.id && req.id === activeRequestId ? " active" : "");
    if (depthClass) row.classList.add(depthClass);
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.title = "单击打开此连接";

    var main = document.createElement("div");
    main.className = "list-main";
    var title = document.createElement("div");
    title.className = "title";
    title.textContent = req.name || "未命名连接";
    var metaLine = document.createElement("div");
    metaLine.className = "meta";
    metaLine.textContent = req.url || "尚未填写 URL";
    main.appendChild(title);
    main.appendChild(metaLine);

    var method = document.createElement("div");
    method.className = "method";
    method.textContent = req.method || "GET";

    var actions = document.createElement("span");
    actions.className = "item-actions";
    actions.appendChild(
      actionBtn("改名", "修改连接名称", function () {
        beginInlineRename(row, req);
      })
    );

    row.appendChild(main);
    row.appendChild(method);
    row.appendChild(actions);

    row.addEventListener("click", function (e) {
      if (row.querySelector(".rename-input")) return;
      if (e.target.closest(".item-actions")) return;
      openRequestSafe(req, meta);
    });
    row.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      showRequestMenu(req, meta);
    });
    row.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && document.activeElement === row) {
        e.preventDefault();
        openRequestSafe(req, meta);
      } else if (e.key === "F2") {
        e.preventDefault();
        beginInlineRename(row, req);
      }
    });
    return row;
  }

  function beginInlineRename(row, req) {
    var title = row.querySelector(".title");
    if (!title || row.querySelector(".rename-input")) return;
    var input = document.createElement("input");
    input.className = "input rename-input";
    input.type = "text";
    input.value = req.name || "";
    input.placeholder = "连接名称";
    input.setAttribute("aria-label", "连接名称");
    input.spellcheck = false;
    input.autocomplete = "off";
    var closed = false;
    function finish(commit) {
      if (closed) return;
      closed = true;
      if (commit) renameSavedRequest(req.id, input.value);
      renderCollections();
    }
    input.addEventListener("click", function (e) {
      e.stopPropagation();
    });
    input.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", function () {
      finish(true);
    });
    title.replaceWith(input);
    input.focus();
    input.select();
  }

  function renameSavedRequest(id, name, options) {
    options = options || {};
    var trimmed = (name || "").trim() || "未命名连接";
    var found = IACStorage.findRequest(state.collections, id);
    if (!found || !found.request) return;
    var changed = found.request.name !== trimmed;
    found.request.name = trimmed;
    if (current.id === id) {
      var editing = options.keepInput && document.activeElement === els.reqName;
      if (editing) {
        current.name = els.reqName.value;
        syncCleanName(current.name || "");
      } else {
        current.name = trimmed;
        els.reqName.value = trimmed;
        syncCleanName(trimmed);
      }
    }
    if (state.draft && state.draft.request &&
      (state.draft.request.id === id || state.draft.activeRequestId === id)) {
      state.draft.request.name = trimmed;
    }
    if (!changed) return;
    persist();
    renderCollections();
  }

  function collectRequestNames() {
    var names = [];
    function walk(items) {
      (items || []).forEach(function (item) {
        if (!item) return;
        if (item.type === "folder") walk(item.items);
        else names.push(item.name || "");
      });
    }
    (state.collections || []).forEach(function (col) {
      walk(col.items);
    });
    return names;
  }

  function nextConnectionName() {
    var used = collectRequestNames();
    var base = "新连接";
    if (used.indexOf(base) === -1) return base;
    var n = 2;
    while (used.indexOf(base + " " + n) !== -1) n += 1;
    return base + " " + n;
  }

  function ensureTargetCollection() {
    var col = null;
    if (current.collectionId) {
      col = state.collections.find(function (item) {
        return item.id === current.collectionId;
      });
    }
    if (!col && state.collections.length) col = state.collections[0];
    if (!col) {
      col = { id: IACStorage.uid("col"), name: "我的集合", items: [] };
      state.collections.push(col);
    }
    col.items = col.items || [];
    return col;
  }

  function createNewConnection() {
    confirmIfDirty().then(function (ok) {
      if (!ok) return;
      var col = ensureTargetCollection();
      var req = blankRequest();
      req.id = IACStorage.uid("req");
      req.name = nextConnectionName();
      req.url = "";
      req.collectionId = col.id;
      req.folderId = null;
      IACStorage.upsertRequest(state.collections, col.id, null, req);
      state.draft = {
        activeRequestId: req.id,
        request: clone(req),
        savedAt: new Date().toISOString()
      };
      if (!persist()) return;
      loadIntoForm(req, { collectionId: col.id, folderId: null });
      var active = els.collectionsList.querySelector(".list-item.active");
      if (active && active.scrollIntoView) active.scrollIntoView({ block: "nearest" });
      els.reqName.focus();
      els.reqName.select();
    });
  }

  function showRequestMenu(req, meta) {
    var choice = prompt(
      "操作该连接：\n1 = 打开\n2 = 复制\n3 = 删除\n4 = 改名\n请输入数字",
      "1"
    );
    if (choice === "1") openRequestSafe(req, meta);
    else if (choice === "2") duplicateSavedRequest(req, meta);
    else if (choice === "3") {
      if (!confirm("从集合中删除「" + (req.name || "未命名连接") + "」？")) return;
      IACStorage.removeItem(state.collections, req.id);
      if (activeRequestId === req.id) {
        current.id = null;
        activeRequestId = null;
        current.name = "";
        markClean();
      }
      persist();
      renderCollections();
    } else if (choice === "4") {
      var renamed = prompt("连接名称", req.name || "");
      if (renamed == null) return;
      renameSavedRequest(req.id, renamed);
    }
  }

  function duplicateSavedRequest(req, meta) {
    var copy = IACStorage.asRequestItem(req);
    copy.id = IACStorage.uid("req");
    copy.name = (req.name || "未命名") + " 副本";
    IACStorage.upsertRequest(state.collections, meta.collectionId, meta.folderId, copy);
    persist();
    renderCollections();
    openRequestSafe(copy, meta);
  }

  function renderItems(container, items, metaBase) {
    (items || []).forEach(function (item) {
      if (item.type === "folder") {
        var folderWrap = document.createElement("div");
        folderWrap.className = "folder-block";

        var title = document.createElement("button");
        title.type = "button";
        title.className = "folder-title";
        title.innerHTML =
          '<span class="folder-name"><span class="chevron"></span><span class="label"></span></span>';
        title.querySelector(".chevron").textContent = item.collapsed ? "▶" : "▼";
        title.querySelector(".label").textContent = item.name;
        var actions = document.createElement("span");
        actions.className = "item-actions";
        actions.appendChild(
          actionBtn("删", "删除文件夹", function () {
            if (!confirm("删除文件夹「" + item.name + "」及其内容？")) return;
            IACStorage.removeItem(state.collections, item.id);
            persist();
            renderCollections();
          }, true)
        );
        title.appendChild(actions);
        title.addEventListener("click", function (e) {
          if (e.target.closest(".item-actions")) return;
          item.collapsed = !item.collapsed;
          persist();
          renderCollections();
        });
        folderWrap.appendChild(title);

        if (!item.collapsed) {
          var list = document.createElement("div");
          list.className = "folder-reqs";
          if (!item.items || !item.items.length) {
            list.innerHTML = '<div class="list-empty">空文件夹</div>';
          } else {
            renderItems(list, item.items, {
              collectionId: metaBase.collectionId,
              folderId: item.id
            });
          }
          folderWrap.appendChild(list);
        }
        container.appendChild(folderWrap);
        return;
      }

      container.appendChild(
        renderRequestItem(item, {
          collectionId: metaBase.collectionId,
          folderId: metaBase.folderId || null
        }, metaBase.folderId ? "in-folder" : "")
      );
    });
  }

  function renderCollections() {
    var root = els.collectionsList;
    root.innerHTML = "";
    if (!state.collections.length) {
      root.innerHTML =
        '<div class="list-empty"><strong>还没有连接</strong>点「新建连接」开始，已保存的连接会出现在这里。</div>';
      return;
    }
    state.collections.forEach(function (col) {
      var block = document.createElement("div");
      block.className = "collection-block";

      var title = document.createElement("div");
      title.className = "collection-title";
      var name = document.createElement("span");
      name.textContent = col.name;
      title.appendChild(name);

      var actions = document.createElement("span");
      actions.className = "item-actions";
      actions.appendChild(
        actionBtn("删", "删除集合", function () {
          if (!confirm("删除集合「" + col.name + "」？")) return;
          state.collections = state.collections.filter(function (c) {
            return c.id !== col.id;
          });
          persist();
          renderCollections();
        }, true)
      );
      title.appendChild(actions);
      block.appendChild(title);

      var list = document.createElement("div");
      list.className = "collection-reqs";
      if (!col.items || !col.items.length) {
        list.innerHTML =
          '<div class="list-empty"><strong>空集合</strong>点「新建连接」，或保存当前请求到这里。</div>';
      } else {
        renderItems(list, col.items, { collectionId: col.id, folderId: null });
      }
      block.appendChild(list);
      root.appendChild(block);
    });
  }

  function renderHistory() {
    var root = els.historyList;
    root.innerHTML = "";
    if (!state.history.length) {
      root.innerHTML =
        '<div class="list-empty"><strong>暂无历史</strong>发送请求后会按时间倒序记录在这里。</div>';
      return;
    }
    state.history.forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "list-item";
      btn.innerHTML =
        '<div><div class="title"></div><div class="meta"></div></div><div class="method"></div>';
      var status = item.status ? String(item.status) : "ERR";
      btn.querySelector(".title").textContent = (item.method || "GET") + " · " + status;
      btn.querySelector(".meta").textContent = item.url || "";
      btn.querySelector(".method").textContent =
        item.durationMs != null ? item.durationMs + "ms" : "";
      btn.addEventListener("click", function () {
        if (!item.request) return;
        confirmIfDirty().then(function (ok) {
          if (!ok) return;
          loadIntoForm(item.request);
        });
      });
      root.appendChild(btn);
    });
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function highlightSearch(text, query) {
    var raw = text == null ? "" : String(text);
    if (!query) return escapeHtml(raw);
    var lower = raw.toLowerCase();
    var q = query.toLowerCase();
    var out = "";
    var idx = 0;
    var hits = 0;
    while (idx < raw.length) {
      var found = lower.indexOf(q, idx);
      if (found < 0) {
        out += escapeHtml(raw.slice(idx));
        break;
      }
      out += escapeHtml(raw.slice(idx, found));
      out += '<mark class="search-hit">' + escapeHtml(raw.slice(found, found + q.length)) + "</mark>";
      hits += 1;
      idx = found + q.length;
    }
    return { html: out, hits: hits };
  }

  function activeResponseText() {
    if (!lastResponse) return "";
    if (respMode === "headers") return lastResponse.headersText || "";
    if (respMode === "raw") return lastResponse.rawBody || "";
    if (respMode === "tests") return formatTests(lastResponse);
    return lastResponse.bodyText || "";
  }

  function formatTests(result) {
    var lines = [];
    if (result.preNotes && result.preNotes.length) {
      lines.push("前置脚本:");
      result.preNotes.forEach(function (n) {
        lines.push("  · " + n);
      });
      lines.push("");
    }
    var tests = result.tests || [];
    if (!tests.length) {
      lines.push("无测试断言。可在「脚本」页添加 status / body contains / json 规则。");
      return lines.join("\n");
    }
    var passed = tests.filter(function (t) {
      return t.pass;
    }).length;
    lines.push("测试结果：" + passed + "/" + tests.length + " 通过");
    tests.forEach(function (t) {
      lines.push((t.pass ? "PASS" : "FAIL") + "  " + t.name + (t.detail ? "  (" + t.detail + ")" : ""));
    });
    return lines.join("\n");
  }

  function renderResponseView() {
    var text = activeResponseText();
    var query = (els.respSearch.value || "").trim();
    var target =
      respMode === "headers"
        ? els.respHeaders
        : respMode === "tests"
          ? els.respTests
          : els.respBody;

    els.respBody.classList.toggle("hidden", respMode === "headers" || respMode === "tests");
    els.respHeaders.classList.toggle("hidden", respMode !== "headers");
    els.respTests.classList.toggle("hidden", respMode !== "tests");

    if (!lastResponse) {
      target.textContent =
        "发送请求后在此查看结果。从左侧打开已保存的连接，或点「新建连接」开始。";
      els.respSearchMeta.textContent = "";
      return;
    }

    if (!query) {
      target.textContent = text || "";
      els.respSearchMeta.textContent = "";
      return;
    }
    var highlighted = highlightSearch(text, query);
    target.innerHTML = highlighted.html;
    els.respSearchMeta.textContent = "匹配 " + highlighted.hits + " 处";
  }

  function showResponse(result) {
    lastResponse = result;
    var statusClass = result.error ? "err" : result.ok ? "ok" : result.status >= 400 ? "err" : "warn";
    var warn =
      result.warnings && result.warnings.length
        ? " · 未解析变量: " + result.warnings.join(", ")
        : "";
    var testSummary = "";
    if (result.tests && result.tests.length) {
      var pass = result.tests.filter(function (t) {
        return t.pass;
      }).length;
      testSummary = " · 测试 " + pass + "/" + result.tests.length;
    }
    els.respMeta.innerHTML =
      '<span class="' +
      statusClass +
      '">' +
      (result.status || 0) +
      " " +
      (result.statusText || "") +
      "</span> · " +
      result.durationMs +
      " ms" +
      testSummary +
      warn;
    renderResponseView();
  }

  function mergeCapturedCookies(captured) {
    if (!captured || !captured.length) return;
    captured.forEach(function (c) {
      if (!c.name || !c.domain) return;
      var idx = (state.cookies || []).findIndex(function (x) {
        return x.name === c.name && x.domain === c.domain;
      });
      if (idx >= 0) state.cookies[idx] = Object.assign({}, state.cookies[idx], c);
      else {
        state.cookies = state.cookies || [];
        state.cookies.push(c);
      }
    });
    renderCookies();
  }

  function listFolders(collection) {
    var out = [];
    function walk(items, prefix) {
      (items || []).forEach(function (item) {
        if (item.type !== "folder") return;
        out.push({ id: item.id, name: prefix ? prefix + " / " + item.name : item.name });
        walk(item.items, prefix ? prefix + " / " + item.name : item.name);
      });
    }
    walk(collection.items || [], "");
    return out;
  }

  function fillSaveFolderOptions(collectionId, selectedFolderId) {
    var select = document.getElementById("save-folder");
    select.innerHTML = '<option value="">（集合根目录）</option>';
    var col = state.collections.find(function (c) {
      return c.id === collectionId;
    });
    if (!col) return;
    listFolders(col).forEach(function (f) {
      var opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.name;
      if (selectedFolderId && selectedFolderId === f.id) opt.selected = true;
      select.appendChild(opt);
    });
  }

  function openSaveDialog() {
    syncFromForm();
    var select = document.getElementById("save-collection");
    select.innerHTML = "";
    if (!state.collections.length) {
      state.collections.push({ id: IACStorage.uid("col"), name: "我的集合", items: [] });
    }
    state.collections.forEach(function (col) {
      var opt = document.createElement("option");
      opt.value = col.id;
      opt.textContent = col.name;
      if (current.collectionId && current.collectionId === col.id) opt.selected = true;
      select.appendChild(opt);
    });
    document.getElementById("save-name").value =
      current.name || current.method + " " + (current.url || "");
    fillSaveFolderOptions(select.value, current.folderId);
    els.dlgSave.showModal();
  }

  function saveCurrentRequest(fromDialog) {
    syncFromForm();
    if (current.id && current.collectionId && !fromDialog) {
      var savedQuick = clone(current);
      savedQuick.id = current.id;
      IACStorage.upsertRequest(
        state.collections,
        current.collectionId,
        current.folderId || null,
        savedQuick
      );
      state.draft = null;
      persist();
      renderCollections();
      markClean();
      return true;
    }
    openSaveDialog();
    return false;
  }

  function commitSaveFromDialog() {
    syncFromForm();
    var name = document.getElementById("save-name").value.trim();
    var colId = document.getElementById("save-collection").value;
    var folderId = document.getElementById("save-folder").value || null;
    var col = state.collections.find(function (c) {
      return c.id === colId;
    });
    if (!col || !name) return;
    var saved = clone(current);
    saved.id = current.id || IACStorage.uid("req");
    saved.name = name;
    IACStorage.upsertRequest(state.collections, colId, folderId, saved);
    current.id = saved.id;
    current.name = saved.name;
    current.collectionId = colId;
    current.folderId = folderId;
    activeRequestId = saved.id;
    state.draft = null;
    persist();
    renderCollections();
    markClean();
    els.dlgSave.close();
  }

  function duplicateCurrent() {
    syncFromForm();
    var copy = blankRequest();
    copy.method = current.method;
    copy.url = current.url;
    copy.params = clone(current.params);
    copy.headers = clone(current.headers);
    copy.auth = clone(current.auth);
    copy.body = clone(current.body);
    copy.scripts = clone(current.scripts);
    copy.name = (current.name || "未命名") + " 副本";
    copy.id = null;
    copy.collectionId = current.collectionId || null;
    copy.folderId = current.folderId || null;
    confirmIfDirty().then(function (ok) {
      if (!ok) return;
      loadIntoForm(copy, {
        collectionId: copy.collectionId,
        folderId: copy.folderId
      });
      // Copy is a new unsaved draft even if content matches the source snapshot timing.
      cleanSnapshot = "";
      updateDirtyUi();
      scheduleDraftSave();
    });
  }

  function cycleEnv() {
    if (!state.environments.length) return;
    var idx = state.environments.findIndex(function (e) {
      return e.id === state.activeEnvId;
    });
    var next = state.environments[(idx + 1) % state.environments.length];
    setActiveEnv(next.id);
  }

  function exportData() {
    syncFromForm();
    state.draft = {
      activeRequestId: activeRequestId,
      request: clone(current),
      savedAt: new Date().toISOString()
    };
    persist();
    var blob = new Blob([IACStorage.exportJson(state)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "intranet-api-client-export.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importData(mode) {
    importMode = mode === "merge" ? "merge" : "replace";
    els.importFile.click();
  }

  function updateDataDetail() {
    var detail = document.getElementById("data-detail");
    var ok = IACStorage.storageAvailable();
    detail.textContent =
      (ok ? "localStorage 可用。" : "警告：localStorage 不可用，数据无法持久化。") +
      " 集合 " +
      state.collections.length +
      " · 环境 " +
      state.environments.length +
      " · 历史 " +
      state.history.length +
      " · Cookie " +
      (state.cookies || []).length +
      " · 认证预设 " +
      (state.authPresets || []).length;
  }

  async function sendRequest() {
    syncFromForm();
    persist();
    els.btnSend.disabled = true;
    els.btnSend.textContent = "发送中…";
    els.respMeta.textContent = "请求中…";
    var result = await IACRequest.send(current, {
      state: state,
      useProxy: els.useProxy.checked,
      proxyUrl: els.proxyUrl.value.trim()
    });
    showResponse(result);
    mergeCapturedCookies(result.capturedCookies || []);
    IACStorage.pushHistory(state, {
      method: current.method,
      url: result.finalUrl || current.url,
      status: result.status,
      ok: result.ok,
      durationMs: result.durationMs,
      request: clone(current)
    });
    persist();
    renderHistory();
    renderEnvs();
    els.btnSend.disabled = false;
    els.btnSend.textContent = "发送";
  }

  function setupTabs() {
    document.querySelectorAll(".editor .tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        document.querySelectorAll(".editor .tab").forEach(function (t) {
          t.classList.remove("active");
        });
        document.querySelectorAll(".editor .panel").forEach(function (p) {
          p.classList.remove("active");
        });
        tab.classList.add("active");
        document.getElementById("panel-" + tab.dataset.tab).classList.add("active");
      });
    });
    document.querySelectorAll("[data-resp-tab]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        document.querySelectorAll("[data-resp-tab]").forEach(function (t) {
          t.classList.remove("active");
        });
        tab.classList.add("active");
        respMode = tab.dataset.respTab;
        renderResponseView();
      });
    });
  }

  function bindEvents() {
    els.btnSend.addEventListener("click", sendRequest);
    els.btnDuplicate.addEventListener("click", duplicateCurrent);
    els.url.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        sendRequest();
      }
    });
    els.url.addEventListener("input", function () {
      fillParamsFromUrl();
      updateVarHints();
      scheduleDraftSave();
    });
    els.method.addEventListener("change", scheduleDraftSave);
    els.bodyRaw.addEventListener("input", function () {
      updateVarHints();
      scheduleDraftSave();
    });
    els.scriptPre.addEventListener("input", scheduleDraftSave);
    els.scriptTests.addEventListener("input", scheduleDraftSave);
    [
      els.authToken,
      els.authUser,
      els.authPass,
      els.authHeaderName,
      els.authHeaderValue
    ].forEach(function (el) {
      el.addEventListener("input", function () {
        updateSubstitutionPreview();
        scheduleDraftSave();
      });
    });

    function onEnvSelect(event) {
      setActiveEnv(event.target.value);
    }
    els.envSelect.addEventListener("change", onEnvSelect);
    els.envSelectMain.addEventListener("change", onEnvSelect);
    document.getElementById("btn-env-cycle").addEventListener("click", cycleEnv);
    document.getElementById("btn-env-define").addEventListener("click", function () {
      if (envEditorOpen) closeEnvEditor();
      else openEnvEditor();
    });
    document.getElementById("btn-env-editor-close").addEventListener("click", closeEnvEditor);
    els.envName.addEventListener("input", scheduleEnvPersist);

    els.useProxy.addEventListener("change", persist);
    els.proxyUrl.addEventListener("change", persist);
    els.autoCookies.addEventListener("change", persist);

    els.authType.addEventListener("change", function () {
      updateAuthVisibility();
      scheduleDraftSave();
    });
    els.bodyType.addEventListener("change", function () {
      updateBodyVisibility();
      updateVarHints();
      scheduleDraftSave();
    });

    document.querySelectorAll("[data-kv-add]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var which = btn.dataset.kvAdd;
        var container = which === "params" ? els.paramsRows : els.headersRows;
        container.appendChild(kvRow({ key: "", value: "", enabled: true }, kvEditorOptions(container)));
        updateParamsEmpty();
        if (which === "params") writeUrlFromParams();
        scheduleDraftSave();
      });
    });

    document.getElementById("btn-format-json").addEventListener("click", function () {
      try {
        els.bodyRaw.value = JSON.stringify(JSON.parse(els.bodyRaw.value), null, 2);
        scheduleDraftSave();
      } catch (err) {
        alert("当前正文不是合法 JSON");
      }
    });

    document.getElementById("btn-env-manage").addEventListener("click", openEnvEditor);
    document.getElementById("btn-env-var-add").addEventListener("click", function () {
      els.envVarsRows.appendChild(kvRow({ key: "", value: "", enabled: true }, {
        preview: false,
        keyPlaceholder: "变量名",
        valuePlaceholder: "变量值",
        onInput: scheduleEnvPersist,
        onRemove: scheduleEnvPersist
      }));
      var inputs = els.envVarsRows.querySelectorAll(".kv-row:last-child input");
      if (inputs[1]) inputs[1].focus();
    });
    document.getElementById("btn-env-new").addEventListener("click", function () {
      addEnvironment(null);
    });
    document.getElementById("btn-env-dup").addEventListener("click", function () {
      if (envEditorOpen) flushEnvEditor();
      addEnvironment(IACEnv.getActiveEnv(state));
    });
    document.getElementById("btn-env-delete").addEventListener("click", deleteActiveEnvironment);

    document.getElementById("btn-request-new").addEventListener("click", createNewConnection);
    els.reqName.addEventListener("input", function () {
      current.name = els.reqName.value;
      updateDirtyUi();
      if (!current.id) scheduleDraftSave();
      cancelNameTimer();
      var requestId = current.id;
      nameTimer = setTimeout(function () {
        nameTimer = null;
        if (!requestId || current.id !== requestId) return;
        renameSavedRequest(requestId, els.reqName.value, { keepInput: true });
      }, 280);
    });
    els.reqName.addEventListener("blur", function () {
      if (nameTimer) clearTimeout(nameTimer);
      nameTimer = null;
      var name = els.reqName.value.trim();
      if (current.id) {
        renameSavedRequest(current.id, name || "未命名连接");
      } else {
        current.name = name;
        updateDirtyUi();
        scheduleDraftSave();
      }
    });
    els.reqName.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        els.reqName.blur();
      }
    });

    document.getElementById("btn-collection-add").addEventListener("click", function () {
      document.getElementById("collection-name").value = "";
      els.dlgCollection.showModal();
    });
    document.getElementById("btn-collection-cancel").addEventListener("click", function () {
      els.dlgCollection.close();
    });
    document.getElementById("form-collection").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = document.getElementById("collection-name").value.trim();
      if (!name) return;
      state.collections.push({ id: IACStorage.uid("col"), name: name, items: [] });
      persist();
      renderCollections();
      els.dlgCollection.close();
    });

    document.getElementById("btn-folder-add").addEventListener("click", function () {
      if (!state.collections.length) {
        alert("请先新建集合");
        return;
      }
      var select = document.getElementById("folder-collection");
      select.innerHTML = "";
      state.collections.forEach(function (col) {
        var opt = document.createElement("option");
        opt.value = col.id;
        opt.textContent = col.name;
        select.appendChild(opt);
      });
      document.getElementById("folder-name").value = "";
      els.dlgFolder.showModal();
    });
    document.getElementById("btn-folder-cancel").addEventListener("click", function () {
      els.dlgFolder.close();
    });
    document.getElementById("form-folder").addEventListener("submit", function (e) {
      e.preventDefault();
      var colId = document.getElementById("folder-collection").value;
      var name = document.getElementById("folder-name").value.trim();
      var col = state.collections.find(function (c) {
        return c.id === colId;
      });
      if (!col || !name) return;
      col.items = col.items || [];
      col.items.push({
        type: "folder",
        id: IACStorage.uid("fld"),
        name: name,
        collapsed: false,
        items: []
      });
      persist();
      renderCollections();
      els.dlgFolder.close();
    });

    els.btnSave.addEventListener("click", function () {
      saveCurrentRequest(false);
    });
    document.getElementById("btn-save-cancel").addEventListener("click", function () {
      els.dlgSave.close();
    });
    document.getElementById("save-collection").addEventListener("change", function (e) {
      fillSaveFolderOptions(e.target.value, null);
    });
    document.getElementById("form-save").addEventListener("submit", function (e) {
      e.preventDefault();
      commitSaveFromDialog();
    });

    document.getElementById("btn-history-clear").addEventListener("click", function () {
      if (!state.history.length) return;
      if (!confirm("清空全部历史？")) return;
      state.history = [];
      persist();
      renderHistory();
    });

    document.getElementById("btn-export").addEventListener("click", exportData);
    document.getElementById("btn-import").addEventListener("click", function () {
      importData("replace");
    });
    document.getElementById("btn-data").addEventListener("click", function () {
      updateDataDetail();
      els.dlgData.showModal();
    });
    document.getElementById("btn-data-close").addEventListener("click", function () {
      els.dlgData.close();
    });
    document.getElementById("btn-data-export").addEventListener("click", exportData);
    document.getElementById("btn-data-import-replace").addEventListener("click", function () {
      importData("replace");
    });
    document.getElementById("btn-data-import-merge").addEventListener("click", function () {
      importData("merge");
    });
    document.getElementById("btn-data-clear").addEventListener("click", function () {
      if (!confirm("确定清空全部本地数据？建议先导出备份。")) return;
      if (!confirm("再次确认：此操作不可撤销（除非你有导出文件）。")) return;
      state = IACStorage.clearAll();
      persist();
      current = blankRequest();
      activeRequestId = null;
      lastResponse = null;
      boot();
      els.dlgData.close();
      alert("已清空并恢复默认示例");
    });

    els.importFile.addEventListener("change", function () {
      var file = els.importFile.files && els.importFile.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          state = IACStorage.importJson(String(reader.result || ""), state, {
            mode: importMode
          });
          persist();
          boot();
          alert(importMode === "merge" ? "合并导入成功" : "替换导入成功");
        } catch (err) {
          alert("导入失败：" + (err.message || err));
        }
      };
      reader.readAsText(file, "utf-8");
      els.importFile.value = "";
    });

    document.getElementById("btn-auth-preset-apply").addEventListener("click", function () {
      var id = els.authPresetSelect.value;
      var preset = (state.authPresets || []).find(function (p) {
        return p.id === id;
      });
      if (!preset) return;
      current.auth = Object.assign(blankRequest().auth, preset.auth || {});
      els.authType.value = current.auth.type || "none";
      els.authToken.value = current.auth.token || "";
      els.authUser.value = current.auth.username || "";
      els.authPass.value = current.auth.password || "";
      els.authHeaderName.value = current.auth.headerName || "";
      els.authHeaderValue.value = current.auth.headerValue || "";
      updateAuthVisibility();
      scheduleDraftSave();
    });
    document.getElementById("btn-auth-preset-save").addEventListener("click", function () {
      syncFromForm();
      var name = prompt("预设名称", current.auth.type || "auth");
      if (!name) return;
      state.authPresets = state.authPresets || [];
      state.authPresets.push({
        id: IACStorage.uid("auth"),
        name: name.trim(),
        auth: clone(current.auth)
      });
      persist();
      renderAuthPresets();
    });
    document.getElementById("btn-auth-preset-delete").addEventListener("click", function () {
      var id = els.authPresetSelect.value;
      if (!id) return;
      if (!confirm("删除该认证预设？")) return;
      state.authPresets = (state.authPresets || []).filter(function (p) {
        return p.id !== id;
      });
      persist();
      renderAuthPresets();
    });

    document.getElementById("btn-cookie-add").addEventListener("click", function () {
      state.cookies = state.cookies || [];
      state.cookies.push({ domain: "", name: "", value: "", enabled: true });
      persist();
      renderCookies();
    });
    document.getElementById("btn-cookie-clear").addEventListener("click", function () {
      if (!state.cookies.length) return;
      if (!confirm("清空全部 Cookie？")) return;
      state.cookies = [];
      persist();
      renderCookies();
    });

    els.respSearch.addEventListener("input", renderResponseView);

    document.getElementById("btn-dirty-save").addEventListener("click", function () {
      els.dlgDirty.close();
      var saved = saveCurrentRequest(false);
      if (saved && dirtyResolver) {
        var resolve = dirtyResolver;
        dirtyResolver = null;
        resolve(true);
      } else if (!saved) {
        // wait for save dialog; keep dirty resolver until save succeeds or cancel
        var prev = dirtyResolver;
        dirtyResolver = null;
        var onClose = function () {
          els.dlgSave.removeEventListener("close", onClose);
          if (prev) prev(!isDirty());
        };
        els.dlgSave.addEventListener("close", onClose);
      }
    });
    document.getElementById("btn-dirty-discard").addEventListener("click", function () {
      els.dlgDirty.close();
      if (dirtyResolver) {
        var resolve = dirtyResolver;
        dirtyResolver = null;
        resolve(true);
      }
    });
    document.getElementById("btn-dirty-cancel").addEventListener("click", function () {
      els.dlgDirty.close();
      if (dirtyResolver) {
        var resolve = dirtyResolver;
        dirtyResolver = null;
        resolve(false);
      }
    });

    window.addEventListener("beforeunload", function (e) {
      if (envEditorOpen) flushEnvEditor();
      syncFromForm();
      state.draft = {
        activeRequestId: activeRequestId,
        request: clone(current),
        savedAt: new Date().toISOString()
      };
      IACStorage.save(state);
      if (isDirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    document.addEventListener("keydown", function (e) {
      var meta = e.ctrlKey || e.metaKey;
      if (meta && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        if (!dialogOpen()) createNewConnection();
        return;
      }
      if (dialogOpen()) return;
      if (meta && e.key === "Enter") {
        e.preventDefault();
        sendRequest();
      } else if (meta && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        saveCurrentRequest(false);
      } else if (meta && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        duplicateCurrent();
      } else if (e.altKey && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        cycleEnv();
      }
    });
  }

  function sameRequestContent(a, b) {
    function content(req) {
      var copy = Object.assign({}, req || {});
      var synced = IACRequest.syncQuery(copy.url, copy.params);
      copy.url = synced.url;
      copy.params = synced.params;
      copy.collectionId = null;
      copy.folderId = null;
      return snapshotOf(copy);
    }
    return content(a) === content(b);
  }

  function restoreDraftOrDefault() {
    if (state.draft && state.draft.request) {
      var draftReq = state.draft.request;
      loadIntoForm(draftReq, {
        collectionId: draftReq.collectionId || null,
        folderId: draftReq.folderId || null
      });
      if (state.draft.activeRequestId) activeRequestId = state.draft.activeRequestId;
      var saved = draftReq.id ? IACStorage.findRequest(state.collections, draftReq.id) : null;
      if (saved && sameRequestContent(saved.request, current)) markClean();
      else {
        cleanSnapshot = "";
        updateDirtyUi();
      }
      renderCollections();
      return;
    }
    loadIntoForm(blankRequest());
  }

  function boot() {
    if (!IACStorage.storageAvailable()) {
      setPersistStatus("localStorage 不可用，无法持久化", "err");
    } else {
      setPersistStatus("本地已保存", "");
    }
    els.useProxy.checked = !!state.settings.useProxy;
    els.proxyUrl.value = state.settings.proxyUrl || "http://127.0.0.1:3927";
    els.autoCookies.checked = state.settings.autoApplyCookies !== false;
    renderEnvs();
    renderAuthPresets();
    renderCollections();
    renderHistory();
    renderCookies();
    restoreDraftOrDefault();
    renderResponseView();
  }

  setupTabs();
  bindEvents();
  boot();
})();
