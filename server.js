const childProcess = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const ROOT = __dirname;
const UPLOADS = path.join(ROOT, "uploads");
const WORK = path.join(ROOT, "work");
const OUTPUTS = path.join(ROOT, "outputs");
const PORT = Number(process.env.PORT || 17345);

for (const dir of [UPLOADS, WORK, OUTPUTS]) {
  fs.mkdirSync(dir, { recursive: true });
}

function stamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
}

function safeName(name) {
  return path.basename(name || "chatgpt-export.zip").replace(/[^\w.-]+/g, "_");
}

function shortBaseName(filename) {
  const base = path.basename(filename, path.extname(filename)).replace(/[^\w.-]+/g, "_");
  return (base || "chatgpt-export").slice(0, 24);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}

function serveIndex(res) {
  send(res, 200, `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ChatGPT 数据轻量化工具</title>
  <style>
    :root{color-scheme:light;--bg:#f7f7f4;--ink:#151515;--muted:#666;--line:#d7d4cc;--accent:#16615b;--accent2:#b8422e}
    *{box-sizing:border-box}
    body{margin:0;font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--ink)}
    main{max-width:860px;margin:0 auto;padding:42px 22px}
    h1{font-size:30px;margin:0 0 8px}
    p{color:var(--muted);line-height:1.7;margin:0 0 22px}
    .panel{border:1px solid var(--line);background:#fff;padding:22px;border-radius:8px}
    label{display:block;font-weight:700;margin-bottom:10px}
    input[type=file]{width:100%;padding:14px;border:1px dashed #aaa;background:#fbfbfa;border-radius:6px}
    button{margin-top:16px;border:0;background:var(--accent);color:#fff;padding:11px 16px;border-radius:6px;font:inherit;font-weight:700;cursor:pointer}
    button:disabled{opacity:.55;cursor:wait}
    #log{white-space:pre-wrap;margin-top:18px;padding:14px;background:#111;color:#e9f4ef;border-radius:6px;min-height:120px;line-height:1.5;overflow:auto}
    .result{display:none;margin-top:18px;border-left:4px solid var(--accent);padding:12px 14px;background:#eef7f4}
    .result a{color:var(--accent);font-weight:700}
    .error{border-left-color:var(--accent2);background:#fff0ec}
  </style>
</head>
<body>
  <main>
    <h1>ChatGPT 数据轻量化工具</h1>
    <p>选择 OpenAI/ChatGPT 导出的 zip 压缩包，工具会自动解压并生成一个按会话拆分的轻量浏览目录。</p>
    <section class="panel">
      <form id="form">
        <label for="zip">ChatGPT 数据 zip 压缩包</label>
        <input id="zip" name="zip" type="file" accept=".zip,application/zip" required>
        <button id="run" type="submit">开始生成</button>
      </form>
      <div id="log">等待选择 zip...</div>
      <div id="result" class="result"></div>
    </section>
  </main>
  <script>
    const form = document.getElementById("form");
    const run = document.getElementById("run");
    const log = document.getElementById("log");
    const result = document.getElementById("result");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const file = document.getElementById("zip").files[0];
      if (!file) return;

      run.disabled = true;
      result.style.display = "none";
      result.className = "result";
      log.textContent = "正在上传并处理：" + file.name + "\\n这一步会解压 zip，文件大时请等一会儿...";

      try {
        const data = new FormData();
        data.append("zip", file);
        const response = await fetch("/convert", { method: "POST", body: data });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "生成失败");

        log.textContent = payload.log.join("\\n");
        result.innerHTML = "生成完成：<br><a href=\\"" + payload.indexUrl + "\\" target=\\"_blank\\">打开轻量目录 chat_index.html</a><br><span>" + payload.outputPath + "</span>";
        result.style.display = "block";
      } catch (error) {
        log.textContent += "\\n\\n错误：" + error.message;
        result.textContent = error.message;
        result.className = "result error";
        result.style.display = "block";
      } finally {
        run.disabled = false;
      }
    });
  </script>
</body>
</html>`, "text/html; charset=utf-8");
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) throw new Error("没有找到上传边界，请确认是通过网页选择 zip 上传。");

  const boundary = Buffer.from(`--${match[1] || match[2]}`);
  const firstBoundary = buffer.indexOf(boundary);
  if (firstBoundary < 0) throw new Error("上传内容格式不正确。");

  const headerStart = firstBoundary + boundary.length + 2;
  const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), headerStart);
  if (headerEnd < 0) throw new Error("上传内容缺少文件头。");

  const headers = buffer.slice(headerStart, headerEnd).toString("utf8");
  const filenameMatch = /filename="([^"]*)"/i.exec(headers);
  const filename = filenameMatch ? filenameMatch[1] : "chatgpt-export.zip";
  const dataStart = headerEnd + 4;
  const nextBoundary = buffer.indexOf(Buffer.from(`\r\n--${match[1] || match[2]}`), dataStart);
  if (nextBoundary < 0) throw new Error("上传内容不完整。");

  return { filename, data: buffer.slice(dataStart, nextBoundary) };
}

