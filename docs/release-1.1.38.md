# KennysVideo 1.1.38 · Windows / Android

播放时可直接选择画质。多档片源默认随网速调整，手动选档后可点「自动」恢复。换集或切换片源后重新使用自动模式。

## 下载与升级

- Android 手机和平板请下载 `KennysVideo-1.1.38-android.apk`。沿用正式版的包名和签名，可覆盖升级。
- Windows 64 位用户请下载 `KennysVideo-1.1.38-x64-setup.exe`。需要便携版时，请下载 `KennysVideo-1.1.38-x64.exe`。
- 源码见 `KennysVideo-1.1.38-source.zip`，文件校验值见 `KennysVideo-1.1.38-SHA256SUMS.txt`。

## Windows 更新

- 在播放控制栏点击「画质」，可选择自动或片源提供的清晰度。自动模式会在网速下降时降低码率。
- 最低码率档标有「省流量」。仅有一种画质的片源显示当前分辨率，无法切换。
- 首次启动默认选择全部普通资源并开启豆瓣推荐。升级保留已保存的选择。

## Android 更新

- 轻触播放画面，在右上角设置按钮旁点「画质」，无需进入设置。自动模式会根据网速调整清晰度。
- 使用移动网络时，可手动选择标有「省流量」的低码率档。单画质片源不支持切换。
- 首次启动默认选择全部普通资源并开启豆瓣推荐。升级保留已保存的选择。

## English

**Windows** — Click 画质 (Quality) on the playback bar to choose an available stream or return to automatic selection.

**Android** — Tap the video and choose 画质 next to Settings. Look for 省流量 (Data saver) to select the lowest advertised bitrate.

Adaptive streaming requires multiple variants. Switching episodes or sources resets quality to automatic. Fresh installations enable all standard sources and Douban recommendations. Saved choices are preserved.

Download the `.apk` for Android, the `-setup.exe` installer for Windows x64 or the `-x64.exe` portable edition. The Windows binaries do not carry a trusted code-signing certificate.

## 项目说明

Windows 程序尚未使用受信任的代码签名证书。

本项目基于 [KeyRotate/LibreTV-App](https://github.com/KeyRotate/LibreTV-App) 修改，上游为 [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV)。保留原有 LICENSE、NOTICE 和第三方许可。
