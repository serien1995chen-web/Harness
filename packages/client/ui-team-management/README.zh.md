---
description: "DeepSeek Harness Web GUI 中嵌入式团队管理工作台的注册与 iframe 生命周期集成。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-team-management

[English](README.md) | 中文

在 Harness 主面板中嵌入知识库平台的团队管理工作台，并在侧边栏的“知识库”下方注册“团队管理”。

## 概述

本 Client 插件注册团队管理工作台与本地化词典，负责 iframe 启动生命周期、ready 消息校验、主题同步、成员关系校验后的团队切换以及重试；认证与团队业务规则仍由知识库平台负责。

## 目录

- [实现说明](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="understand-the-implementation"></a>
## 实现说明

Host 为当前 DeepSeek 账号创建短时、一次性的启动 URL。iframe 将 URL 兑换为 HttpOnly 的知识库平台会话，账号 Token 和知识库凭据不会进入浏览器参数。

团队工作台只占 Harness 主面板内容区。业务页发出 ready 消息后才结束加载；Harness 同时同步当前明暗模式、语义色、字体族、字号和行高。团队切换请求只接受当前 frame 与 launch origin，Harness 校验目标 active 成员关系后重新签发一次性启动票据并重挂载 iframe；重试同样会重新申请票据。

<a id="model-experience"></a>
## 模型体验

### 团队管理工作台

#### 模型看到什么

本 Client 插件不提交提示词、工具或模型可见的团队数据，也不会修改会话的 `knowledgeBaseBinding`；它只在浏览器中启动并同步嵌入式管理工作台。

#### Token 影响

本包不增加模型 token。

#### KV Cache 影响

没有直接影响，因为工作台生命周期不会修改会话上下文。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制

- 业务页面仍由知识库平台的 iframe 承载；Harness 负责账号身份、启动票据、ready/超时状态和主题桥接。

<a id="dev-note"></a>
### 开发备注

无。
