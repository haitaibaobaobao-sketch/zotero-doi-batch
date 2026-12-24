var ZoteroDoiBatch;

function log(msg) {
	Zotero.debug("DOI 批量导入: " + msg);
}

function install() {
	log("Installed");
}

// 开发自测开关：pref 或测试机器上的标记文件
function autotestEnabled() {
	try {
		if (Services.prefs.getBoolPref("extensions.zotero.doibatch.autotest", false)) return true;
	}
	catch (e) {}
	try {
		let f = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
		f.initWithPath("D:\\zotero-test-profile\\.doibatch-autotest");
		return f.exists();
	}
	catch (e) { return false; }
}

async function startup({ id, version, rootURI }) {
	log("Starting " + version);
	Services.scriptloader.loadSubScript(rootURI + "doibatch.js");
	ZoteroDoiBatch.init({ id, version, rootURI });
	ZoteroDoiBatch.addToAllWindows();

	if (autotestEnabled()) {
		setTimeout(async () => {
			try {
				let win = Zotero.getMainWindow();
				let item = win.document.getElementById("zotero-doibatch-menuitem");
				log("AUTOTEST menuitem=" + (item ? item.getAttribute("label") : "MISSING"));
				let clip = ZoteroDoiBatch._readClipboard();
				log("AUTOTEST clipboard=" + JSON.stringify(clip).slice(0, 300));
				let entries = ZoteroDoiBatch._parseEntries(clip);
				log("AUTOTEST entries=" + JSON.stringify(entries).slice(0, 300));
				if (entries.length) {
					let res = await ZoteroDoiBatch.importEntries(entries, {});
					log("AUTOTEST import=" + JSON.stringify({ success: res.success, skipped: res.skipped, failed: res.failed, errors: res.errors, titles: res.titles }));
				}
				try {
					let xhr = await Zotero.HTTP.request("GET", "http://127.0.0.1:23119/doi-batch/ping");
					log("AUTOTEST ping=" + xhr.responseText);
				}
				catch (e) {
					log("AUTOTEST ping err " + e);
				}
			}
			catch (e) {
				log("AUTOTEST err " + e + " " + (e.stack || ""));
			}
		}, 5000);
	}
}

function onMainWindowLoad({ window }) {
	ZoteroDoiBatch.addToWindow(window);
}

function onMainWindowUnload({ window }) {
	ZoteroDoiBatch.removeFromWindow(window);
}

function shutdown() {
	if (ZoteroDoiBatch) {
		ZoteroDoiBatch.removeFromAllWindows();
		ZoteroDoiBatch.unregisterEndpoints();
	}
	ZoteroDoiBatch = undefined;
}

function uninstall() {
	log("Uninstalled");
}
