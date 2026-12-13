# 用自己的 Notion 和 Cloudinary 保存笔记

Notion 和双保存都需要用户自己的 Notion 与 Cloudinary 配置；本地保存不需要。旧配置可用时无需重复填写。首次选择 Notion 或双保存后，`setup` 会在用户配置目录生成 `.env`。用本机文本编辑器打开该文件。凭据只在自己的设备上填写，避免发到聊天、截图或公开仓库。

## 1. 连接 Notion

1. 在目标工作区创建内部连接，启用读取内容和插入内容权限。将内部令牌填入 `NOTION_API_KEY`。[Notion 连接管理](https://www.notion.so/my-integrations)
2. 打开目标数据库，在右上角 `···` 的连接菜单中添加刚才的连接。保留标题列（名字不限），再创建名为 `URL` 的网址列。
3. 复制数据库本身的链接，填入 `NOTION_DATABASE_ID`，也可以直接填 ID。脚本会忽略视图参数。数据库有多个数据源时，在目标数据源的菜单中复制数据源 ID，填入 `NOTION_DATA_SOURCE_ID`。[Notion 多数据源说明](https://developers.notion.com/docs/upgrade-guide-2025-09-03)

## 2. 配置自己的图床

1. 登录或注册 [Cloudinary](https://console.cloudinary.com/)，选择存储笔记媒体的 Product Environment，在 Dashboard 找到 Cloud Name。
2. 打开 Settings → API Keys。选择一对可用于该环境的 API Key 和 API Secret，或为此工具新建一对。把它们填入下表对应的字段。[官方凭据位置指南](https://cloudinary.com/documentation/developer_onboarding_faq_find_credentials)

| 控制台字段 | 本机 `.env` 变量 |
| --- | --- |
| Cloud Name | `CLOUDINARY_CLOUD_NAME` |
| API Key | `CLOUDINARY_API_KEY` |
| API Secret | `CLOUDINARY_API_SECRET` |

也可以只填 `CLOUDINARY_URL`，格式为 `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`。这串地址包含密钥。三项都填好时优先使用三项。图片和视频保存在 `kpr-xhs-saver/` 下，Notion 引用这些媒体。删除云端资源会影响页面显示。

## 3. 检查连接

```sh
node red-cli doctor --offline
node red-cli doctor
```

第一条检查字段，第二条读取数据库结构并向 Cloudinary 发送 ping。首次实际保存才会验证插入页面和上传权限。遇到 401 请核对令牌、密钥及其所属环境，403 请检查权限，Notion 404 请确认数据库链接和连接授权。只想先保存本地时可单独选择 `local`。

脚本优先读取进程环境变量，其次读取用户目录 `.env`，最后读取 Skill 目录 `.env`。同一组图床凭据请放在同一处。已指定的数据库优先于 `.env`，可通过 `setup --target notion --database "<数据库链接>"` 更换。`KPR_XHS_HOME` 模式只使用进程和指定目录的配置。