function collectRequest(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024 * 1024) {
        reject(new Error("zip 超过 1GB，暂时没有接收。"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function runPowerShell(command) {
  return new Promise((resolve, reject) => {
    childProcess.execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
      { windowsHide: true, maxBuffer: 1024 * 1024 * 10 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error((stderr || stdout || error.message).trim()));
          return;
        }
        resolve(stdout.trim());
      },
    );
  });
}

async function expandZip(zipPath, destination) {
  await new Promise((resolve, reject) => {
    childProcess.execFile(
      "tar",
      ["-xf", zipPath, "-C", destination],
      { windowsHide: true, maxBuffer: 1024 * 1024 * 10 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error((stderr || stdout || error.message).trim()));
          return;
        }
        resolve();
      },
    );
  });
}

function findFile(dir, fileName) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === fileName.toLowerCase()) return full;
    if (entry.isDirectory()) {
      const found = findFile(full, fileName);
      if (found) return found;
    }
  }
  return null;
}

function removeWithin(target, parent) {
  const resolvedTarget = path.resolve(target);
  const resolvedParent = path.resolve(parent);
  if (!resolvedTarget.startsWith(resolvedParent + path.sep)) return;
  fs.rmSync(resolvedTarget, { recursive: true, force: true });
}

function contentParts(node) {
  const content = node?.message?.content;
  if (!content) return [];

  if (content.content_type === "text" || content.content_type === "multimodal_text") {
    return (content.parts || []).map((part) => {
      if (typeof part === "string") return part;
      if (part?.text) return `[${part.content_type || "attachment"}] ${part.text}`;
      if (part?.content_type === "image_asset_pointer") return "[image attachment]";
      if (part?.content_type) return `[${part.content_type}]`;
      return "";
    }).filter(Boolean);
  }

  if (content.text) return [content.text];
  return [];
}

function conversationMessages(conversation) {
  const messages = [];
  const seen = new Set();
  let current = conversation.current_node;

  while (current && conversation.mapping?.[current] && !seen.has(current)) {
    seen.add(current);
    const node = conversation.mapping[current];
    const message = node.message;
    if (message) {
      const role = message.author?.role || message.author?.name || "unknown";
      const parts = contentParts(node);
      if (parts.length) messages.push({ id: message.id, role, text: parts.join("\n\n") });
    }
    current = node.parent;
  }

  return messages.reverse();
}

function generateViewer(conversationsPath, outputDir) {
  const conversations = JSON.parse(fs.readFileSync(conversationsPath, "utf8"));
  const splitDir = path.join(outputDir, "chat_split");
  fs.mkdirSync(splitDir, { recursive: true });

  const items = conversations.map((conversation, index) => {
    const title = conversation.title || `Conversation ${index + 1}`;
    const date = conversation.create_time
      ? new Date(conversation.create_time * 1000).toLocaleString("zh-CN")
      : "";
    const messages = conversationMessages(conversation);
    const file = `conv-${String(index + 1).padStart(3, "0")}.html`;

    const body = messages.map((message) => `
      <article class="msg">
        <div class="role">${escapeHtml(message.role)}</div>
        <pre>${escapeHtml(message.text)}</pre>
      </article>`).join("\n");

    fs.writeFileSync(path.join(splitDir, file), `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;margin:24px;line-height:1.55;background:#fafafa;color:#111}
  a{color:#16615b}.top{margin-bottom:20px}
  .msg{border:1px solid #ddd;background:white;padding:14px 16px;margin:12px 0;border-radius:6px}
  .role{font-weight:700;margin-bottom:8px;text-transform:capitalize}
  pre{white-space:pre-wrap;word-break:break-word;margin:0;font:inherit}
</style>
<div class="top">
  <a href="../chat_index.html">返回目录</a>
  <h1>${escapeHtml(title)}</h1>
  <div>${escapeHtml(date)} · ${messages.length} 条消息</div>
</div>
${body}
</html>`, "utf8");

    return { title, date, file, count: messages.length };
  });

  fs.writeFileSync(path.join(outputDir, "chat_index.html"), `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<title>ChatGPT 导出轻量目录</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;margin:24px;background:#fafafa;color:#111}
  h1{margin-bottom:8px}.hint{color:#555;margin-bottom:20px}
  input{width:100%;max-width:760px;padding:10px 12px;margin:8px 0 18px;border:1px solid #bbb;border-radius:6px;font:inherit}
  .item{display:block;border:1px solid #ddd;background:white;padding:12px 14px;margin:8px 0;border-radius:6px;text-decoration:none;color:#111}
  .item:hover{border-color:#777}.meta{color:#666;font-size:13px;margin-top:4px}
</style>
<h1>ChatGPT 导出目录</h1>
<div class="hint">轻量版：每次只打开一个会话，避免原始 chat.html 一次性渲染全部内容卡住。</div>
<input id="q" placeholder="搜索标题">
<div id="list">
${items.map((item) => `  <a class="item" href="chat_split/${item.file}" data-title="${escapeHtml(item.title).toLowerCase()}"><strong>${escapeHtml(item.title)}</strong><div class="meta">${escapeHtml(item.date)} · ${item.count} 条消息</div></a>`).join("\n")}
</div>
<script>
  q.oninput = () => {
    const term = q.value.toLowerCase();
    document.querySelectorAll(".item").forEach((item) => {
      item.style.display = item.dataset.title.includes(term) ? "block" : "none";
    });
  };
</script>
</html>`, "utf8");

  return items.length;
}

