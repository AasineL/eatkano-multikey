<p align="center">
  <a href="https://aasinel.github.io/eatkano-multikey/"><img src="https://github.com/arcxingye/EatKano/blob/main/static/image/ClickBefore.png?raw=true" width="100" height="100" alt="EatKano"></a>
</p>
<div align="center">

# EatKano MultiKey

## 🎮 [点击直接游玩 · 4K / 5K / 6K](https://aasinel.github.io/eatkano-multikey/)

在线地址：**https://aasinel.github.io/eatkano-multikey/**

基于 [arcxingye/EatKano](https://github.com/arcxingye/EatKano) 的多轨道改版，保留原作者版权与 MIT 许可。

## 多轨道版本

- 首页切换 **4K / 5K / 6K**，对应 4 / 5 / 6 条轨道。
- 默认按键：4K `DFJK`、5K `DFJKL`、6K `SDFJKL`；手机直接点对应轨道。
- 保留普通、无尽和练习模式，以及自定义图片、音效开关与时长设置。
- 新增 **楼梯模式**：每组依次走遍全部轨道，每组独立随机选择左→右或右→左（例如 4K：`1234` 或 `4321`）。支持 4K / 5K / 6K；无限时间，界面显示得分；点错时沿用练习模式的错误提示，不结束游戏、不加分、不推进楼梯。
- 新增 **三角形键型**：每组三个按键由相邻两条轨道组成，形成 `a-b-a` 的小三角（例如 `1-2-1`、`3-2-3`），每组三键随机选择轨道和方向。支持 4K / 5K / 6K；无限时间，点错不结束、不加分、不推进。
- 新增 **三连纵**：同一轨道连续敲击三次，再随机切换到另一轨道，例如 `111 → 333 → 222`；相邻两组不会合并为六连。
- 新增 **连续纵连**：每局随机选择一条轨道，整局持续重复该轨道，例如 `222222…`；重新开始时重新随机选择轨道。
- 两种纵连在模式菜单中独立选择，均支持 4K / 5K / 6K、键盘与全轨道触屏。无限时间，点错不结束、不加分、不推进；每次须重新敲击或触摸，长按不会自动连打。
- **自动下落**不限时：音符接近底部判定线时按对应键或点对应轨道，漏击后可继续，点「结束」结算得分和漏击数。游戏设置中可保存 0.5–5.0 倍的初始下落速度（默认 1 倍），并独立开启随时间加速（每 10 秒增加 0.2 倍，上限 5 倍）。每 0.2 秒有一个音符到达判定线，相邻音符分布在不同轨道，让屏幕上同时有更多音符。下落速度不改变音符到达判定线的间隔或判定时间窗口；切到后台时暂停。
- 本版本使用纯静态 GitHub Pages，不启用原版 PHP 排行榜。
- GitHub Actions 仅发布 `index.html`、`static/` 与 `LICENSE`，不会发布 PHP、数据库脚本或 Git 历史。
- 在仓库 Settings → Pages 中选择 GitHub Actions；推送 main 后自动部署。

下面保留原项目说明供来源参考；其中 PHP 部署说明不适用于本版本的 Pages 页面。

---

# EatKano（原项目说明）

_🦌 网页小游戏 🥛_

</div>


## 简介

小游戏：吃掉小鹿乃

[English](README_EN.md)
|
[鹿乃b站](https://space.bilibili.com/316381099)
|
[线上版本](https://xingye.me/game/eatkano/index.php)
|
[Github Pages](https://arcxingye.github.io/EatKano/index.html)

## 可选功能

简易排行榜(日/周/月) 不推荐使用

不需要排行榜把php/sql文件都删掉即可

## 版本需求
+ MySQL 5+
+ PHP 5+

## 使用方法

注: 如果你想玩的话直接去玩就可以, 这里是如何制造你的改版

### Github Pages

点 [这里](https://www.bilibili.com/video/BV1r94y1d765) 看视频步骤

如果你不需要排行榜, 那么部署到Github Pages即可.

按照如下方法更改你想要显示的文字

1. **Fork本项目,不要在现在这个页面直接改,然后发现改不了.**

2. **打开你Fork的项目**, 找到`static/i18n/zh.json`, 找到下面这几项配置

   ```json
   {
     "game-title": "新概念音游",
     "game-intro1": "从最底下的开始",
     "game-intro2": "看你能得多少分",
     "text-level-1": "试着好好练一下?",
     "text-level-2": "TCL",
     "text-level-3": "TQL",
     "text-level-4": "您",
     "text-level-5": "人?"
   }
   ```

   你可以随意更改右侧文字, 就可以显示你想要的内容 **不要删掉双引号**

3. 找到`static/image`文件夹, 点击前显示的图片是`ClickBefore.png`, 点击后的图片是`ClickAfter.png`, 把他们改成你想要的即可.

    **注意文件格式, 需要是png**

4. 找到`static/music`文件夹, 点击时的音效是`tap.mp3`, 正常结束的音效是`end.mp3`, 点击错误的音效是`err.mp3`, 把他们改成你想要的即可.

   **注意文件格式, 需要是mp3**

5. 更改完毕后前往项目的`Settings` -> `Pages` -> `Source`, 选择`main` 分支然后点击`Save`.

### 部署到服务器

按照这些步骤来在你的服务器上配置排行榜的数据库

1. 创建数据库并且执行提供的脚本(这里用`kano`作为数据库名)
   ```sql
   CREATE DATABASE kano DEFAULT CHARSET=utf8;
   USE kano;
   SOURCE kano.sql;
   ```

2. 更改有数据库信息的`conn.php`为你的数据库配置

   ```php
   <?php
   // 把这里改为你的配置
   $link = new mysqli('localhost','NAME','PASSWORD','kano');
   mysqli_set_charset($link, 'utf8');
   if ($link->connect_error) {
       die("Failed to connect: " . $conn->connect_error);
   }
   $ranking = "kano_rank";
   ```


## 其它事项

点下star吧~ 欢迎pr代码
