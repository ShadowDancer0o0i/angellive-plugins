// AngelLive Stripchat亚洲直播 插件 v1.0.1
// 由爱躯壳「Stripchat亚洲直播」v1.0.1 (.idjplugin) 移植：亚洲/中文/日文/韩文分类与亚洲过滤与原插件一致，详情/取流复用已实机验证的 Stripchat AngelLive 插件逻辑，
// 宿主层换成 AngelLive 协议（Host.http.request / Host.raise / globalThis.LiveParsePlugin）。
// 房间号约定：roomId = 主播 username（收藏/分享/详情都用它），streamName 每次取流现查。

(function () {
  var PLATFORM_ID = "stripchat-asia";
  var BASE = "https://stripchat.com";
  var CDN_MASTER = "https://edge-hls.doppiocdn.org";
  var IMG = "https://img.doppiocdn.org";
  var REFERER = "https://stripchat.com/";
  var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  var MEDIA_KEY = "B0p93vi8Uj6AYyZb";
  var HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  var PAGE_SIZE = 60;
  var MAX_OFFSET = 2000;
  var CATEGORIES = [
    { id: "asia", title: "亚洲直播" },
    { id: "chinese", title: "中文" },
    { id: "japanese", title: "日文" },
    { id: "korean", title: "韩文" }
  ];
  var TAG_OF = {
    chinese: "tagLanguageChinese",
    japanese: "tagLanguageJapanese",
    korean: "tagLanguageKorean"
  };
  var ASIA_SITE = "https://zh.stripchat.com";
  var BLOCKED = ["underage","minor","preteen","child","loli","shota","schoolgirl","jailbait","rape","forced","drugged","unconscious","hidden cam","upskirt","未成年","幼女","萝莉","蘿莉","中学生","中學生","小学生","小學生","强奸","強姦","偷拍","下药","下藥","未满18","未滿18"];
  function safeTitle(value) {
    var s = " " + text(value).toLowerCase() + " ";
    for (var i = 0; i < BLOCKED.length; i++) if (s.indexOf(BLOCKED[i]) >= 0) return false;
    return true;
  }
  function isAsian(model, context) {
    var gender = text(model.broadcastGender || model.gender).toLowerCase();
    if (gender !== "female" && gender !== "females") return false;
    var country = text(model.country).toLowerCase();
    if (/^(cn|tw|jp|kr|hk|mo|sg|my)$/.test(country)) return true;
    var tags = [];
    if (model.tags && model.tags.length) tags = tags.concat(model.tags);
    if (model.lastTagsAliases && model.lastTagsAliases.length) tags = tags.concat(model.lastTagsAliases);
    if (model.tagGroups && model.tagGroups.length) {
      for (var i = 0; i < model.tagGroups.length; i++) {
        if (model.tagGroups[i] && model.tagGroups[i].tags) tags = tags.concat(model.tagGroups[i].tags);
      }
    }
    tags.push(text(context));
    return /(chinese|japanese|korean|taiwan|asian|hong[ -]?kong|singapore|malaysia|中国|中文|日本|韩国|台湾|亞洲|亚洲)/i.test(tags.join(" "));
  }

  // 列表里见过的主播缓存（内存），详情/取流时免得再翻列表；进程重启即失效，无妨。
  var modelCache = {};

  function text(value) {
    return String(value === undefined || value === null ? "" : value);
  }
  function num(value, fallback) {
    var parsed = typeof value === "number" ? value : parseInt(text(value), 10);
    return isNaN(parsed) ? fallback : parsed;
  }

  // ───────────────────────── HTTP ─────────────────────────

  async function request(url, headers) {
    var resp = await Host.http.request({
      url: url,
      method: "GET",
      headers: headers,
      timeout: 20
    });
    return { status: resp.status || 0, body: resp.bodyText || "" };
  }

  async function requestJson(url, label) {
    var result = await request(url, {
      Accept: "application/json",
      Referer: REFERER,
      "User-Agent": USER_AGENT
    });
    if (result.status === 429) {
      Host.raise("UPSTREAM", "Stripchat 请求过于频繁，请稍后再试");
    }
    if (result.status !== 200) {
      Host.raise("NETWORK", "Stripchat " + label + "读取失败（" + result.status + "）");
    }
    var data = null;
    try {
      data = JSON.parse(result.body);
    } catch (e) {
      Host.raise("PARSE", "Stripchat " + label + "解析失败");
    }
    if (!data) {
      Host.raise("UPSTREAM", "Stripchat " + label + "没有返回数据");
    }
    return data;
  }

  // ───────────────────────── 主播模型 ─────────────────────────

  function snapshotCover(model) {
    var id = text(model.id);
    if (id === "") return "";
    var stamp = text(model.snapshotTimestamp) ||
      text(model.popularSnapshotTimestamp) ||
      text(model.verifiedSnapshotTimestamp);
    if (stamp === "") return "";
    return IMG + "/snapshot/" + id + "/" + stamp;
  }

  function liveState(model) {
    var status = text(model.status);
    if (model.isLive === false || model.isOnline === false) {
      return { badge: "离线", live: false };
    }
    if (status === "private") return { badge: "私密中", live: true };
    if (status === "groupShow" || status === "group") return { badge: "群秀中", live: true };
    if (status === "p2p") return { badge: "私聊中", live: true };
    return { badge: "直播中", live: true };
  }

  function mapRoom(model) {
    var username = text(model.username).trim();
    var state = liveState(model);
    var viewers = num(model.viewersCount, 0);
    var topic = text(model.groupShowTopic).trim();
    var cover = text(model.previewUrlThumbBig || model.previewUrlThumbSmall || model.avatarUrl) || snapshotCover(model);
    if (cover.indexOf("//") === 0) cover = "https:" + cover;
    return {
      userName: username,
      roomTitle: topic || (username + " · " + state.badge),
      roomCover: cover,
      userHeadImg: cover,
      liveState: state.live ? "live" : "close",
      userId: text(model.id),
      roomId: username,
      liveWatchedCount: viewers > 0 ? String(viewers) : undefined
    };
  }

  function rememberModel(model) {
    var username = text(model.username).trim();
    if (username !== "") modelCache[username] = model;
  }

  function dedupe(models) {
    var list = [];
    var seen = {};
    for (var i = 0; i < models.length; i++) {
      var username = text(models[i] && models[i].username).trim();
      if (username === "" || seen[username]) continue;
      seen[username] = true;
      list.push(models[i]);
    }
    return list;
  }

  async function flatList(tag, offset) {
    var filter = encodeURIComponent(JSON.stringify([[tag]]));
    var url = ASIA_SITE + "/api/front/models?limit=20&offset=" + offset +
      "&primaryTag=girls&filterGroupTags=" + filter;
    var result = await request(url, {
      Accept: "application/json",
      Referer: ASIA_SITE + "/",
      "User-Agent": USER_AGENT
    });
    if (result.status === 429) Host.raise("UPSTREAM", "Stripchat 请求过于频繁，请稍后再试");
    if (result.status !== 200) Host.raise("NETWORK", "Stripchat 列表读取失败（" + result.status + "）");
    var data = null;
    try { data = JSON.parse(result.body); } catch (e) { Host.raise("PARSE", "Stripchat 列表解析失败"); }
    return { models: data && data.models && data.models.length ? data.models : [], total: num(data && data.totalCount, 0) };
  }

  async function asiaList(catId, page) {
    var tags = catId === "asia"
      ? ["tagLanguageChinese", "tagLanguageJapanese", "tagLanguageKorean"]
      : [TAG_OF[catId] || TAG_OF.chinese];
    var offset = (page - 1) * 20;
    var results = await Promise.all(tags.map(function (t) { return flatList(t, offset); }));
    var models = [];
    for (var i = 0; i < results.length; i++) {
      for (var j = 0; j < results[i].models.length; j++) {
        var m = results[i].models[j];
        if (!m || text(m.username).trim() === "") continue;
        if (m.status !== "public" || m.isLive !== true) continue;
        if (!isAsian(m, tags[i])) continue;
        if (!safeTitle(m.username) || !safeTitle(m.groupShowTopic)) continue;
        models.push(m);
      }
    }
    return dedupe(models);
  }

  async function blockList(tag) {
    return asiaList("asia", 1);
  }

  function validTag(tag) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === tag) return true;
    }
    return false;
  }

  // ───────────────────────── 分类 / 房间列表 ─────────────────────────

  async function getCategories() {
    return CATEGORIES.map(function (cat) {
      return {
        id: cat.id,
        title: cat.title,
        icon: "",
        subList: [{ id: cat.id, parentId: cat.id, title: cat.title, icon: "" }]
      };
    });
  }

  async function getRooms(payload) {
    var catId = text(payload && payload.id).trim() || CATEGORIES[0].id;
    if (!validTag(catId)) catId = CATEGORIES[0].id;
    var page = num(payload && payload.page, 1);
    if (page < 1) page = 1;
    if ((page - 1) * 20 >= MAX_OFFSET) return [];
    var models = await asiaList(catId, page);
    var rooms = [];
    for (var i = 0; i < models.length; i++) {
      rememberModel(models[i]);
      rooms.push(mapRoom(models[i]));
    }
    return rooms;
  }

  // ───────────────────────── 主播详情定位 ─────────────────────────

  async function fetchProfile(username) {
    var result = await request(BASE + "/" + encodeURIComponent(username), {
      Accept: HTML_ACCEPT,
      "Accept-Language": "en-US,en;q=0.9",
      Referer: REFERER,
      "User-Agent": USER_AGENT
    });
    return result.status === 200 ? result.body : "";
  }

  function readFlag(scope, key) {
    var found = new RegExp('"' + key + '":(true|false)').exec(scope);
    return found ? found[1] === "true" : null;
  }
  function readText(scope, key) {
    var found = new RegExp('"' + key + '":"([^"]*)"').exec(scope);
    return found ? text(found[1]) : "";
  }
  function readNumber(scope, key) {
    var found = new RegExp('"' + key + '":(\\d+)').exec(scope);
    return found ? num(found[1], 0) : 0;
  }

  function parseProfile(html, username) {
    if (html === "") return null;
    var marker = '"username":"' + username + '"';
    var anchor = html.indexOf(marker);
    var actual = username;
    if (anchor < 0) {
      anchor = html.toLowerCase().indexOf(marker.toLowerCase());
      if (anchor < 0) return null;
      actual = html.slice(anchor + marker.length - username.length,
        anchor + marker.length - username.length + 64);
      var end = actual.indexOf('"');
      actual = end >= 0 ? actual.slice(0, end) : "";
      if (actual === "") return null;
    }
    var depth = 0;
    var start = -1;
    var limit = anchor - 40000 < 0 ? 0 : anchor - 40000;
    for (var i = anchor; i >= limit; i--) {
      var ch = html.charAt(i);
      if (ch === "}") depth++;
      else if (ch === "{") {
        if (depth === 0) { start = i; break; }
        depth--;
      }
    }
    if (start < 0) return null;
    var scope = html.slice(start, start + 24000);
    var id = readNumber(scope, "id");
    if (id <= 0) return null;
    var model = {
      id: id,
      username: actual,
      status: readText(scope, "status"),
      streamName: readText(scope, "streamName"),
      snapshotTimestamp: text(readNumber(scope, "snapshotTimestamp")),
      country: readText(scope, "country"),
      genderGroup: readText(scope, "genderGroup"),
      viewersCount: readNumber(scope, "viewersCount"),
      isHd: readFlag(scope, "isHd"),
      isNew: readFlag(scope, "isNew"),
      isVr: readFlag(scope, "isVr"),
      isLive: readFlag(scope, "isLive"),
      isOnline: readFlag(scope, "isOnline"),
      doPrivate: readFlag(scope, "doPrivate"),
      doSpy: readFlag(scope, "doSpy")
    };
    if (model.streamName === "") model.streamName = text(id);
    return model;
  }

  async function locateModel(username) {
    var htmlModel = null;
    try {
      htmlModel = parseProfile(await fetchProfile(username), username);
    } catch (e) {
      htmlModel = null;
    }
    if (htmlModel) {
      rememberModel(htmlModel);
      return htmlModel;
    }
    if (modelCache[username]) return modelCache[username];
    var pages = [0, 1, 2];
    for (var i = 0; i < pages.length; i++) {
      var listed = null;
      try {
        listed = { models: await asiaList("asia", i + 1) };
      } catch (e) {
        listed = null;
      }
      if (!listed) continue;
      for (var j = 0; j < listed.models.length; j++) {
        if (text(listed.models[j].username) === username) {
          rememberModel(listed.models[j]);
          return listed.models[j];
        }
      }
    }
    var blocks = [];
    try {
      blocks = await blockList(CATEGORIES[0].id);
    } catch (e) {
      blocks = [];
    }
    for (var k = 0; k < blocks.length; k++) {
      if (text(blocks[k].username) === username) {
        rememberModel(blocks[k]);
        return blocks[k];
      }
    }
    return null;
  }

  function requireUsername(payload) {
    var username = text(payload && payload.roomId).trim();
    if (username === "") Host.raise("INVALID_ARGS", "房间号（主播用户名）为空");
    return username;
  }

  async function getRoomDetail(payload) {
    var username = requireUsername(payload);
    var model = await locateModel(username);
    if (!model) {
      Host.raise("NOT_FOUND", "没有找到主播 " + username + "（可能已下线）");
    }
    return mapRoom(model);
  }

  async function getLiveState(payload) {
    var username = requireUsername(payload);
    var model = await locateModel(username);
    if (!model) return { liveState: "close" };
    return { liveState: liveState(model).live ? "live" : "close" };
  }

  // ───────────────────────── 播放地址 ─────────────────────────

  function qualityOf(description) {
    var found = /RESOLUTION=\d+x(\d+)/.exec(text(description));
    return found ? num(found[1], 0) : 0;
  }

  function withKey(url, key) {
    var value = text(url).trim();
    if (value === "") return "";
    var base = value.replace(/[?&]psch=[^&]*/g, "").replace(/[?&]pkey=[^&]*/g, "");
    var join = base.indexOf("?") >= 0 ? "&" : "?";
    return base + join + "psch=v2&pkey=" + (key || MEDIA_KEY);
  }

  function mouflonKeys(body) {
    var keys = [];
    var seen = {};
    var pattern = /#EXT-X-MOUFLON:PSCH:v2:([A-Za-z0-9]+)/g;
    var found = null;
    while ((found = pattern.exec(text(body))) !== null) {
      if (!seen[found[1]]) {
        seen[found[1]] = true;
        keys.push(found[1]);
      }
    }
    return keys;
  }

  async function fetchMaster(streamId) {
    var url = CDN_MASTER + "/hls/" + streamId + "/master/" + streamId +
      "_auto.m3u8?playlistType=standard";
    var result = await request(url, {
      Referer: REFERER,
      "User-Agent": USER_AGENT
    });
    if (result.status !== 200) {
      Host.raise("NETWORK", "Stripchat 直播流读取失败（" + result.status + "）");
    }
    return result.body;
  }

  function masterVariants(body) {
    var lines = text(body).split("\n");
    var variants = [];
    var pending = "";
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf("#EXT-X-STREAM-INF") === 0) {
        pending = line;
        continue;
      }
      if (line === "" || line.charAt(0) === "#") continue;
      if (pending !== "") {
        variants.push({ url: line, quality: qualityOf(pending) });
        pending = "";
      }
    }
    variants.sort(function (a, b) { return b.quality - a.quality; });
    return variants;
  }

  // 逐档校验 variant 播放列表（私密/下线时列表里是 media.mp4 占位），
  // 只把真能播的档位给宿主；与原插件一致。
  async function probeVariants(variants, key, referer) {
    var playable = [];
    for (var i = 0; i < variants.length; i++) {
      var item = variants[i];
      var url = withKey(item.url, key);
      var result = await request(url, {
        Referer: referer,
        "User-Agent": USER_AGENT
      });
      var body = result.body;
      if (!(result.status === 200 && body.indexOf("EXTINF") >= 0 &&
            body.indexOf("media.mp4") < 0)) {
        continue;
      }
      var initFound = /#EXT-X-MAP:URI="([^"]+)"/.exec(body);
      if (initFound) {
        var initResult = await request(initFound[1], {
          Referer: referer,
          "User-Agent": USER_AGENT
        });
        if (initResult.status !== 200) continue;
      }
      playable.push({ url: url, quality: item.quality });
    }
    return playable;
  }

  function makeQuality(username, variant, referer) {
    var title = variant.quality > 0 ? variant.quality + "P" : "自动";
    return {
      roomId: username,
      title: title,
      qn: variant.quality,
      url: variant.url,
      liveCodeType: "m3u8",
      liveType: PLATFORM_ID,
      userAgent: USER_AGENT,
      headers: { Referer: referer, Origin: BASE },
      requestContext: { level: String(variant.quality) },
      playbackHints: {
        streamFormat: "hlsLive",
        latencyMode: "standard",
        isLive: true,
        // 地址里的 pkey 会过期，切换清晰度/重连时让宿主重新取流
        selectionBehavior: "refreshOnSelect"
      }
    };
  }

  async function getPlayback(payload) {
    var username = requireUsername(payload);
    var model = await locateModel(username);
    if (!model) {
      Host.raise("NOT_FOUND", "没有找到主播 " + username + "（可能已下线）");
    }
    if (!liveState(model).live) {
      Host.raise("NOT_LIVE", "主播未开播");
    }
    var streamId = text(model.streamName) !== "" ? text(model.streamName) : text(model.id);
    if (streamId === "") {
      Host.raise("UPSTREAM", "没有拿到这场直播的播放信息");
    }
    var master = await fetchMaster(streamId);
    var rawVariants = masterVariants(master);
    if (rawVariants.length === 0) {
      Host.raise("NOT_LIVE", "这个主播目前没有可播放的画面");
    }
    var pageReferer = BASE + "/" + encodeURIComponent(username);
    var keys = [MEDIA_KEY];
    var mouflon = mouflonKeys(master);
    for (var i = 0; i < mouflon.length; i++) {
      if (keys.indexOf(mouflon[i]) < 0) keys.push(mouflon[i]);
    }
    var variants = [];
    for (var k = 0; k < keys.length && variants.length === 0; k++) {
      variants = await probeVariants(rawVariants, keys[k], pageReferer);
    }
    if (variants.length === 0) {
      Host.raise("NOT_LIVE", "这个主播目前没有公开画面（可能已转私密或刚下线）");
    }
    return [{
      cdn: "hls",
      displayName: "HLS 线路",
      qualitys: variants.map(function (v) { return makeQuality(username, v, pageReferer); })
    }];
  }

  // ───────────────────────── 分享链接解析 ─────────────────────────

  async function resolveShare(payload) {
    var code = text(payload && payload.shareCode).trim();
    var match = /(?:zh\.)?stripchat\.com\/([A-Za-z0-9_-]+)/.exec(code);
    var username = match ? match[1] : (/^[A-Za-z0-9_-]{3,40}$/.test(code) ? code : "");
    if (!username || username === "api" || username === "live") {
      Host.raise("INVALID_ARGS", "无法从分享内容中识别 Stripchat 主播");
    }
    return getRoomDetail({ roomId: username });
  }

  // ───────────────────────── 搜索 ─────────────────────────

  async function search(payload) {
    var keyword = text(payload && payload.keyword).trim().toLowerCase();
    var page = num(payload && payload.page, 1);
    if (keyword === "" || page > 1) return [];
    var rooms = [];
    var seen = {};

    if (/^[a-z0-9_-]{3,40}$/.test(keyword)) {
      var direct = null;
      try {
        direct = parseProfile(await fetchProfile(keyword), keyword);
      } catch (e) {
        direct = null;
      }
      if (direct && text(direct.username).toLowerCase() === keyword) {
        rememberModel(direct);
        seen[keyword] = true;
        rooms.push(mapRoom(direct));
      }
    }

    var pool = [];
    try {
      pool = await blockList(CATEGORIES[0].id);
    } catch (e) {
      pool = [];
    }
    try {
      var first = { models: await asiaList("asia", 1) };
      for (var i = 0; i < first.models.length; i++) pool.push(first.models[i]);
    } catch (e) {
      if (pool.length === 0 && rooms.length === 0) throw e;
    }
    var models = dedupe(pool);
    for (var j = 0; j < models.length; j++) {
      var model = models[j];
      var key = text(model.username).toLowerCase();
      if (seen[key] || key.indexOf(keyword) < 0) continue;
      seen[key] = true;
      rememberModel(model);
      rooms.push(mapRoom(model));
      if (rooms.length >= PAGE_SIZE) break;
    }
    return rooms;
  }

  // ───────────────────────── 弹幕（聊天转弹幕） ─────────────────────────
  // Stripchat 聊天走 Centrifugo WebSocket：游客令牌取自
  // /api/front/v3/config/initial-dynamic 的 initialDynamic.websocket {url, token}，
  // 连接后订阅频道 newChatMessage@{modelId}，push 里的 message 即聊天消息。
  // 宿主弹幕帧为 binary，JSON 以 UTF-8 字节发送（服务端接受并回文本帧）。

  function utf8Encode(str) {
    var bytes = [];
    var encoded = unescape(encodeURIComponent(str));
    for (var i = 0; i < encoded.length; i++) bytes.push(encoded.charCodeAt(i) & 0xff);
    return bytes;
  }
  function utf8Decode(bytes) {
    var binary = "";
    var chunkSize = 0x2000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.slice(i, i + chunkSize));
    }
    try { return decodeURIComponent(escape(binary)); } catch (e) { return binary; }
  }
  function bytesToBase64(bytes) {
    var binary = "";
    var chunkSize = 0x2000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.slice(i, i + chunkSize));
    }
    return btoa(binary);
  }
  function base64ToBytes(b64) {
    var binary = atob(b64);
    var bytes = [];
    for (var i = 0; i < binary.length; i++) bytes.push(binary.charCodeAt(i) & 0xff);
    return bytes;
  }
  function jsonWrite(obj) {
    return { kind: "binary", bytesBase64: bytesToBase64(utf8Encode(JSON.stringify(obj))) };
  }

  async function getDanmaku(payload) {
    var username = requireUsername(payload);
    var model = await locateModel(username);
    if (!model || !model.id) {
      Host.raise("NOT_FOUND", "没有找到主播 " + username + "（可能已下线）");
    }
    var cfg = await requestJson(BASE + "/api/front/v3/config/initial-dynamic", "弹幕连接信息");
    var ws = (cfg.initialDynamic && cfg.initialDynamic.websocket) || cfg.websocket || {};
    if (!ws.url || !ws.token) {
      Host.raise("UPSTREAM", "没有拿到弹幕连接信息，请稍后重试");
    }
    return {
      args: { roomId: username, modelId: String(model.id), token: ws.token },
      headers: { "user-agent": USER_AGENT, origin: BASE },
      transport: { kind: "websocket", url: ws.url, frameType: "binary" },
      runtime: { driver: "plugin_js_v1" }
    };
  }

  var danmakuSessions = {};

  function createDanmakuSession(payload) {
    var a = payload.args || {};
    danmakuSessions[payload.connectionId] = {
      roomId: String(a.roomId || payload.roomId || ""),
      modelId: String(a.modelId || payload.modelId || ""),
      token: String(a.token || payload.token || ""),
      subscribed: false
    };
    return { ok: true };
  }

  function onDanmakuOpen(payload) {
    var session = danmakuSessions[payload.connectionId];
    if (!session || !session.token) return { ok: false };
    return {
      ok: true,
      writes: [jsonWrite({ id: 1, connect: { token: session.token, name: "js" } })],
      timer: { mode: "heartbeat", intervalMs: 25000 }
    };
  }

  function onDanmakuTick() {
    // Centrifugo 服务端 ping 为 {}，客户端回 {} 即 pong；定时发一次保活
    return { writes: [jsonWrite({})] };
  }

  function chatToDanmaku(message) {
    if (!message) return null;
    var details = message.details || {};
    var user = message.userData || {};
    var nickname = text(user.username);
    if (message.type === "text") {
      var body = text(details.body).trim();
      if (body === "") return null;
      return { nickname: nickname, text: body, color: user.isModel ? 0xffd54f : 0xffffff };
    }
    if (message.type === "tip" || message.type === "private_tip") {
      var amount = num(details.amount, 0);
      var tipBody = text(details.body).trim();
      var tipText = "打赏 " + amount + " tokens" + (tipBody ? "：" + tipBody : "");
      return { nickname: details.isAnonymous ? "匿名" : nickname, text: tipText, color: 0xffc107 };
    }
    return null;
  }

  function onDanmakuFrame(payload) {
    var raw = "";
    if (payload.bytesBase64) {
      try { raw = utf8Decode(base64ToBytes(payload.bytesBase64)); } catch (e) { return {}; }
    } else if (payload.text) {
      raw = text(payload.text);
    } else {
      return {};
    }
    var session = danmakuSessions[payload.connectionId];
    var messages = [];
    var writes = [];
    // 一帧可能含多行 JSON
    var lines = raw.split("\n");
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line === "") continue;
      var data = null;
      try { data = JSON.parse(line); } catch (e) { continue; }
      if (!data || typeof data !== "object") continue;
      if (Object.keys(data).length === 0) {
        writes.push(jsonWrite({}));
        continue;
      }
      if (data.id === 1 && data.connect && session && !session.subscribed) {
        session.subscribed = true;
        writes.push(jsonWrite({
          id: 2,
          subscribe: { channel: "newChatMessage@" + session.modelId }
        }));
        continue;
      }
      var push = data.push;
      if (push && push.pub && push.pub.data && push.pub.data.message) {
        var item = chatToDanmaku(push.pub.data.message);
        if (item) messages.push(item);
      }
    }
    var out = { messages: messages };
    if (writes.length) out.writes = writes;
    return out;
  }

  function destroyDanmakuSession(payload) {
    delete danmakuSessions[payload.connectionId];
  }

  globalThis.LiveParsePlugin = {
    apiVersion: 1,
    getCategories: getCategories,
    getRooms: getRooms,
    search: search,
    getRoomDetail: getRoomDetail,
    getLiveState: getLiveState,
    getPlayback: getPlayback,
    resolveShare: resolveShare,
    getDanmaku: getDanmaku,
    createDanmakuSession: createDanmakuSession,
    onDanmakuOpen: onDanmakuOpen,
    onDanmakuTick: onDanmakuTick,
    onDanmakuFrame: onDanmakuFrame,
    destroyDanmakuSession: destroyDanmakuSession
  };
})();
