# 内网 API 客户端

面向 UOS / 内网 Chrome 的轻量 Postman 替代：免安装、可拷贝文件夹使用，数据持久保存在浏览器 `localStorage`，刷新或重新打开不会丢集合 / 环境 / 历史。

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
- Bearer / Basic / 自定义 Header 认证，支持**认证预设**复用
- 环境变量：在 URL、Header、Body 中写 `{{变量名}}`，界面高亮已定义 / 未定义变量
- 集合支持**文件夹**组织；可复制请求、脏状态提示、草稿自动落盘
- Cookie 表（可手动维护；经本地代理时自动收录 `Set-Cookie`）
- 轻量脚本：前置 `set 变量=值`；测试 `status == 200` / `body contains "..."` / `json path == value`
- 响应：美化 / 原始 / 响应头 / 测试 分页，支持搜索高亮
- 历史记录、环境快速切换（`Alt+E`）
- 左下角 **导出 / 导入 / 数据**：备份、替换导入、合并导入、清空

## 数据持久化（重要）

- 自动写入本机 Chrome `localStorage`，键名：`intranet-api-client:v1`
- **集合、环境、历史、认证预设、Cookie、当前编辑草稿**都会在刷新后恢复
- 编辑过程约 350ms 防抖写入草稿，关闭页面前也会再存一次
- 切换请求时若有未保存修改，会弹出提示；浏览器关闭/刷新时也会拦截提醒
- 清除站点数据会丢失本地内容，请先到「数据」里导出备份

### 导出 / 导入 / 清空

1. **导出**：侧栏「导出」或「数据 → 立即导出备份」，得到 `intranet-api-client-export.json`
2. **导入替换**：覆盖当前全部数据
3. **导入合并**：按 id 合并环境 / 集合 / 预设，历史去重后保留较新记录
4. **清空全部本地数据**：恢复默认示例（不可撤销，请先导出）

## 快捷键

| 快捷键 | 作用 |
|--------|------|
| `Ctrl`/`⌘` + `Enter` | 发送请求 |
| `Ctrl`/`⌘` + `S` | 保存（已归属集合则直接覆盖；否则打开保存对话框） |
| `Ctrl`/`⌘` + `D` | 复制当前请求为新草稿 |
| `Alt` + `E` | 循环切换环境 |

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
- 脚本为轻量行命令，不是完整 Postman / JS 沙箱。
- Cookie 自动捕获主要依赖本地代理可见的响应头；浏览器直连时常无法读取 `Set-Cookie`。
- 本工具不替代正式 API 网关；仅供内网联调。
