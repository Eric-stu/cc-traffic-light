# CC 红绿灯

Claude Code 状态指示器 —— 一个悬浮在屏幕上的红绿灯，实时显示 AI 的思考/等待/完成状态。

## 这是什么

使用 Claude Code 时，你盯着终端等待回复，却不知道它在思考还是卡住了。CC 红绿灯通过在桌面悬浮一个红绿灯窗口，让你瞥一眼就知道当前状态：

- **红灯** — AI 正在思考（收到你的提问后自动切换）
- **黄灯** — 等待你的输入（AskUserQuestion 弹窗时）
- **绿灯** — 空闲就绪（处理完成后自动切换）

窗口极小（100×236 像素）、无边框透明、始终置顶、不占任务栏位置。拖到屏幕角落即可无感运行。

## 参考
在此抖音博主项目上修改，增加模型及其余额查询功能等
https://github.com/freed85-xiaozai/Claude-Code-Traffic-Light-Prompt/releases/tag/v1.3.0

## 功能

- 悬浮红绿灯，始终置顶于所有窗口之上
- 自动切换：通过 Claude Code hooks 实时感知状态变化
- 双样式：三灯模式（三个独立灯） / 单灯模式（一个灯切换颜色）
- 深色/浅色主题
- 系统托盘控制菜单，可手动切换灯色、主题、样式
- 周报统计：本周思考次数、回复次数、思考总时长
- 余额显示（支持 DeepSeek API 余额查询）
- 当前模型名称显示
- 窗口位置记忆
- 一键自动配置 Claude Code hooks

## 安装

### 下载预编译版本

从 [Releases](https://github.com/Eric-stu/cc-traffic-light/releases) 页面下载最新的便携包（`CC红绿灯-v1.3.0-portable.zip`），解压后运行 `CC 红绿灯.exe` 即可。

### 从源码构建

```bash
# 克隆仓库
git clone https://github.com/Eric-stu/cc-traffic-light.git
cd cc-traffic-light

# 安装依赖
npm install

# 开发模式
npm run electron:dev

# 构建 Windows 安装包
npm run electron:build:win
```

## 工作原理

```
Claude Code hooks (settings.json)
    │
    ├── UserPromptSubmit  →  写入 "red"    →  state file
    ├── PreToolUse(Ask)   →  写入 "yellow" →  state file
    └── Stop              →  写入 "green"  →  state file
                                    │
                              Electron 主进程
                              (每 300ms 轮询)
                                    │
                              IPC → 渲染进程
                                    │
                              更新红绿灯 UI
```

程序在 `~/.claude/` 下维护一个状态文件 `cc_traffic_light_state`，Claude Code 的 hooks 在对应事件触发时写入该文件。Electron 主进程以 300ms 间隔轮询状态文件，发现变化后通过 IPC 通知渲染进程更新界面。

首次启动时，程序会自动在 Claude Code 的 `settings.json` 中注册所需 hooks。你也可以通过托盘菜单随时重新写入配置。

## 技术栈

- **Electron** — 桌面框架
- **React 18** — UI 渲染
- **Vite** — 前端构建
- **electron-builder** — 打包分发

## License

MIT
