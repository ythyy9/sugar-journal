# 糖分记录

一个极简风格的糖分记录应用，用来记录每天饮料和零食里的糖分。

## 能做什么

- 记录每天吃了或喝了什么，以及对应糖分克数。
- 在食品库里保存常见饮料、零食、甜点和其他食品。
- 自带本地数据库，数据保存在浏览器 IndexedDB 里。
- 查看当天总糖分、近 7 天趋势和分类占比。
- 支持导出和导入 JSON 备份。
- 支持作为 PWA 安装到手机主屏幕。

## 怎么打开

直接双击 `index.html` 就能在浏览器里打开。

如果以后发布到 GitHub Pages，在 iPhone 上用 Safari 打开网页，再点分享按钮，选择“添加到主屏幕”。

## 用 GitHub Desktop 发布

这个文件夹已经是一个本地 Git 仓库，并且已经有第一次提交。

1. 打开 GitHub Desktop。
2. 点 `File` -> `Add local repository...`。
3. 选择 `C:\Users\59239\Documents\糖`。
4. 点 `Publish repository`。
5. 仓库名建议用 `sugar-journal`。
6. 发布后，如果想用网页访问，在 GitHub 仓库里打开 `Settings` -> `Pages`，把来源选为 `Deploy from a branch`，分支选 `main`，文件夹选 `/root`。

## 文件说明

- `index.html`：应用界面。
- `styles.css`：iOS 风格的极简样式。
- `app.js`：本地数据库、记录、统计和导入导出逻辑。
- `manifest.webmanifest`：PWA 配置。
- `sw.js`：离线缓存。
- `assets/icon.svg`：应用图标。

## 小提醒

默认每日目标是 25g，你可以在“统计”页面修改。这个应用只做日常记录，不替代医生或营养师建议。
