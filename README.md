# AngelLive Stripchat 插件

含两个插件：Stripchat直播、Stripchat亚洲直播（亚洲/中文/日文/韩文分类）。

由爱躯壳「Stripchat直播」v1.0.241 (.idjplugin) 移植到 AngelLive 插件协议
（参考 lger5933-gif/angellive-plugins 的 manifest.json + index.js + plugins.json 格式）。

## 内容
- `dist/stripchat-1.0.0.zip` — 插件包（manifest.json + index.js），sha256 `d7da62537c0053c31cb1d3df6cd6179d11beb69547d619e132b3ce7d8a46a94e`
- `plugins/stripchat/` — 源码
- `plugins.json` — 插件源索引（AngelLive「插件源管理」添加的是这个文件的 URL）

## 安装
AngelLive 按插件源索引安装，需要把本目录放到能直链访问的地方（如 GitHub 仓库）：
1. 新建 GitHub 仓库，把本目录全部文件传上去（保持 dist/、plugins.json 路径不变）。
2. 把 `plugins.json` 里 zipURLs 的 `<你的GitHub账号>/<仓库名>` 换成实际值。
3. AngelLive「插件源管理」添加索引地址：
   `https://raw.githubusercontent.com/<账号>/<仓库>/main/plugins.json`
   （国内可加 ghfast 前缀：`https://ghfast.top/https://raw.githubusercontent.com/...`）

## 功能
女主播/情侣/男主播/Trans 分类、房间列表分页、用户名搜索、房间详情与直播状态、
HLS 多清晰度播放（取流时逐档校验，只给能播的档位）、stripchat.com 分享链接解析。
弹幕不支持。私密/群秀房间可能无公开画面，取流会提示。

## Stripchat亚洲直播
- `dist/stripchat-asia-1.0.1.zip` — 插件包，sha256 `49ae143ad5b904f7854168c21f22d74a5143179c80e761fea0898e2918c86057`（1.0.1 接入聊天弹幕）
- `plugins/stripchat-asia/` — 源码（由爱躯壳 Stripchat亚洲直播 v1.0.1 移植）
- 索引 zip 地址指向仓库根目录 `stripchat-asia-1.0.1.zip`，需手动上传到仓库根目录（保留 .zip 后缀）。
