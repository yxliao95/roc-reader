# ROC Reader

浏览器端 ROC 曲线读数工具。支持两点校准、多个固定放大镜、CSV 导出和项目保存／加载。

## 发布到 GitHub Pages

1. 新建公开仓库，例如 `roc-reader`。
2. 将本压缩包解压后的所有文件和 `vendor` 文件夹上传到仓库根目录。确认打开仓库即可看到 `index.html`，不要把 ZIP 本身作为网页上传。
3. 打开仓库 Settings → Pages。
4. Source 选择 Deploy from a branch，Branch 选择 main，目录选择 /(root)，点击 Save。
5. 发布完成后，在同一页面点击 Visit site。默认地址为 https://你的用户名.github.io/roc-reader/ 。

页面为纯静态 HTML/CSS/JavaScript，不需要安装依赖或运行构建命令。`.nojekyll` 用于直接发布静态文件。

## 使用

访问网页或本地双击 index.html。详细说明见 [使用说明](使用说明.md)。

图片和读图操作在访问者的浏览器本地处理。保存项目生成本地 .roc.json 文件，不提供云端项目同步。

## 更新

将修改后的源文件提交到 main，GitHub Pages 会自动重新发布。

## 第三方依赖

vendor 文件夹包含图片解码依赖及其许可证，应完整保留。

## 官方说明

- https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
