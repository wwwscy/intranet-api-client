# 内网 API 客户端

面向 UOS / 内网 Chrome 的轻量 Postman 替代：免安装、可拷贝文件夹使用，数据保存在浏览器 `localStorage`。

## 如何打开（推荐顺序）

### 1. 直接用 Chrome 打开（`file://`）

1. 将整个 `intranet-api-client` 文件夹拷到本机任意用户目录（如桌面）。
2. 用 Chrome 打开其中的 `index.html`（右键 → 打开方式 → Chrome，或拖进浏览器）。
3. 无需 root、无需安装。

> 若个别内网策略限制 `file://` 读本地 JS/CSS，改用下面的本地静态服务。

### 2. 用户态静态服务（无需 root）

在文件夹内执行其一：

```bash
# Python（多数 UOS 自带）
python3 -m http.server 8765 --bind 127.0.0.1

# 或 Node
npx --yes serve -l 8765
```

然后用 Chrome 访问：`http://127.0.0.1:8765`

## 什么时候用本地代理

浏览器直连其他域名的 API 时，若目标未返回 CORS 头，会报跨域 / Failed to fetch。此时：

1. 启动用户态代理（二选一，**无需 root**）：

```bash
# Node
node proxy/server.js

# 或 Python
python3 proxy/server.py
```

默认监听：`http://127.0.0.1:3927`

2. 在页面勾选「经本地代理」，代理地址保持 `http://127.0.0.1:3927`。
3. 再点「发送」。请求会先到本机代理，由代理转发到真实接口。

可改端口：`PORT=4000 node proxy/server.js`

## 功能摘要

- 方法 / URL、查询参数、请求头、正文（JSON / 文本 / 表单）
- Bearer / Basic / 自定义 Header 认证
- 环境变量：在 URL、Header、Body 中写 `{{变量名}}`
- 集合收藏、请求历史
- 响应：状态码、耗时、响应头、JSON 美化
- 左下角 **导出 / 导入** JSON，便于备份或同事间共享

## 导出 / 导入

1. **导出**：点击「导出」，得到 `intranet-api-client-export.json`（含环境、集合、历史、代理设置）。
2. **导入**：点击「导入」，选择上述 JSON；会合并/覆盖到当前浏览器存储。
3. 数据也始终保存在本机 Chrome 的 `localStorage`（键名 `intranet-api-client:v1`）。清除站点数据会丢失，请先导出备份。

## 目录结构

```
intranet-api-client/
  index.html          # 主界面
  css/app.css
  js/                 # 前端逻辑（无构建步骤）
  proxy/server.js     # Node 代理
  proxy/server.py     # Python 代理
  README.md
```

## 说明与限制

- 代理仅绑定本机回环地址，请勿对公网暴露。
- `file://` 下直连部分 HTTPS 站点通常可用；跨域受限时请开代理。
- 本工具不替代正式 API 网关；仅供内网联调。
