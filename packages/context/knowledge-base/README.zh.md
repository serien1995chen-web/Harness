---
description: "通过知识库平台 HTTP API 提供会话级知识库选择与聊天检索上下文。"
kind: "package-reference"
---

# @deepseek-ai/dsh-knowledge-base

[English](README.md) | 中文

## 概述

本包把选中的知识库空间绑定到单个会话，通过会话作用域的 Harness skill 提供方公开平台已开启的个人与市场技能，并在用户步骤进入语言模型前取得可直接注入的知识库上下文。它只使用 HTTP：Harness 不导入平台领域代码，也不连接平台的 Mongo、Postgres、对象存储或队列。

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
| `litellmUsageGatewayUrl` | `http://127.0.0.1:4000` | 个人用量账本查询的 LiteLLM 地址 |
| `litellmUsageAdminKeyEnv` | `LITELLM_USAGE_ADMIN_KEY` | `proxy_admin_viewer` LiteLLM 凭据的引用，仅由 Host 读取 |
| `litellmUsageKeyHashes` | `[]` | 允许进入账本的平台虚拟密钥 SHA-256 哈希 |
| `litellmUsageDatabasePath` | 空 | SQLite 路径；留空使用 `~/.dsh/token-usage.sqlite` |
| `litellmUsageSyncIntervalMs` | `15000` | 后台对账间隔 |
| `litellmUsageUsdToCnyRate` | `7.2000` | 每条用量首次进入账本时记录的美元兑人民币汇率 |

个人用量账本使用只读查看凭据调用 LiteLLM 分页管理接口，不读取其数据库表。Harness 模型请求与知识库模型调用都会附带由服务端签名的 `x-litellm-spend-logs-metadata` 声明，签名密钥从配置的桥接根密钥按用途派生。账本只接受 Harness 或知识库生产者签出的声明，并限制在已配置的密钥哈希范围内；持久化内容仅为规范化后的时间、模型、Token、状态、原始 nano-USD 成本、人民币汇率和账号字段。提示词、回答、原始请求头与可复用密钥均不会进入账本。`tokenUsage` Remote 从已登录 DeepSeek 资料中取得账号，不接受账号选择参数，并返回期间与按模型全历史累计金额、连续消费趋势和各模型的请求次数与 Tokens 趋势。每条记录首次导入时保存当时的配置汇率；升级已有记录时使用升级当时启用的汇率，以后修正旧记录沿用原汇率，新导入记录使用新配置的汇率。

### 绑定语义

`knowledge-base/binding-set` 是只写会话日志的事件。未绑定时公开的 `knowledgeBaseBinding` 投影为 null。修改选择时使用不透明 revision 做比较并交换。

`product-skills/binding-set` 保存不可变的产品技能 ID、来源、版本、名称和所属团队。集合为空时 `productSkillsBinding` 为 null。输入框列出当前账号和团队已安装且开启的全部市场技能，以及已开启的全部个人技能。市场技能仍保持全局可用；选择市场技能还会将其明确标记给当前会话。

每个模型步骤前，Host 都会向平台重新解析已选引用。当前仍可用的版本会作为只读文件写入 Session 专属临时目录，并作为持久 user-role 技能上下文加入请求。已失效的 ID 会产生纠正通知，不会继续使用历史消息中的旧说明。写入的脚本不会获得权限；执行仍受当前 Session 沙箱和审批策略约束。

打开技能工作台时，Host 会把随包提供的 `dsh-doc`、`office` 以及用户安装的 Vercel 技能同步到平台市场并形成版本。同步会读取真实的 `SKILL.md` 和资源目录，并按内容摘要幂等注册。平台访问策略随后仅在当前账号和团队已安装并开启时，才允许受管的原生名称进入模型技能目录。被拒绝或无法确认的受管名称不能绕过决策直接加载，其他原生技能不受影响。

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