async function convert(req, res) {
  const log = [];
  try {
    log.push("正在接收 zip...");
    const body = await collectRequest(req);
    const upload = parseMultipart(body, req.headers["content-type"]);
    const filename = safeName(upload.filename);
    if (!filename.toLowerCase().endsWith(".zip")) throw new Error("请选择 .zip 压缩包。");

    const id = `${shortBaseName(filename)}-${stamp()}`;
    const zipPath = path.join(UPLOADS, `${id}.zip`);
    const extractDir = path.join(WORK, id);
    const outputDir = path.join(OUTPUTS, `${id}-light`);
    fs.mkdirSync(extractDir, { recursive: true });
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(zipPath, upload.data);

    log.push(`已保存上传文件：${zipPath}`);
    log.push("正在解压 zip...");
    await expandZip(zipPath, extractDir);

    const conversationsPath = findFile(extractDir, "conversations.json");
    if (!conversationsPath) throw new Error("压缩包里没有找到 conversations.json，请确认这是 ChatGPT 数据导出包。");

    log.push(`找到 conversations.json：${conversationsPath}`);
    log.push("正在生成轻量 HTML...");
    const count = generateViewer(conversationsPath, outputDir);
    const indexPath = path.join(outputDir, "chat_index.html");
    log.push(`完成：共生成 ${count} 个会话页面。`);
    log.push(`输出目录：${outputDir}`);
    removeWithin(zipPath, UPLOADS);
    removeWithin(extractDir, WORK);
    log.push("已清理临时上传和解压文件。");

    send(res, 200, JSON.stringify({
      ok: true,
      log,
      outputPath: outputDir,
      indexUrl: `/output/${encodeURIComponent(path.basename(outputDir))}/chat_index.html`,
    }), "application/json; charset=utf-8");
  } catch (error) {
    log.push(`失败：${error.message}`);
    send(res, 500, JSON.stringify({ ok: false, error: error.message, log }), "application/json; charset=utf-8");
  }
}

function serveOutput(req, res) {
  const decoded = decodeURIComponent(req.url.replace(/^\/output\//, ""));
  const filePath = path.resolve(OUTPUTS, decoded);
  if (!filePath.startsWith(path.resolve(OUTPUTS))) {
    send(res, 403, "Forbidden");
    return;
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    send(res, 404, "Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const type = ext === ".html" ? "text/html; charset=utf-8" : "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/") {
    serveIndex(res);
    return;
  }
  if (req.method === "POST" && req.url === "/convert") {
    convert(req, res);
    return;
  }
  if (req.method === "GET" && req.url.startsWith("/output/")) {
    serveOutput(req, res);
    return;
  }
  send(res, 404, "Not found");
});

server.listen(PORT, () => {
  const url = `http://127.0.0.1:${PORT}/`;
  console.log(`ChatGPT 数据轻量化工具已启动：${url}`);
  if (process.env.NO_OPEN !== "1") {
    const opener = process.platform === "win32" ? "start" : process.platform === "darwin" ? "open" : "xdg-open";
    childProcess.exec(`${opener} ${url}`);
  }
});
