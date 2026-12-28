# KennysVideo 1.1.36 · Windows / Android

本次更新重点改进播放操作，修复 Android 调节亮度、音量后倍速无法恢复的问题。

## 下载与升级

- Android 手机和平板请下载 `KennysVideo-1.1.36-android.apk`。沿用原应用包名和签名，可覆盖升级正式版。
- Windows 64 位用户推荐下载 `KennysVideo-1.1.36-x64-setup.exe`。需要便携版时，请下载 `KennysVideo-1.1.36-x64.exe`。
- 本地体验版与正式版分开安装。更新正式版前无需卸载旧版，体验版的记录不会自动迁移。
- 完整源码见 `KennysVideo-1.1.36-source.zip`，文件校验值见 `KennysVideo-1.1.36-SHA256SUMS.txt`。

## Windows 更新

- 播放时用 ← / → 快退或快进 5 秒，J / L 跳转 10 秒，↑ / ↓ 调节音量。
- 空格或 K 暂停与继续，M 切换静音，F 切换全屏。输入文字或打开弹窗时不会误触这些快捷键。
- 全屏可直接选集或调整画面，Alt + ← / → 切换上下集。切集时保留全屏、倍速和静音状态。
- 续播时可选择从头播放。优化快速切集、自动连播和加载失败后的重试。

## Android 更新

- 修复滑动调节亮度或音量后卡在倍速播放的问题。长按画面临时加速到 3 倍，松手或转为滑动就恢复原倍速。
- 左侧上下滑调亮度，右侧上下滑调音量。左右滑动先预览进度，抬手后按最终位置跳转。
- 双击左侧快退 10 秒，双击右侧快进 10 秒，双击中央暂停或继续。
- 全屏新增选集、倍速、画面设置和防误触锁。横屏时画面居中，控件避开摄像头区域。
- 优化续播、切集和失败重试，切集时保留播放速度。

## English

**Android** — Fixed playback getting stuck at a higher speed after a brightness or volume gesture. Hold for 3× playback, then release or swipe to return to your chosen speed. Swipe horizontally to preview a seek and lift to apply it. Double-tap either side to skip 10 seconds, or the center to play or pause. Fullscreen controls now include episode selection, playback speed, display settings and a touch lock.

**Windows** — Use the arrow keys for 5-second seeks and volume, J/L for 10-second skips, Space or K to play or pause, M to mute and F for fullscreen. Switch episodes without losing fullscreen, playback speed or mute settings. Both platforms include improved resume, autoplay and retry behavior.

Download the `.apk` for Android, the `-setup.exe` installer for Windows x64 or the `-x64.exe` portable edition. The Windows binaries do not carry a trusted code-signing certificate.

## 项目说明

Windows 程序尚未使用受信任的代码签名证书。Android 播放操作已在模拟器验证，实际表现可能因机型和视频源而异。

本项目基于 [KeyRotate/LibreTV-App](https://github.com/KeyRotate/LibreTV-App) 修改，上游为 [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV)。保留原有 LICENSE、NOTICE 和第三方许可。
