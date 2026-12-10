# 拾光 · 艾宾浩斯复习站

一个基于 [艾宾浩斯遗忘曲线](https://en.wikipedia.org/wiki/Forgetting_curve) 的个人学习站。

- **首次打开**：引导你一条条记录今天学到的东西
- **主页**：醒目的待复习卡片 + 时间选择 + 黑屏沉浸式倒计时
- **日历**：查看前后所有日子的复习安排，已完成的天数以热力图显示
- **登录 / 注册**：可选，登录后可同步数据到云端
- **自动排程**：下一次复习按实际完成时间生成，不会越积越紧

采用谷歌最新的 **Material 3 Expressive** 设计，并调整为偏暖的赤陶/琥珀色系。

部署于 Cloudflare Pages + D1。

## 复习节奏

`1 · 2 · 4 · 7 · 15 · 30` 天，从学习当天算起。

## 本地运行

```bash
npm install --include=dev
npm run dev
```

## 部署

Cloudflare 已配置好 Pages 项目 `shiguang-ebb` 和 D1 数据库。在 GitHub 连接 Cloudflare Pages 后会自动构建。

需要的环境变量：`DB` 绑定为 `ebb-learning-db`。

## 技术栈

- **前端**：单文件 HTML + CSS + JS，Material 3 Expressive 暖色
- **后端**：Cloudflare Pages Functions + D1 (SQLite)
- **鉴权**：PBKDF2 哈希 + HttpOnly cookie session
