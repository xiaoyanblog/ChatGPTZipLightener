# ChatGPTZipLightener

一个本地运行的小工具，用来把 ChatGPT 官方数据导出的 `.zip` 压缩包转换成更容易打开的轻量 HTML 浏览目录。

ChatGPT 官方导出的 `chat.html` 会把所有会话一次性塞进一个页面里。如果聊天记录比较多，浏览器可能会卡住、白屏，或者很久打不开。本工具会把导出数据按会话拆分成多个小 HTML 页面，并生成一个可搜索的目录页。

## 特点

- 本地运行，不需要上传你的聊天记录到第三方服务器
- 直接选择 ChatGPT 官方邮件里的导出 `.zip`
- 自动解压并读取 `conversations.json`
- 自动生成轻量版 `chat_index.html`
- 每个会话单独一个页面，浏览器打开更快
- 自动把生成结果放到 `outputs` 文件夹
- 运行过程产生的上传、解压、输出目录默认不会被 Git 跟踪

## 使用前准备

你需要先安装 Node.js。

下载地址：

https://nodejs.org/

安装完成后，打开命令行输入下面命令，如果能看到版本号就说明安装好了：

```powershell
node --version
```

## 使用方法

1. 下载或克隆本项目。
2. 进入项目文件夹。
3. 双击 `start.bat`。
4. 浏览器会自动打开 `http://127.0.0.1:17345/`。
5. 在网页里选择 ChatGPT 官方导出的 `.zip` 压缩包。
6. 点击“开始生成”。
7. 生成完成后，页面会显示结果目录和入口链接。
8. 打开结果文件夹里的 `chat_index.html` 浏览聊天记录。

生成结果默认放在：

```text
outputs/
```

每次转换会创建一个新的结果文件夹，例如：

```text
outputs/chatgpt-export-20260525-211000-light/
```

里面主要有：

```text
chat_index.html
chat_split/
```

其中 `chat_index.html` 是入口目录页，`chat_split/` 里是拆分后的每个会话页面。

## 数据隐私

这个工具只在你的电脑本地运行。你选择的 zip 会被保存到本机临时目录用于处理，生成成功后工具会清理临时上传文件和解压目录。

请不要把以下文件夹提交到 GitHub：

```text
outputs/
uploads/
work/
```

项目已经在 `.gitignore` 里排除了它们。

## 常见问题

### 为什么官方 `chat.html` 打不开？

因为官方导出的 `chat.html` 通常会把所有会话数据一次性写进一个很大的脚本里，然后浏览器打开时一次性解析和渲染。如果记录较多，浏览器就可能卡住或白屏。

### 为什么不是直接打开 `conversations.json`？

`conversations.json` 是原始结构化数据，不适合直接阅读。本工具会把它转换成可阅读、可搜索、按会话拆分的 HTML 页面。

### 这个工具会上传我的数据吗？

不会。网页服务只监听本机地址 `127.0.0.1`，用于让浏览器和本机 Node.js 程序通信。数据处理都在本机完成。

### 提示找不到 `conversations.json` 怎么办？

请确认选择的是 ChatGPT 官方数据导出的原始 `.zip` 文件，不是你自己重新压缩的其它文件。如果仍然报错，可以先手动打开 zip 看看里面是否有 `conversations.json`。

## 手动启动

如果你不想双击 `start.bat`，也可以在项目目录里运行：

```powershell
node server.js
```

如果 17345 端口被占用，可以指定其它端口：

```powershell
$env:PORT="17346"
node server.js
```

## 目录说明

```text
server.js    本地网页服务和转换逻辑
start.bat    Windows 双击启动脚本
README.md    使用说明
.gitignore   排除私有数据和运行产物
```
