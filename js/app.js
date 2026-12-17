(function () {
  "use strict";

  var state = IACStorage.load();
  var current = blankRequest();

  var els = {
    method: document.getElementById("method"),
    url: document.getElementById("url"),
    btnSend: document.getElementById("btn-send"),
    btnSave: document.getElementById("btn-save"),
    useProxy: document.getElementById("use-proxy"),
    proxyUrl: document.getElementById("proxy-url"),
    envSelect: document.getElementById("env-select"),
    collectionsList: document.getElementById("collections-list"),
    historyList: document.getElementById("history-list"),
    paramsRows: document.getElementById("params-rows"),
    headersRows: document.getElementById("headers-rows"),
    bodyType: document.getElementById("body-type"),
    bodyRaw: document.getElementById("body-raw"),
    bodyForm: document.getElementById("body-form"),
    authType: document.getElementById("auth-type"),
    authToken: document.getElementById("auth-token"),
    authUser: document.getElementById("auth-user"),
    authPass: document.getElementById("auth-pass"),
    authHeaderName: document.getElementById("auth-header-name"),
    authHeaderValue: document.getElementById("auth-header-value"),
    authBearer: document.getElementById("auth-bearer"),
    authBasic: document.getElementById("auth-basic"),
    authCustom: document.getElementById("auth-custom"),
    respMeta: document.getElementById("resp-meta"),
    respBody: document.getElementById("resp-body"),
    respHeaders: document.getElementById("resp-headers"),
    dlgEnv: document.getElementById("dlg-env"),
    dlgSave: document.getElementById("dlg-save"),
    dlgCollection: document.getElementById("dlg-collection"),
    importFile: document.getElementById("import-file")
  };

  function blankRequest() {
    return {
      id: null,
      name: "",
      method: "GET",
      url: "{{baseUrl}}/get",
      params: [{ key: "", value: "", enabled: true }],
      headers: [
        { key: "Accept", value: "application/json", enabled: true },
        { key: "", value: "", enabled: true }
      ],
      auth: { type: "none", token: "", username: "", password: "", headerName: "", headerValue: "" },
      body: { type: "none", raw: "", form: [{ key: "", value: "", enabled: true }] }
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function persist() {
    state.settings.useProxy = !!els.useProxy.checked;
    state.settings.proxyUrl = els.proxyUrl.value.trim() || "http://127.0.0.1:3927";
    IACStorage.save(state);
  }

  function syncFromForm() {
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
  }

  function loadIntoForm(req) {
    current = clone(req);
    if (!current.auth) current.auth = blankRequest().auth;
    if (!current.body) current.body = blankRequest().body;
    if (!current.params || !current.params.length) current.params = blankRequest().params;
    if (!current.headers || !current.headers.length) current.headers = blankRequest().headers;
    if (!current.body.form || !current.body.form.length) current.body.form = blankRequest().body.form;

    els.method.value = current.method || "GET";
    els.url.value = current.url || "";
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
  }

  function renderKv(container, rows) {
    container.innerHTML = "";
    (rows || []).forEach(function (row, idx) {
      container.appendChild(kvRow(row, idx));
    });
  }

  function kvRow(row, idx) {
    var wrap = document.createElement("div");
    wrap.className = "kv-row";
    wrap.dataset.idx = String(idx);

    var enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = row.enabled !== false;
    enabled.title = "启用";

    var key = document.createElement("input");
    key.className = "input";
    key.type = "text";
    key.placeholder = "名称";
    key.value = row.key || "";
    key.spellcheck = false;

    var value = document.createElement("input");
    value.className = "input";
    value.type = "text";
    value.placeholder = "值";
    value.value = row.value || "";
    value.spellcheck = false;

    var del = document.createElement("button");
    del.type = "button";
    del.className = "btn-ghost danger";
    del.textContent = "删";
    del.addEventListener("click", function () {
      wrap.remove();
    });

    wrap.appendChild(enabled);
    wrap.appendChild(key);
    wrap.appendChild(value);
    wrap.appendChild(del);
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

  function renderEnvs() {
    els.envSelect.innerHTML = "";
    state.environments.forEach(function (env) {
      var opt = document.createElement("option");
      opt.value = env.id;
      opt.textContent = env.name;
      if (env.id === state.activeEnvId) opt.selected = true;
      els.envSelect.appendChild(opt);
    });
  }

  function renderCollections() {
    var root = els.collectionsList;
    root.innerHTML = "";
    if (!state.collections.length) {
      root.innerHTML = '<div class="list-empty">暂无集合</div>';
      return;
    }
    state.collections.forEach(function (col) {
      var block = document.createElement("div");
      block.className = "collection-block";

      var title = document.createElement("div");
      title.className = "collection-title";
      title.innerHTML = "<span></span>";
      title.querySelector("span").textContent = col.name;

      var delCol = document.createElement("button");
      delCol.type = "button";
      delCol.className = "btn-ghost danger";
      delCol.textContent = "删";
      delCol.title = "删除集合";
      delCol.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!confirm("删除集合「" + col.name + "」？")) return;
        state.collections = state.collections.filter(function (c) {
          return c.id !== col.id;
        });
        persist();
        renderCollections();
      });
      title.appendChild(delCol);
      block.appendChild(title);

      var list = document.createElement("div");
      list.className = "collection-reqs";
      if (!col.requests || !col.requests.length) {
        list.innerHTML = '<div class="list-empty">空集合</div>';
      } else {
        col.requests.forEach(function (req) {
          list.appendChild(requestListItem(req, function () {
            loadIntoForm(req);
          }, function () {
            col.requests = col.requests.filter(function (r) {
              return r.id !== req.id;
            });
            persist();
            renderCollections();
          }));
        });
      }
      block.appendChild(list);
      root.appendChild(block);
    });
  }

  function requestListItem(req, onOpen, onDelete) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "list-item";
    btn.innerHTML =
      '<div><div class="title"></div><div class="meta"></div></div><div class="method"></div>';
    btn.querySelector(".title").textContent = req.name || req.url || "未命名";
    btn.querySelector(".meta").textContent = req.url || "";
    btn.querySelector(".method").textContent = req.method || "GET";
    btn.addEventListener("click", onOpen);
    btn.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      if (onDelete && confirm("从集合中删除该请求？")) onDelete();
    });
    return btn;
  }

  function renderHistory() {
    var root = els.historyList;
    root.innerHTML = "";
    if (!state.history.length) {
      root.innerHTML = '<div class="list-empty">暂无历史</div>';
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
        if (item.request) loadIntoForm(item.request);
      });
      root.appendChild(btn);
    });
  }

  function showResponse(result) {
    var statusClass = result.error ? "err" : result.ok ? "ok" : result.status >= 400 ? "err" : "warn";
    var warn =
      result.warnings && result.warnings.length
        ? " · 未解析变量: " + result.warnings.join(", ")
        : "";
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
      warn;
    els.respBody.textContent = result.bodyText || "";
    els.respHeaders.textContent = result.headersText || "(无响应头)";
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
        var which = tab.dataset.respTab;
        els.respBody.classList.toggle("hidden", which !== "body");
        els.respHeaders.classList.toggle("hidden", which !== "headers");
      });
    });
  }

  function openEnvDialog() {
    var select = document.getElementById("dlg-env-select");
    select.innerHTML = "";
    state.environments.forEach(function (env) {
      var opt = document.createElement("option");
      opt.value = env.id;
      opt.textContent = env.name;
      if (env.id === state.activeEnvId) opt.selected = true;
      select.appendChild(opt);
    });
    renderEnvVars(select.value);
    els.dlgEnv.showModal();
  }

  function renderEnvVars(envId) {
    var env = state.environments.find(function (e) {
      return e.id === envId;
    });
    var rows = document.getElementById("env-vars-rows");
    rows.innerHTML = "";
    if (!env) return;
    (env.variables || []).forEach(function (v) {
      rows.appendChild(kvRow(v));
    });
    if (!env.variables || !env.variables.length) {
      rows.appendChild(kvRow({ key: "", value: "", enabled: true }));
    }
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
    els.btnSend.disabled = false;
    els.btnSend.textContent = "发送";
  }

  function bindEvents() {
    els.btnSend.addEventListener("click", sendRequest);
    els.url.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        sendRequest();
      }
    });

    els.envSelect.addEventListener("change", function () {
      state.activeEnvId = els.envSelect.value;
      persist();
    });

    els.useProxy.addEventListener("change", persist);
    els.proxyUrl.addEventListener("change", persist);

    els.authType.addEventListener("change", updateAuthVisibility);
    els.bodyType.addEventListener("change", updateBodyVisibility);

    document.querySelectorAll("[data-kv-add]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var which = btn.dataset.kvAdd;
        var container = which === "params" ? els.paramsRows : els.headersRows;
        container.appendChild(kvRow({ key: "", value: "", enabled: true }));
      });
    });

    document.getElementById("btn-format-json").addEventListener("click", function () {
      try {
        els.bodyRaw.value = JSON.stringify(JSON.parse(els.bodyRaw.value), null, 2);
      } catch (err) {
        alert("当前正文不是合法 JSON");
      }
    });

    document.getElementById("btn-env-manage").addEventListener("click", openEnvDialog);
    document.getElementById("btn-env-cancel").addEventListener("click", function () {
      els.dlgEnv.close();
    });
    document.getElementById("dlg-env-select").addEventListener("change", function (e) {
      renderEnvVars(e.target.value);
    });
    document.getElementById("btn-env-var-add").addEventListener("click", function () {
      document.getElementById("env-vars-rows").appendChild(kvRow({ key: "", value: "", enabled: true }));
    });
    document.getElementById("btn-env-new").addEventListener("click", function () {
      var name = prompt("新环境名称", "开发");
      if (!name) return;
      var env = {
        id: IACStorage.uid("env"),
        name: name.trim(),
        variables: [{ key: "baseUrl", value: "", enabled: true }]
      };
      state.environments.push(env);
      state.activeEnvId = env.id;
      persist();
      renderEnvs();
      openEnvDialog();
    });
    document.getElementById("btn-env-delete").addEventListener("click", function () {
      if (state.environments.length <= 1) {
        alert("至少保留一个环境");
        return;
      }
      var id = document.getElementById("dlg-env-select").value;
      if (!confirm("删除当前环境？")) return;
      state.environments = state.environments.filter(function (e) {
        return e.id !== id;
      });
      state.activeEnvId = state.environments[0].id;
      persist();
      renderEnvs();
      openEnvDialog();
    });
    document.getElementById("form-env").addEventListener("submit", function (e) {
      e.preventDefault();
      var id = document.getElementById("dlg-env-select").value;
      var env = state.environments.find(function (x) {
        return x.id === id;
      });
      if (env) {
        env.variables = readKv(document.getElementById("env-vars-rows"));
        state.activeEnvId = id;
        persist();
        renderEnvs();
      }
      els.dlgEnv.close();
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
      state.collections.push({ id: IACStorage.uid("col"), name: name, requests: [] });
      persist();
      renderCollections();
      els.dlgCollection.close();
    });

    els.btnSave.addEventListener("click", function () {
      syncFromForm();
      var select = document.getElementById("save-collection");
      select.innerHTML = "";
      if (!state.collections.length) {
        state.collections.push({ id: IACStorage.uid("col"), name: "我的集合", requests: [] });
      }
      state.collections.forEach(function (col) {
        var opt = document.createElement("option");
        opt.value = col.id;
        opt.textContent = col.name;
        select.appendChild(opt);
      });
      document.getElementById("save-name").value = current.name || current.method + " " + (current.url || "");
      els.dlgSave.showModal();
    });
    document.getElementById("btn-save-cancel").addEventListener("click", function () {
      els.dlgSave.close();
    });
    document.getElementById("form-save").addEventListener("submit", function (e) {
      e.preventDefault();
      syncFromForm();
      var name = document.getElementById("save-name").value.trim();
      var colId = document.getElementById("save-collection").value;
      var col = state.collections.find(function (c) {
        return c.id === colId;
      });
      if (!col) return;
      var saved = clone(current);
      saved.id = current.id || IACStorage.uid("req");
      saved.name = name;
      var idx = (col.requests || []).findIndex(function (r) {
        return r.id === saved.id;
      });
      if (idx >= 0) col.requests[idx] = saved;
      else {
        col.requests = col.requests || [];
        col.requests.push(saved);
      }
      current.id = saved.id;
      current.name = saved.name;
      persist();
      renderCollections();
      els.dlgSave.close();
    });

    document.getElementById("btn-history-clear").addEventListener("click", function () {
      if (!state.history.length) return;
      if (!confirm("清空全部历史？")) return;
      state.history = [];
      persist();
      renderHistory();
    });

    document.getElementById("btn-export").addEventListener("click", function () {
      syncFromForm();
      persist();
      var blob = new Blob([IACStorage.exportJson(state)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "intranet-api-client-export.json";
      a.click();
      URL.revokeObjectURL(a.href);
    });

    document.getElementById("btn-import").addEventListener("click", function () {
      els.importFile.click();
    });
    els.importFile.addEventListener("change", function () {
      var file = els.importFile.files && els.importFile.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          state = IACStorage.importJson(String(reader.result || ""), state);
          persist();
          boot();
          alert("导入成功");
        } catch (err) {
          alert("导入失败：" + (err.message || err));
        }
      };
      reader.readAsText(file, "utf-8");
      els.importFile.value = "";
    });
  }

  function boot() {
    els.useProxy.checked = !!state.settings.useProxy;
    els.proxyUrl.value = state.settings.proxyUrl || "http://127.0.0.1:3927";
    renderEnvs();
    renderCollections();
    renderHistory();
    loadIntoForm(current.url ? current : blankRequest());
  }

  setupTabs();
  bindEvents();
  boot();
})();
