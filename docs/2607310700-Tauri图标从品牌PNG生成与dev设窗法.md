# 方法论：Tauri 图标从品牌 PNG 生成 + dev 设窗

## 问题模式

桌面壳任务栏空白，但产品已有高清 mark PNG。常见坑：

1. `icons/` 里是 stub（百字节级）却被 `bundle.icon` 引用
2. 只改 PNG、未写多尺寸 ICO → Windows 任务栏仍空
3. 只依赖 bundle：`tauri dev` 不刷新窗体图标

## 做法

1. **单一真源**：品牌 mark PNG（方图优先）
2. **工具链**：本机 Pillow / magick / System.Drawing 生成  
   - `32x32.png`、`128x128.png`、`icon.png`(512)  
   - `icon.ico` 含 16/32/48/256
3. **runtime 设窗**：setup 里 `Window::set_icon(Image::from_path|from_bytes)`；Cargo 开 `image-ico` / `image-png`
4. **Web favicon**：`<link rel="icon">` 指向同源 mark，与原生图标分离
5. **验证**：dev 重跑 + 任务栏肉眼确认；release 再跑 `tauri:build:exe`

## 不要做

- 把整张 1MB mark 直接当 `icon.ico`
- 只改 `dist-ui` 不改 `src-tauri/icons`
- 假设改图标后无需重编译
