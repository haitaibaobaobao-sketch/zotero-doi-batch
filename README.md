# DOI 批量导入（Zotero 插件）

粘贴一列 DOI 或论文标题，从 Crossref 批量抓取文献信息，一次建成 Zotero 条目。

作者：小猫Lolita日记 · 主页：https://github.com/haitaibaobaobao-sketch/zotero-doi-batch

## 怎么用

1. 把 DOI 或论文标题列成一列、每行一条，复制
   - DOI 形态：`10.1038/s41586-020-2649-2`
   - 或者 `https://doi.org/...` 链接
   - 或者中文/英文论文标题（按题名在 Crossref 里查）
2. 打开 Zotero → 工具 → **DOI 批量导入…**
3. 弹出预览（剪贴板里读到几条），点「开始导入」
4. 逐条从 Crossref 抓作者、期刊、年份、卷期页码、摘要，建成条目；已存在的 DOI 自动跳过
5. 跑完弹结果：成功几条、跳过几条、失败几条（含原因）

## 配合浏览器扩展

「文献标识查询助手」浏览器扩展（知网 / 万方 / 维普 / Google Scholar / 百度学术）在列表页可以一键把这一页的文献发给本机 Zotero，走的接口是：

- `GET http://127.0.0.1:23119/doi-batch/ping` → `{"ok":true}`
- `POST http://127.0.0.1:23119/doi-batch/import`，body：`{"entries": ["10.xxxx/...", "标题", ...]}` 或纯文本每行一条
- 返回 `{"ok":true,"success":1,"skipped":0,"failed":0,"errors":[],"titles":[...]}`

Zotero 开着、插件装好，接口就在了（Zotero 本地服务器 127.0.0.1:23119）。

## 兼容性

Zotero 7 / 8 / 9 / 10（Windows / Mac / Linux）

## 许可证

MIT
