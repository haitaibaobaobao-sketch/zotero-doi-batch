// DOI 批量导入 v1.0.0
// 粘贴一列 DOI / 论文标题 → 从 Crossref 抓文献信息 → 批量建成 Zotero 条目
// 同时给「文献标识查询助手」浏览器扩展开本地接口：/doi-batch/ping、/doi-batch/import
// 作者：小猫Lolita日记
var ZoteroDoiBatch = {
	id: null,
	version: null,
	rootURI: null,
	initialized: false,
	addedIDs: ["zotero-doibatch-menuitem", "zotero-doibatch-sep"],
	endpointPaths: ["/doi-batch/ping", "/doi-batch/import"],

	init({ id, version, rootURI }) {
		if (this.initialized) return;
		this.id = id;
		this.version = version;
		this.rootURI = rootURI;
		this.initialized = true;
		this.registerEndpoints();
	},

	log(msg) {
		Zotero.debug("DOI 批量导入: " + msg);
	},

	addToAllWindows() {
		for (let win of Zotero.getMainWindows()) {
			if (!win.ZoteroPane) continue;
			this.addToWindow(win);
		}
	},

	addToWindow(window) {
		let doc = window.document;
		if (doc.getElementById("zotero-doibatch-menuitem")) return;
		let popup = doc.getElementById("menu_ToolsPopup");
		if (!popup) return;
		try {
			let sep = doc.createXULElement("menuseparator");
			sep.id = "zotero-doibatch-sep";
			let item = doc.createXULElement("menuitem");
			item.id = "zotero-doibatch-menuitem";
			item.setAttribute("label", "DOI 批量导入…");
			item.addEventListener("command", () => {
				ZoteroDoiBatch.run(window);
			});
			popup.appendChild(sep);
			popup.appendChild(item);
		}
		catch (e) {
			this.log("addToWindow error " + e);
		}
	},

	removeFromWindow(window) {
		let doc = window.document;
		for (let id of this.addedIDs) {
			try {
				let el = doc.getElementById(id);
				if (el) el.remove();
			}
			catch (e) {}
		}
	},

	removeFromAllWindows() {
		for (let win of Zotero.getMainWindows()) {
			if (!win.ZoteroPane) continue;
			this.removeFromWindow(win);
		}
	},

	// ===== 本地接口（给浏览器扩展用）=====
	_jsonHeaders() {
		return {
			"Content-Type": "application/json; charset=utf-8",
			"Access-Control-Allow-Origin": "*",
		};
	},

	registerEndpoints() {
		let self = this;
		let E = Zotero.Server.Endpoints;

		E["/doi-batch/ping"] = function () {};
		E["/doi-batch/ping"].prototype = {
			supportedMethods: ["GET"],
			allowRequestsFromUnsafeWebContent: true,
			init: async function (request) {
				return [200, self._jsonHeaders(), JSON.stringify({ ok: true, name: "DOI 批量导入", version: self.version })];
			},
		};

		E["/doi-batch/import"] = function () {};
		E["/doi-batch/import"].prototype = {
			supportedMethods: ["POST"],
			supportedDataTypes: ["application/json", "text/plain"],
			allowRequestsFromUnsafeWebContent: true,
			init: async function (request) {
				let hdr = self._jsonHeaders();
				try {
					let data = request.data;
					if (typeof data === "string") {
						try { data = JSON.parse(data); }
						catch (e) { data = { entries: data.split(/\r?\n/) }; }
					}
					let entries = [];
					if (Array.isArray(data)) entries = data;
					else if (data && Array.isArray(data.entries)) entries = data.entries;
					else if (data && Array.isArray(data.dois)) entries = data.dois;
					entries = entries.map(s => String(s == null ? "" : s).trim()).filter(Boolean);
					if (!entries.length) {
						return [400, hdr, JSON.stringify({ ok: false, error: "没有条目" })];
					}
					let res = await self.importEntries(entries, { silent: true });
					return [200, hdr, JSON.stringify(Object.assign({ ok: true }, res))];
				}
				catch (e) {
					self.log("import endpoint error " + e);
					return [500, hdr, JSON.stringify({ ok: false, error: String(e) })];
				}
			},
		};
	},

	unregisterEndpoints() {
		for (let p of this.endpointPaths) {
			try { delete Zotero.Server.Endpoints[p]; }
			catch (e) {}
		}
	},

	// ===== 剪贴板 / 文本 =====
	_readClipboard() {
		try {
			if (Zotero.Utilities && Zotero.Utilities.Internal && Zotero.Utilities.Internal.getClipboard) {
				let s = Zotero.Utilities.Internal.getClipboard("text/plain");
				if (s === null || s === undefined) s = Zotero.Utilities.Internal.getClipboard("text/unicode");
				if (s) return s;
			}
		}
		catch (e) { this.log("clipboard err " + e); }
		return "";
	},

	_parseEntries(text) {
		if (!text) return [];
		return String(text)
			.split(/\r?\n/)
			.map(s => s.trim())
			.map(s => s.replace(/^\s*\d+\s*[.、)]\s*/, "").trim())
			.filter(s => s && s.length > 3);
	},

	_extractDoi(raw) {
		let s = String(raw || "").trim();
		let m = s.match(/10\.\d{4,9}\/[-._;()\/:A-Za-z0-9]+/i);
		if (m) return m[0].replace(/[).,;]+$/, "");
		return null;
	},

	_stripTags(s) {
		if (!s) return "";
		return String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
	},

	_dateFrom(msg) {
		let cands = [msg.issued, msg["published-print"], msg["published-online"], msg.published, msg.created];
		for (let c of cands) {
			let dp = c && c["date-parts"] && c["date-parts"][0];
			if (dp && dp[0]) {
				let y = dp[0];
				let m = dp[1];
				let d = dp[2];
				if (m && d) return String(y) + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
				if (m) return String(y) + "-" + String(m).padStart(2, "0");
				return String(y);
			}
		}
		return "";
	},

	_trySet(item, field, value) {
		if (value === undefined || value === null || value === "") return;
		try { item.setField(field, value); }
		catch (e) {}
	},

	_zType(crossrefType) {
		switch (crossrefType) {
			case "journal-article": return "journalArticle";
			case "book":
			case "monograph":
			case "edited-book":
			case "reference-book": return "book";
			case "book-chapter":
			case "book-part": return "bookSection";
			case "proceedings-article": return "conferencePaper";
			case "posted-content": return "preprint";
			case "dissertation": return "thesis";
			case "report": return "report";
			case "dataset": return "dataset";
			default: return "document";
		}
	},

	async _crossref(url) {
		let xhr;
		try {
			xhr = await Zotero.HTTP.request("GET", url, {
				headers: { "Accept": "application/json" },
				timeout: 30000,
			});
		}
		catch (e) {
			throw new Error("Crossref 请求失败（" + (e && e.message ? e.message : e) + "）");
		}
		try { return JSON.parse(xhr.responseText); }
		catch (e) { throw new Error("Crossref 返回解析失败"); }
	},

	async _lookup(raw) {
		let doi = this._extractDoi(raw);
		if (doi) {
			let j = await this._crossref("https://api.crossref.org/works/" + encodeURIComponent(doi));
			if (j && j.message && j.message.DOI) return j.message;
			throw new Error("Crossref 没查到这条 DOI");
		}
		// 不是 DOI：当标题，按题名查
		let q = raw.replace(/\s+/g, " ").trim();
		if (q.length < 4) return null;
		let j = await this._crossref("https://api.crossref.org/works?query.bibliographic=" + encodeURIComponent(q) + "&rows=1");
		let items = j && j.message && j.message.items;
		if (items && items.length) return items[0];
		throw new Error("Crossref 没查到这篇");
	},

	async _exists(doi) {
		try {
			let s = new Zotero.Search();
			s.libraryID = Zotero.Libraries.userLibraryID;
			s.addCondition("DOI", "is", doi);
			let ids = await s.search();
			return ids.length > 0;
		}
		catch (e) {
			return false;
		}
	},

	async _createItem(msg) {
		let ztype = this._zType(msg.type);
		let item = new Zotero.Item(ztype);
		item.libraryID = Zotero.Libraries.userLibraryID;

		let title = msg.title && msg.title[0] ? this._stripTags(msg.title[0]) : "";
		let cont = msg["container-title"] && msg["container-title"][0] ? this._stripTags(msg["container-title"][0]) : "";
		let short = msg["short-container-title"] && msg["short-container-title"][0] ? this._stripTags(msg["short-container-title"][0]) : "";

		this._trySet(item, "title", title);
		this._trySet(item, "shortTitle", short);
		this._trySet(item, "date", this._dateFrom(msg));
		this._trySet(item, "DOI", msg.DOI);
		this._trySet(item, "url", msg.URL || (msg.DOI ? "https://doi.org/" + msg.DOI : ""));
		this._trySet(item, "abstractNote", this._stripTags(msg.abstract || ""));
		this._trySet(item, "language", msg.language);

		if (ztype === "journalArticle") {
			this._trySet(item, "publicationTitle", cont);
			this._trySet(item, "journalAbbreviation", short);
			this._trySet(item, "volume", msg.volume);
			this._trySet(item, "issue", msg.issue);
			this._trySet(item, "pages", msg.page);
			this._trySet(item, "ISSN", (msg.ISSN || []).join(", "));
		}
		else if (ztype === "bookSection") {
			this._trySet(item, "bookTitle", cont);
			this._trySet(item, "publisher", msg.publisher);
			this._trySet(item, "place", msg["publisher-location"]);
			this._trySet(item, "ISBN", (msg.ISBN || []).join(", "));
			this._trySet(item, "pages", msg.page);
		}
		else if (ztype === "conferencePaper") {
			this._trySet(item, "proceedingsTitle", cont);
			this._trySet(item, "conferenceName", msg["event"] && msg["event"].name ? msg["event"].name : "");
			this._trySet(item, "publisher", msg.publisher);
			this._trySet(item, "place", msg["publisher-location"]);
			this._trySet(item, "ISBN", (msg.ISBN || []).join(", "));
			this._trySet(item, "pages", msg.page);
		}
		else if (ztype === "book") {
			this._trySet(item, "publisher", msg.publisher);
			this._trySet(item, "place", msg["publisher-location"]);
			this._trySet(item, "ISBN", (msg.ISBN || []).join(", "));
			this._trySet(item, "edition", msg["edition-number"]);
		}
		else if (ztype === "thesis") {
			this._trySet(item, "university", msg.publisher);
			this._trySet(item, "thesisType", msg["degree"] ? String(msg["degree"]).toUpperCase() : "");
		}
		else if (ztype === "report") {
			this._trySet(item, "institution", msg.publisher);
			this._trySet(item, "reportNumber", msg["report-number"]);
			this._trySet(item, "reportType", msg["report-series-title"] && msg["report-series-title"][0] ? msg["report-series-title"][0] : "");
		}
		else if (ztype === "preprint") {
			this._trySet(item, "repository", msg.publisher || "");
			this._trySet(item, "archiveID", msg.DOI || "");
		}
		else {
			this._trySet(item, "publisher", msg.publisher);
		}

		let creators = [];
		for (let a of (msg.author || [])) {
			if (a.family || a.given) creators.push({ lastName: a.family || "", firstName: a.given || "", creatorType: "author" });
			else if (a.name) creators.push({ lastName: a.name, firstName: "", creatorType: "author" });
		}
		for (let e of (msg.editor || [])) {
			if (e.family || e.given) creators.push({ lastName: e.family || "", firstName: e.given || "", creatorType: "editor" });
			else if (e.name) creators.push({ lastName: e.name, firstName: "", creatorType: "editor" });
		}
		if (creators.length) item.setCreators(creators);

		await item.saveTx();
		return item;
	},

	// ===== 批量导入主流程 =====
	async importEntries(entries, opts = {}) {
		let result = { success: 0, skipped: 0, failed: 0, errors: [], titles: [] };
		let total = entries.length;
		let pw = null;
		try {
			pw = new Zotero.ProgressWindow({ closeOnClick: true });
			pw.changeHeadline("DOI 批量导入");
			pw.show();
		}
		catch (e) { pw = null; }

		for (let i = 0; i < total; i++) {
			let raw = String(entries[i] || "").trim();
			if (!raw) continue;
			let label = raw.length > 56 ? raw.slice(0, 56) + "…" : raw;
			let line = null;
			try { if (pw) line = new pw.ItemProgress("journalArticle", label); }
			catch (e) { line = null; }

			try {
				let msg = await this._lookup(raw);
				if (!msg) throw new Error("Crossref 没找到");
				let doi = msg.DOI ? String(msg.DOI).toLowerCase() : "";
				if (doi && await this._exists(doi)) {
					result.skipped++;
					if (line) { try { line.setProgress(100); line.setText(label + "（已存在，跳过）"); } catch (e) {} }
					continue;
				}
				await this._createItem(msg);
				result.success++;
				let t = msg.title && msg.title[0] ? this._stripTags(msg.title[0]) : raw;
				result.titles.push(t.slice(0, 80));
				if (line) { try { line.setProgress(100); } catch (e) {} }
			}
			catch (err) {
				result.failed++;
				result.errors.push(label + "：" + (err && err.message ? err.message : err));
				if (line) { try { line.setError(); } catch (e) {} }
			}
			try { if (pw) pw.changeHeadline("DOI 批量导入 " + (i + 1) + " / " + total); }
			catch (e) {}
		}

		try { if (pw) pw.startCloseTimer(6000); }
		catch (e) {}
		this.log("import done: " + JSON.stringify({ success: result.success, skipped: result.skipped, failed: result.failed }));
		return result;
	},

	// ===== 菜单入口 =====
	async run(window) {
		try {
			let text = this._readClipboard();
			let entries = this._parseEntries(text);
			if (!entries.length) {
				Services.prompt.alert(window, "DOI 批量导入",
					"剪贴板里没读到文字。\n\n先把 DOI 或论文标题列表复制一下（每行一条），再点这里。");
				return;
			}
			let preview = entries.slice(0, 6).map((s, i) => (i + 1) + ". " + (s.length > 70 ? s.slice(0, 70) + "…" : s)).join("\n");
			let msg = "剪贴板里读到 " + entries.length + " 条：\n\n" + preview + (entries.length > 6 ? "\n… 等" : "") + "\n\n开始从 Crossref 抓取并导入 Zotero？";
			let P = Services.prompt;
			let flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_1 * P.BUTTON_TITLE_IS_STRING;
			let r = P.confirmEx(window, "DOI 批量导入", msg, flags, "开始导入", "取消", null, null, {});
			if (r !== 0) return;

			let res = await this.importEntries(entries, {});
			let lines = ["导入完成：成功 " + res.success + " 条" + (res.skipped ? "，已存在跳过 " + res.skipped + " 条" : "") + (res.failed ? "，失败 " + res.failed + " 条" : "")];
			if (res.errors.length) {
				lines.push("");
				lines.push("没导进去的：");
				for (let e of res.errors.slice(0, 15)) lines.push("· " + e);
				if (res.errors.length > 15) lines.push("… 还有 " + (res.errors.length - 15) + " 条");
			}
			Services.prompt.alert(window, "DOI 批量导入", lines.join("\n"));
		}
		catch (e) {
			this.log("run error " + e);
			try { Services.prompt.alert(window, "DOI 批量导入", "出错了：" + e); }
			catch (e2) {}
		}
	},
};
