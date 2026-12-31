# KennysVideo 1.1.37 · Windows / Android

现在可以单独删除一条搜索记录了。打开「搜索」，找到「最近搜索」，选择关键词右侧的 × 即可。旧版保存的记录也支持单条删除。

## 下载与升级

- Android 手机和平板请下载 `KennysVideo-1.1.37-android.apk`。沿用正式版的包名和签名，可覆盖升级。
- Windows 64 位用户请下载 `KennysVideo-1.1.37-x64-setup.exe`。需要便携版时，请下载 `KennysVideo-1.1.37-x64.exe`。
- 源码见 `KennysVideo-1.1.37-source.zip`，文件校验值见 `KennysVideo-1.1.37-SHA256SUMS.txt`。

## Windows 更新

- 在「最近搜索」中点击关键词右侧的 ×，即可单独删除这条记录。点击关键词仍可重新搜索。
- 支持用 Tab 选中删除按钮，再按 Enter 或空格删除。需要一次删除所有记录时，可使用「全部清空」。
- 刷新页面或从播放器返回时，已删除的关键词不会自动写回。其他搜索记录和观看历史不受影响。

## Android 更新

- 在「最近搜索」中轻触关键词右侧的 ×，即可删除这一条，无需清空整个列表。
- 扩大了触屏上的删除按钮，长关键词会自动省略，方便点按。轻触关键词仍可重新搜索。
- 从播放器返回时，已删除的记录不会自动写回。保留其他搜索记录、观看历史和「全部清空」功能。

## English

**Windows** — Click × next to a recent search to remove just that entry. You can also use Tab to focus the delete button and press Enter or Space. Click the keyword to search again.

**Android** — Tap × next to an entry to remove it. Larger touch targets and shorter labels for long queries make the delete button easier to reach.

Both editions keep your other searches and viewing history intact. Deleted entries stay removed when you return from the player. You can still clear the entire search list.

Download the `.apk` for Android, the `-setup.exe` installer for Windows x64 or the `-x64.exe` portable edition. The Windows binaries do not carry a trusted code-signing certificate.

## 项目说明

Windows 程序尚未使用受信任的代码签名证书。

本项目基于 [KeyRotate/LibreTV-App](https://github.com/KeyRotate/LibreTV-App) 修改，上游为 [LibreSpark/LibreTV](https://github.com/LibreSpark/LibreTV)。保留原有 LICENSE、NOTICE 和第三方许可。
