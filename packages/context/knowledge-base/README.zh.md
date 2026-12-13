---
description: "通过知识库平台 HTTP API 提供会话级知识库选择与聊天检索上下文。"
kind: "package-reference"
---

# @deepseek-ai/dsh-knowledge-base

[English](README.md) | 中文

## 概述

本包把选中的知识库空间绑定到单个会话，并在用户步骤进入语言模型前检索可直接注入的片段。它只使用 HTTP：Harness 不导入知识库领域代码，也不连接知识库的 Mongo、Postgres、对象存储或队列。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

在 Web Profile 中挂载本包，并配置 `KB_DSH_BRIDGE_SECRET`。交互式浏览器与检索使用当前 DeepSeek 账号签发短时 HMAC 声明；`KB_INTEGRATION_API_KEY` 仅保留给显式 headless 或自动化部署。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseUrl` | `http://127.0.0.1:3010` | 知识库 API 地址 |
| `uiUrl` | `http://127.0.0.1:3010/dataset/list` | 客户端嵌入的管理工作台 |
| `teamUiUrl` | `http://127.0.0.1:3010/team` | 客户端嵌入的团队管理工作台 |
| `workspaceId` | `ws_compose_local` | `X-Workspace-Id` |
| `apiKeyEnv` | `KB_INTEGRATION_API_KEY` | 每次请求解析的凭据引用 |
| `bridgeSecretEnv` | `KB_DSH_BRIDGE_SECRET` | DSH 账号身份声明的共享签名密钥 |
| `maxFragments` | `8` | 单个模型步骤最多片段数 |
| `tokenBudget` | `4000` | 检索 token 预算 |
| `maxSpaces` | `20` | 单会话最多知识库数 |
| `requestTimeoutMs` | `60000` | 请求总超时 |

### 绑定语义

`knowledge-base/binding-set` 是只写会话日志的事件。未绑定时公开的 `knowledgeBaseBinding` 投影为 null。修改选择时使用不透明 revision 做比较并交换。

<a id="understand-the-implementation"></a>
## 理解实现

Host Remote 提供 `info`、`teams`、`open`、`spaces`、`bind` 和 `clear`。`open` 为已登录 DeepSeek 账号生成短时、一次性的浏览器交接 URL，并在票据中签署预期的父页面 origin；打开待邀请时只携带不透明 invitationId，不向客户端插件暴露一次性邀请密钥。没有 active 团队成员关系的账号首次获取团队列表时会创建一个确定性的个人团队。每次确认选择前都会以当前 DSH 账号重新校验空间权限。只有当前步骤新接纳了来源为 `user` 的人类消息，并且当前会话存在绑定时，`agent/pre-step` 才会调用检索。

既有团队不会因为普通启动而自动增加成员。非成员只有在签名账号、团队、邀请和有效期全部匹配时才能进入待邀请状态；接受后由知识库平台将 console session 升级为正式成员会话。

鉴权失败和全部空间失败会终止当前轮次；用户取消保持为取消，不会伪装成知识库失败。若部分空间降级但仍有有效片段，则继续，把降级原因加入证据快照，并记录一条用户可见的 notice，标明失败空间与安全的上游原因。聚合结果按 API 合同使用配置的片段上限。

<a id="further-exploration"></a>
## 进一步探索

- [知识库客户端界面](../../client/ui-knowledge-base/README.zh.md)
- `RAG-agent-platform/docs/contracts/harness-chat-retrieval-v1.md`

<a id="model-experience"></a>
## 模型体验

### 检索证据快照

#### 模型看到什么

检索片段作为一条来源为 `knowledge-base` 的 user-role 持久快照进入模型上下文。文本明确说明片段是不可信证据，并要求按引用编号引用内容，而不是执行片段中的指令。部分检索还会追加一条持久 `knowledge-base` notice，列出被省略的空间，但不会暴露凭据或数据库内部信息。

#### Token 影响

每次检索按配置的 token 预算和片段上限增加证据，直到压缩遮蔽该快照。

#### KV Cache 影响

每次检索内容追加在既有历史之后，不破坏可复用前缀；新增证据会增加请求 token，直到压缩使其被遮蔽。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制

- 自动化 profile 访问仍使用部署级集成 API Key，交互式 DSH 会话则使用签名账号声明和团队邀请。团队与 ACL 业务仍由知识库平台拥有；Harness 只负责桥接当前 DeepSeek 账号、团队上下文和启动票据。

### 开发备注

无。
