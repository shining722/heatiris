# HeatIris — Desktop App (Tauri 2)

独立桌面客户端壳：**不是浏览器书签、不是 Electron、不是商业宿主产品**。  
Rust 原生窗口 + WebView，复用现有 `opensource/heatiris/client/*`（含 three.js 图谱），本地 Node 进程跑 `heatiris serve`。

窗口标题：**HeatIris**

---

## Why Tauri（不是 Electron / Qt）

| 选项 | 结论 |
|------|------|
| **Electron** | 商业宿主产品已是 Electron；HeatIris 再叠一层 Chromium = 体积大、进程重、品牌边界糊。否决。 |
| **Qt 全量重写** | 真正独立，但要把 `client/` HTML + three.js 图谱重做成 Qt Widgets/QML，成本高、与现有 UI 分叉。不作为 v0。 |
| **Tauri 2（推荐）** | 同样是**可安装的独立原生客户端**（Win `.msi`/`.exe`，系统 WebView2）；壳轻；**直接复用** `client/graph.html` + `index.html`；与商业宿主 Electron **进程/安装包分离**。 |

产品决策对齐：用户要「轻客户端也应该是独立客户端；不用 Electron；可用 Qt 之类」→ Tauri 满足「独立 + 非 Electron」，比 Qt 重写更贴现有资产。

---

## Architecture

```text
┌─────────────────────────────────────────────┐
│  HeatIris.exe (Tauri / WebView2)            │
│  title: HeatIris                            │
│  menu: 图谱工作台 | 配置                    │
│         │ navigate                          │
│         ▼                                   │
│  http://127.0.0.1:7788/graph.html  (main)   │
│  http://127.0.0.1:7788/index.html  (config) │
└──────────────────┬──────────────────────────┘
                   │ spawn on start / kill on exit
                   ▼
         node …/heatiris.mjs serve
         --port 7788 --data-dir <appData>
                   │
                   ▼
         API + static client/ (same origin)
```

### Preferred path: Node sidecar (`heatiris serve`)

- **做了什么**：壳只负责窗口/菜单/生命周期；业务与静态 UI 仍由 CLI `serve` 提供（与浏览器打开同一套页面）。
- **优点**：同源 API、零 CORS、与 `pnpm heatiris -- serve` 行为一致、开发调试简单。
- **代价**：运行机需要 **Node ≥ 20**（开发期；正式打包可再嵌 Node 或编译 sidecar）。

### Alternative: asset protocol + API-only sidecar

- Tauri `frontendDist` / asset 协议直接挂 `../client`，另起 Node 只服务 `/api/*`。
- **优点**：静态资源不经 Node。  
- **缺点**：页面 origin ≠ API origin → CORS / 绝对 URL 改造；与现有 client 假设「同域」冲突。  
- **结论**：v0 **不采用**；文档保留作后续优化项。

默认端口 **7788**（可用环境变量 `HEATIRIS_PORT` 覆盖）。

---

## Prerequisites (Windows 优先)

1. **Node.js ≥ 20** + pnpm（跑 `heatiris serve`）
2. **Rust toolchain**（`rustc` + `cargo`）— [rustup](https://rustup.rs/)  
   ```powershell
   winget install Rustlang.Rustup
   # 必须新开终端，或手动：
   $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
   rustc --version
   cargo --version
   ```
   `scripts/run-tauri.mjs` 会自动把 `%USERPROFILE%\.cargo\bin` 拼进 PATH（不必每次手写）。
3. **WebView2** Runtime（Win10/11 通常已有）
4. **Visual Studio 2022 Build Tools + C++**（`link.exe`）— 缺了会出现 `linker link.exe not found`  
   ```powershell
   winget install --id Microsoft.VisualStudio.2022.BuildTools -e `
     --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
   # 装完后重启终端再 pnpm hi:app
   ```

### Run from heatiris workspace

```powershell
cd heatiris
pnpm install
# Dev (MSVC env — recommended on Windows):
.\app\scripts\hi-app-msvc.cmd
```

若 `7788` 被占用，客户端会自动尝试 `7789+`；也可先结束旧 `node` serve。

## Build

```powershell
# Installer (NSIS) — needs network to fetch NSIS tools; use MSVC wrapper:
.\app\scripts\hi-build-msvc.cmd

# Or portable .exe only (no NSIS download):
cd app
pnpm run tauri:build:exe
# Output: src-tauri\target\release\heatiris-app.exe
```

`beforeBuildCommand` must be `node ./scripts/sync-dist-ui.mjs` (under `app/`, not `../scripts`).

---

## Run

```powershell
cd heatiris
pnpm install

# 确保 CLI 可跑（同仓库）
pnpm heatiris -- help

cd app
pnpm install
pnpm hi:app
# 等价：
# pnpm tauri:dev
```

从 HeatIris 根也可：

```powershell
cd heatiris
pnpm hi:app
```

启动后：

1. 壳显示 boot 闪屏 → 拉起 `node …/heatiris.mjs serve`
2. 探测 `127.0.0.1:7788` 就绪
3. 主视图跳到 **`/graph.html`**
4. 菜单 **配置** → `/index.html`；**图谱工作台** → `/graph.html`

### Env overrides

| Variable | Meaning |
|----------|---------|
| `HEATIRIS_CLI` | 绝对路径到 `heatiris.mjs` |
| `HEATIRIS_DATA_DIR` | 数据目录（默认 Tauri app data） |
| `HEATIRIS_PORT` | 端口（默认 `7788`） |
| `HEATIRIS_NODE` | Node 可执行文件（默认 `node`） |

### Build installer

```powershell
cd opensource/heatiris/app
pnpm tauri:build
# 产物：src-tauri/target/release/bundle/…
```

---

## Layout

```text
app/
├── package.json          # hi:app | tauri:dev | tauri:build
├── README.md
├── index.html            # boot splash (source)
├── src/boot.js
├── dist-ui/              # Tauri frontendDist（闪屏）
├── scripts/
│   ├── dev-check.mjs     # cargo/cli 预检
│   ├── resolve-cli.mjs
│   └── sync-dist-ui.mjs
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json   # productName HeatIris, title HeatIris
    ├── capabilities/
    ├── icons/
    └── src/lib.rs        # spawn serve + menu + navigate
```

---

## Product feel checklist

- [x] 独立窗口标题与安装包名 **HeatIris**
- [x] 启动即本地服务，不依赖用户先开浏览器
- [x] 主表面 = 图谱；配置为二级导航
- [x] 退出杀子进程，避免端口残留
- [ ] 正式发行：内嵌 Node / 预编译 CLI sidecar（后续里程碑）
- [ ] 替换占位 icon（可用 `pnpm tauri icon path/to/mark.png`）

设计说明见 monorepo：[`docs/design/2607310200-HeatIris独立桌面客户端Tauri方案.md`](../../../docs/design/2607310200-HeatIris独立桌面客户端Tauri方案.md)
